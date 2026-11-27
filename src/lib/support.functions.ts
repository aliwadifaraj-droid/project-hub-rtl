import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.server";
import * as supportRepo from "./support.repo";
import * as projectsRepo from "./projects.repo";
import { getBotSettingsRow } from "./bot-settings.repo";
import { cached, cacheKeys, TTL_CHAT, invalidateChat, invalidate } from "./cache";
import * as offersRepo from "./offers.repo";
import * as otpRepo from "./otp.repo";
import type { OtpRow } from "./otp.repo";
import { sendResendEmail } from "./resend-send.server";
import {
  ALERT_MARKER,
  PRIORITY_ALERT_MARKER,
  ESCALATION_START_MARKER,
  recentAlertExists,
  sendWaitingAlert,
  checkEscalationTimers,
} from "./escalation-jobs";

const uuid = z.string().uuid();
const CLARIFY_PROMPT = "ممكن توضح مشكلتك أحاول أساعدك؟";
const STAFF_KEYWORDS = ["موظف", "موظفة", "خدمة العملاء", "الدعم", "كلم موظف", "أريد موظف", "اريد موظف", "human", "agent", "support"];

// ─── تنظيف النصوص: يشيل كل الوسوم والستايلات والرموز قبل الإرسال والعرض ───
export function clean_text(input: string | null | undefined): string {
  return (input ?? "")
    // style="..." attributes
    .replace(/style\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // HTML tags like <span ...> </span> <br/> <div ...>
    .replace(/<[^>]*>/g, "")
    // markdown bold/italic headers
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/\*([^*]*)\*/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/[*#`~_|]{1,3}/g, "")
    // escaped html entities
    .replace(/&lt;[^&]*&gt;/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    // collapse spaces/tabs only — keep newlines intact
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ─── تصنيف السؤال: عام أم عن مشروع محدد بالاسم؟ ───
const PROJECT_NAME_STOPWORDS = new Set([
  "مشروع", "المشروع", "مشاريع", "المشاريع", "project", "projects",
  "ايش", "وش", "شنو", "ما", "متى", "وين", "كيف", "لماذا", "ليش", "كم",
  "هو", "هي", "هذا", "هذه", "عن", "بخصوص", "في", "من", "الى", "إلى", "على",
  "حالة", "حاله", "وضع", "معلومات", "تفاصيل", "التفاصيل", "اخبرني", "أخبرني",
  "احدثني", "أحدثني", "tell", "me", "about", "what", "is", "the", "status",
  "ال", "يوم", "اليوم", "اريد", "أريد", "ابغى", "أبغى", "ابي", "أبي",
  "identity", "هوية", "مسؤولين", "المسؤولين", "المسؤول", "الدعم", "دعم",
  "مسؤول", "من", "المسئول", "رئيس", "الرئيس", "شركة", "الشركة", "اسم",
]);

function normalizeAr(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/[?؟.!،,:;()`"']/g, " ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCandidateProjectNames(text: string): string[] {
  const cleaned = normalizeAr(clean_text(text));
  const words = cleaned.split(" ").filter(Boolean);
  const candidates: string[] = [];
  for (let i = 0; i < words.length; i++) {
    // try bigrams and trigrams around each word
    for (const len of [3, 2, 1]) {
      if (i + len > words.length) continue;
      const slice = words.slice(i, i + len).join(" ");
      // remove leading "ال" from first word to check against stopwords
      const stripped = slice.split(" ").map((w) => w.replace(/^ال/, "")).join(" ");
      const allStop = slice.split(" ").every((w) => PROJECT_NAME_STOPWORDS.has(w) || w.length < 3);
      if (allStop) continue;
      candidates.push(slice);
      candidates.push(stripped);
    }
  }
  return candidates;
}

// هل السؤال عن مشروع محدد بالاسم؟ (وليس سؤالاً عاماً أو صعباً)
function isAboutSpecificProject(text: string, projectNames: string[]): boolean {
  const t = normalizeAr(clean_text(text));
  if (!t) return false;
  const hasProjectWord = ["مشروع", "مشاريع", "project"].some((k) => t.includes(normalizeAr(k)));
  if (!hasProjectWord) return false;
  const candidates = extractCandidateProjectNames(text);
  if (!candidates.length) return false;
  const normProjectNames = projectNames.map((n) => normalizeAr(clean_text(n))).filter(Boolean);
  for (const cand of candidates) {
    if (cand.length < 3) continue;
    for (const pn of normProjectNames) {
      if (pn === cand || pn.includes(cand) || cand.includes(pn)) return true;
    }
  }
  return false;
}

function assertStaff(roles: string[]) {
  if (!roles.includes("admin") && !roles.includes("employee")) throw new Error("Forbidden");
}

function assertAdmin(roles: string[]) {
  if (!roles.includes("admin")) throw new Error("Forbidden");
}

function wantsHuman(text: string) {
  const t = (text ?? "").toLowerCase();
  return STAFF_KEYWORDS.some((k) => t.includes(k.toLowerCase()));
}

function matchQa(qas: Array<{ question: string; answer: string; keywords: string[]; action?: string }>, text: string) {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  for (const q of qas) {
    if (q.question.toLowerCase().includes(t) || t.includes(q.question.toLowerCase())) return q;
    for (const k of q.keywords ?? []) {
      const kk = (k ?? "").toLowerCase().trim();
      if (kk && t.includes(kk)) return q;
    }
  }
  return null;
}

const STATUS_MAP: Record<string, string> = { active: "مفتوح للعروض", delivered: "تم التسليم", cancelled: "ملغي" };

const STATUS_BADGE: Record<string, string> = {
  active: "مفتوح للعروض",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

const STOP_WORDS = new Set([
  "مشروع", "المشروع", "مشاريع", "المشاريع", "project", "projects",
  "حالة", "حاله", "وضع", "status", "معلومات", "تفاصيل", "عن", "بخصوص",
  "ايش", "ما", "هو", "هي", "كم", "عدد", "count", "how", "many",
  "في", "من", "الى", "على", "the", "a", "an", "is", "what", "tell", "me", "about",
  "لو", "سمحت", "ممكن", "please",
]);

function tokens(s: string): string[] {
  return normalizeAr(s).split(" ").filter((w) => w && !STOP_WORDS.has(w));
}

function projectDetails(p: { name: string; status: string; location: string | null; description: string | null; duration: string | null }): string {
  const lines = [
    `📌 ${p.name}`,
    `الحالة: ${STATUS_BADGE[p.status] ?? p.status}`,
    `الموقع: ${p.location ?? "-"}`,
  ];
  if (p.duration) lines.push(`المدة: ${p.duration}`);
  if (p.description) lines.push(`الوصف: ${clean_text(p.description).slice(0, 300)}`);
  return clean_text(lines.join("\n"));
}

function findProjectByQuery(rows: Array<{ name: string; location: string | null }>, query: string): number {
  const qTokens = tokens(query);
  if (!qTokens.length) return -1;
  let bestIdx = -1;
  let bestScore = 0;
  rows.forEach((r, i) => {
    const nameNorm = normalizeAr(r.name);
    const locNorm = normalizeAr(r.location ?? "");
    let score = 0;
    const qJoined = qTokens.join(" ");
    if (nameNorm && (nameNorm === qJoined || nameNorm.includes(qJoined) || qJoined.includes(nameNorm))) score += 10;
    for (const t of qTokens) {
      if (t.length < 2) continue;
      if (nameNorm.includes(t)) score += 3;
      else if (locNorm && locNorm.includes(t)) score += 1;
    }
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  });
  return bestScore >= 3 ? bestIdx : -1;
}

// ─── الإجابة على أسئلة المشاريع: فقط إذا السؤال عن مشروع محدد بالاسم ───
async function answerProjectQuery(text: string): Promise<string | null> {
  const raw = clean_text(text ?? "");
  if (!raw) return null;
  const tNorm = normalizeAr(raw);
  const projectKeywords = ["مشروع", "مشاريع", "project"];
  const hasProjectWord = projectKeywords.some((k) => tNorm.includes(normalizeAr(k)));

  const rows = (await projectsRepo.listAllProjects()).filter((p) => p.admin_approval === "approved");
  if (!rows.length) return hasProjectWord ? "لا توجد مشاريع متاحة حالياً." : null;

  // عدد المشاريع — سؤال عام مسموح إذا ذكر "كم" أو "عدد"
  if (hasProjectWord && (tNorm.includes("كم") || tNorm.includes("عدد") || tNorm.includes("count") || tNorm.includes("how many"))) {
    const active = rows.filter((r) => r.status === "active").length;
    const delivered = rows.filter((r) => r.status === "delivered").length;
    return `عدد المشاريع المعتمدة: ${rows.length}\n• مفتوح للعروض: ${active}\n• تم التسليم: ${delivered}`;
  }

  // السؤال عن مدينة — سؤال عام مسموح
  const cityRe = /^\s*(?:مشاريع|projects)\s+(?:في|by|in)?\s*(.+)$/i;
  const cm = raw.match(cityRe);
  if (cm && cm[1]) {
    const cityRaw = cm[1].trim();
    const city = normalizeAr(cityRaw);
    if (city && !["المعتمده", "المتاحه", "المفتوحه", "كلها", "الكل"].includes(city)) {
      const matches = rows.filter((r) => {
        const c = normalizeAr(((r as any).city ?? r.location ?? "").toString());
        return c && (c.includes(city) || city.includes(c));
      });
      if (matches.length) {
        return `مشاريع ${cityRaw}:\n\n` + matches.slice(0, 20).map((p) => `• ${p.name} — ${STATUS_MAP[p.status] ?? p.status}`).join("\n");
      }
    }
  }

  // ─── القاعدة: لا نجيب عن مشروع إلا إذا ذُكر بالاسم بشكل واضح ───
  const projectNames = rows.map((r) => r.name);
  const aboutSpecific = isAboutSpecificProject(raw, projectNames);
  if (!aboutSpecific) return null; // سؤال عام أو غامض — لا تذكر أي مشروع

  const idx = findProjectByQuery(rows, raw);
  if (idx >= 0) {
    return projectDetails(rows[idx]);
  }

  // ذكر كلمة مشروع لكن بدون اسم محدد وواضح
  if (!hasProjectWord) return null;

  let filtered = rows;
  if (tNorm.includes("مفتوح") || tNorm.includes("متاح")) filtered = rows.filter((p) => p.status === "active");
  else if (tNorm.includes("مسلم") || tNorm.includes("تسليم") || tNorm.includes("منجز")) filtered = rows.filter((p) => p.status === "delivered");
  else if (tNorm.includes("ملغ")) filtered = rows.filter((p) => p.status === "cancelled");

  if (!filtered.length) return "لا توجد مشاريع مطابقة لطلبك.";
  return "المشاريع المتاحة:\n\n" + filtered.slice(0, 20).map((p) => `• ${p.name} — ${p.location ?? "-"} — ${STATUS_MAP[p.status] ?? p.status}`).join("\n");
}

// ─── نظام تعليمات Groq ───
const GROQ_SYSTEM_PROMPT = `أنت مساعد العمران. رد بالعربي فقط، نص عادي بدون أي HTML أو span أو style. أولاً صنف السؤال: إذا لم يكن عن مشروع محدد بالاسم، لا تذكر أي مشروع أبداً. جاوب من ناتج البوت المحلي أو ملف المنصة فقط. ممنوع تأليف أرقام أو مشاريع أو خطوات. لو ما عندك الجواب قل: ما عندي التفصيل هذا، تقدر تشوفه في الموقع او تكلم الدعم. اختصر 3 أسطر.`;

// ملف المنصة: معلومات حقيقية من المنصة يستخدمها Groq للأسئلة العامة
const PLATFORM_INFO = [
  "منصة العمران: منصة سعودية متخصصة في مشاريع البناء والتشييد.",
  "تعرض المنصة مشاريع معتمدة مع حالتها (مفتوح للعروض، تم التسليم، ملغي) وموقعها ومدتها ووصفها.",
  "المقاولون وأصحاب المكاتب يتصفحون المشاريع ويقدمون عروض الأسعار عبر لوحة العملاء:",
  "1) تسجيل الدخول إلى لوحة العملاء أو إنشاء حساب جديد.",
  "2) اختيار المشروع من قائمة المشاريع.",
  "3) الضغط على زر «تقديم عرض سعر» وتعبئة بيانات العرض.",
  "باقات اشتراك VIP: باقة 100 ريال لـ 30 يوم، باقة 200 ريال لـ 60 يوم، باقة 300 ريال لـ 90 يوم.",
  "جميع الباقات تشمل: استقبال مشاريع خاصة عبر الإيميل بلا منافس + دعم فني VIP، والدفع تحويل بنكي مع رفع صورة الإيصال.",
  "الاستعلام عن حالة الطلب: يرسل الزبون بريده الإلكتروني المسجل في الطلب، يصله كود تحقق صالح 5 دقائق، وبعده تظهر حالة الطلب (جديد، قيد المراجعة، مقبول، مرفوض).",
  "الرد على الزوار خلال ساعات العمل، وإمكانية تحويل المحادثة لموظف الدعم بكتابة «موظف».",
].join("\n");

async function askGroq(userText: string, opts: {
  model?: string | null;
  systemInstruction?: string | null;
  dialect?: string | null;
  botName?: string | null;
  scope?: string | null;
  blockedReplies?: string[] | null;
  localContext?: string | null;
}): Promise<string | null> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) { console.error("[askGroq] GROQ_API_KEY غير موجودة في متغيرات البيئة"); return null; }
  const model = opts.model?.trim() || process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
  const sysParts = [
    GROQ_SYSTEM_PROMPT,
    `ملف المنصة (معلومات رسمية — استخدمه للإجابة على أي سؤال عام عن المنصة أو كيفية استخدامها):\n${PLATFORM_INFO}`,
    opts.systemInstruction?.trim() || null,
    opts.botName ? `اسمك: ${clean_text(opts.botName)}.` : null,
    opts.dialect ? `اللهجة المطلوبة: ${clean_text(opts.dialect)}.` : null,
    opts.scope ? `نطاق عملك: ${clean_text(opts.scope)}` : null,
    opts.localContext ? `بيانات مشروع محدد سأل عنه المستخدم بالاسم (استخدمها لهذا المشروع فقط، ولا تذكر أي مشروع آخر):\n${clean_text(opts.localContext)}` : null,
  ].filter(Boolean);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 400,
        messages: [
          { role: "system", content: sysParts.join("\n") },
          { role: "user", content: clean_text(userText) },
        ],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(`[askGroq] Groq API خطأ ${res.status}: ${errBody.slice(0, 300)}`);
      return null;
    }
    const j: any = await res.json();
    let text: string | undefined = j?.choices?.[0]?.message?.content?.trim();
    if (!text) { console.error("[askGroq] الرد من Groq فارغ"); return null; }
    // إزالة أي تفكير داخلي من النموذج
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<think>[\s\S]*/gi, "").trim();
    // تنظيف نهائي: لا HTML ولا رموز
    text = clean_text(text);
    if (!text) { console.error("[askGroq] الرد فارغ بعد التنظيف"); return null; }
    for (const bad of opts.blockedReplies ?? []) {
      if (bad && text.toLowerCase().includes(bad.toLowerCase())) { console.error(`[askGroq] الرد محظور يحتوي: ${bad}`); return null; }
    }
    const englishRatio = (text.match(/[a-zA-Z]{2,}/g) ?? []).length / Math.max(text.split(/\s+/).length, 1);
    if (englishRatio > 0.6) { console.error(`[askGroq] الرد مرفوض لنسبة إنجليزي عالية: ${(englishRatio * 100).toFixed(0)}%`); return null; }
    return text;
  } catch (e) {
    console.error("[askGroq] استثناء أثناء استدعاء Groq:", e);
    return null;
  }
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

function isInWorkHours(settings: { work_days: Record<string, boolean> | null; work_start: string | null; work_end: string | null }): boolean {
  if (!settings.work_days || !settings.work_start || !settings.work_end) return true;
  const now = new Date();
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const localMinutes = (utcMinutes + 3 * 60) % (24 * 60);
  const dayIdx = (now.getUTCDay() + Math.floor((utcMinutes + 3 * 60) / (24 * 60))) % 7;
  const dayKey = DAY_KEYS[dayIdx];
  if (!settings.work_days[dayKey]) return false;
  const [sh, sm] = settings.work_start.split(":").map(Number);
  const [eh, em] = settings.work_end.split(":").map(Number);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  return localMinutes >= start && localMinutes <= end;
}

async function getOrCreateVisitorChat(visitorToken: string, visitorName?: string | null) {
  const existing = await supportRepo.getChatByVisitorToken(visitorToken);
  if (existing) return existing;
  const created = await supportRepo.createVisitorChat(visitorToken, visitorName);
  await supportRepo.addSupportMessage(created.id, "bot", "أهلًا بك في دعم العمران! اختر سؤالًا من الأسفل أو اطلب التحدث مع موظف.");
  return created;
}

async function escalateOrOffHours(chatId: string) {
  const settings = await getBotSettingsRow();
  const offHours = settings ? !isInWorkHours(settings) : false;
  if (offHours || settings?.allow_escalation === false) {
    await supportRepo.addSupportMessage(chatId, "bot", settings?.off_hours_message?.trim() || "نحن خارج ساعات العمل حالياً. سنرد عليك في أقرب وقت.");
    return { escalated: false };
  }
  await supportRepo.updateChatStatus(chatId, "escalated");
  await supportRepo.addSupportMessage(chatId, "bot", "تم تحويل محادثتك لموظف الدعم الفني. سيتم الرد عليك في اقرب وقت");
  await supportRepo.addSupportMessage(chatId, "system", ESCALATION_START_MARKER);

  const chat = await supportRepo.getChatById(chatId);
  await invalidateChat(chat?.visitor_token ?? "");
  return { escalated: true };
}

export const listBotQuestions = createServerFn({ method: "GET" }).handler(async () => {
  const { listActiveForVisitors } = await import("./bot-qa.repo");
  return listActiveForVisitors();
});

export const startVisitorChat = createServerFn({ method: "POST" })
  .inputValidator((d: { visitorToken: string; visitorName?: string | null }) =>
    z.object({ visitorToken: uuid, visitorName: z.string().trim().max(80).nullable().optional() }).parse(d))
  .handler(async ({ data }) => getOrCreateVisitorChat(data.visitorToken, data.visitorName));

export const visitorGetMessages = createServerFn({ method: "POST" })
  .inputValidator((d: { visitorToken: string; sinceIso?: string | null }) =>
    z.object({ visitorToken: uuid, sinceIso: z.string().nullable().optional() }).parse(d))
  .handler(async ({ data }) => {
    const load = async () => {
      const chat = await supportRepo.getChatByVisitorToken(data.visitorToken);
      if (!chat) return { chat: null, messages: [] };
      if (chat.status === "escalated") {
        await checkEscalationTimers(chat.id).catch((e) => console.error("[escalation] timer check failed", e));
        await invalidateChat(data.visitorToken);
        return { chat, messages: await supportRepo.listMessages(chat.id, data.sinceIso) };
      }
      return { chat, messages: await supportRepo.listMessages(chat.id, data.sinceIso) };
    };
    return load();
  });

export const visitorSendMessage = createServerFn({ method: "POST" })
  .inputValidator((d: { visitorToken: string; body: string; qaId?: string | number | null }) =>
    z.object({ visitorToken: uuid, body: z.string().trim().min(1).max(2000), qaId: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()).optional() }).parse(d))
  .handler(async ({ data }) => {
    await invalidateChat(data.visitorToken);
    const chat = await getOrCreateVisitorChat(data.visitorToken);
    await supportRepo.addSupportMessage(chat.id, "visitor", clean_text(data.body));

    const settings = await getBotSettingsRow();
    const botQa = await import("./bot-qa.repo");
    let triggerEscalate = wantsHuman(data.body);
    let answer: string | null = null;
    if (data.qaId) {
      const qa = await botQa.getQaById(data.qaId);
      triggerEscalate = qa?.action === "escalate";
      answer = qa?.answer ?? null;
    } else if (!triggerEscalate && settings?.local_enabled !== false) {
      const m = matchQa(await botQa.listActiveQa(), data.body);
      triggerEscalate = m?.action === "escalate";
      answer = m?.answer ?? null;
    }

    if (triggerEscalate) {
      if (chat.status === "escalated") {
        if (!(await recentAlertExists(chat.id, PRIORITY_ALERT_MARKER))) {
          await sendWaitingAlert(chat.id, chat.visitor_name, true);
          await supportRepo.addSupportMessage(chat.id, "system", PRIORITY_ALERT_MARKER);
        }
        await supportRepo.addSupportMessage(chat.id, "bot", "تم إرسال تنبيه أولوية للإدارة. سيتم الرد عليك في أقرب وقت 🙏");
      } else {
        await escalateOrOffHours(chat.id);
      }
      await invalidateChat(data.visitorToken);
      return { ok: true };
    }

    if (!answer && asksAboutOffer(data.body)) {
      const allRows = (await projectsRepo.listAllProjects()).filter((p) => p.admin_approval === "approved");
      const pIdx = findProjectByQuery(allRows, data.body);
      if (pIdx >= 0) {
        const excl = await projectsRepo.getProjectExclusive(allRows[pIdx].id);
        if (excl && Date.now() < new Date(excl.vip_end_at).getTime()) {
          const remainingMs = new Date(excl.vip_end_at).getTime() - Date.now();
          const hrs = Math.floor(remainingMs / 3_600_000);
          const mins = Math.floor((remainingMs % 3_600_000) / 60_000);
          await supportRepo.addSupportMessage(chat.id, "bot", `هذا المشروع في فترة حصرية. المتبقي: ${hrs} ساعة و ${mins} دقيقة`);
          await invalidateChat(data.visitorToken);
          return { ok: true };
        }
      }
      await supportRepo.addSupportMessage(chat.id, "bot", OFFER_TERMS);
      await invalidateChat(data.visitorToken);
      return { ok: true };
    }

    if (!answer && asksAboutVip(data.body)) {
      await supportRepo.addSupportMessage(chat.id, "bot", `${VIP_PLANS_TEXT}\n${VIP_FLOW_MARKER}`);
      await invalidateChat(data.visitorToken);
      return { ok: true };
    }

    let requestAnswer: string | null = null;
    if (!answer) {
      const prev = await supportRepo.listMessages(chat.id);
      const lastBot = [...prev].reverse().find((m) => m.sender === "bot");
      const lastBody = lastBot?.body?.trim() ?? "";
      const awaitingEmail = lastBody === ASK_REQUEST_PROMPT || lastBody === OTP_EMAIL_PROMPT || lastBody === OTP_EXPIRED_REPLY;
      const pendingRow = await otpRepo.findLatestByChat(chat.id);
      const codeInput = data.body.trim();
      if (pendingRow && /^\d{6}$/.test(codeInput)) {
        requestAnswer = await verifyOtpCode(pendingRow, codeInput);
      } else if (awaitingEmail || asksAboutRequest(data.body) || pendingRow) {
        const email = data.body.match(EMAIL_RE)?.[0] ?? null;
        if (email) {
          requestAnswer = await startOtpFlow(chat.id, email);
        } else if (awaitingEmail || asksAboutRequest(data.body)) {
          requestAnswer = OTP_EMAIL_PROMPT;
        }
      }
    }
    // ─── التصنيف أولاً: لا نجيب عن المشاريع إلا إذا السؤال عن مشروع محدد بالاسم ───
    const approvedRows = (await projectsRepo.listAllProjects()).filter((p) => p.admin_approval === "approved");
    const aboutProject = isAboutSpecificProject(data.body, approvedRows.map((r) => r.name));
    const projectAnswer = requestAnswer ? null : (aboutProject ? await answerProjectQuery(data.body) : null);
    let finalAnswer = answer || requestAnswer || projectAnswer;
    if (!finalAnswer && settings?.groq_enabled !== false) {
      // السؤال العام يذهب لـ Groq مع ملف المنصة — بلا أي بيانات مشاريع إذا لم يُذكر اسم مشروع
      finalAnswer = await askGroq(data.body, {
        model: settings?.groq_model,
        systemInstruction: settings?.gemini_system_instruction,
        dialect: settings?.gemini_dialect,
        botName: settings?.gemini_bot_name,
        scope: settings?.gemini_scope,
        blockedReplies: settings?.gemini_blocked_replies,
        localContext: aboutProject ? projectAnswer : null,
      });
    }
    const fallback = chat.status === "escalated"
      ? "عذرًا، لا أملك إجابة على هذا السؤال حالياً. الموظف سيرد عليك قريباً أو يمكنك كتابة \"موظف\" لإرسال تنبيه أولوية."
      : "عذرًا، لا أملك إجابة على هذا السؤال. يمكنك كتابة \"موظف\" للتحدث مع الدعم.";
    answer = clean_text(finalAnswer || settings?.fallback_message?.trim() || fallback);
    await supportRepo.addSupportMessage(chat.id, "bot", answer);
    await invalidateChat(data.visitorToken);
    return { ok: true };
  });

export const visitorEscalate = createServerFn({ method: "POST" })
  .inputValidator((d: { visitorToken: string }) => z.object({ visitorToken: uuid }).parse(d))
  .handler(async ({ data }) => {
    const chat = await supportRepo.getChatByVisitorToken(data.visitorToken);
    if (!chat) throw new Error("جلسة الشات غير موجودة");
    const res = await escalateOrOffHours(chat.id);
    await invalidateChat(data.visitorToken);
    return { ok: true, ...res };
  });

export const visitorEndSession = createServerFn({ method: "POST" })
  .inputValidator((d: { visitorToken: string }) => z.object({ visitorToken: uuid }).parse(d))
  .handler(async ({ data }) => {
    const chat = await supportRepo.getChatByVisitorToken(data.visitorToken);
    await supportRepo.deleteVisitorChat(data.visitorToken);
    await invalidateChat(data.visitorToken);
    return { ok: true };
  });

export const adminListChats = createServerFn({ method: "GET" }).middleware([requireAuth]).handler(async ({ context }) => {
  assertStaff(context.roles);
  return supportRepo.listSupportChats();
});

export const adminListChatMessages = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { chatId: string }) => z.object({ chatId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    assertStaff(context.roles);
    return supportRepo.listMessages(data.chatId);
  });

export const adminReplyChat = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { chatId: string; body: string }) => z.object({ chatId: uuid, body: z.string().trim().min(1).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    assertStaff(context.roles);
    await supportRepo.addSupportMessage(data.chatId, "admin", data.body);
    await supportRepo.updateChatStatus(data.chatId, "escalated");
    const chat = await supportRepo.getChatById(data.chatId);
    if (chat?.visitor_token) await invalidateChat(chat.visitor_token);
    return { ok: true };
  });

export const adminCloseChat = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { chatId: string }) => z.object({ chatId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    assertStaff(context.roles);
    await supportRepo.updateChatStatus(data.chatId, "closed");
    const chat = await supportRepo.getChatById(data.chatId);
    if (chat?.visitor_token) await invalidateChat(chat.visitor_token);
    return { ok: true };
  });

export const adminDeleteAllSupport = createServerFn({ method: "POST" }).middleware([requireAuth]).handler(async ({ context }) => {
  assertAdmin(context.roles);
  const chats = await supportRepo.listSupportChats();
  await supportRepo.deleteAllSupport();
  await invalidate(...chats.map((c) => (c.visitor_token ? cacheKeys.chat(c.visitor_token) : null)));
  return { ok: true };
});

export const adminListBotQa = createServerFn({ method: "GET" }).middleware([requireAuth]).handler(async ({ context }) => {
  assertAdmin(context.roles);
  const { listAllQa } = await import("./bot-qa.repo");
  return listAllQa();
});

export const adminUpsertBotQa = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { id?: string | null; question: string; answer: string; keywords: string[]; is_active: boolean; sort_order: number; action?: "none" | "escalate" }) =>
    z.object({ id: z.string().uuid().nullable().optional(), question: z.string().trim().min(1).max(300), answer: z.string().trim().min(1).max(4000), keywords: z.array(z.string().trim().max(60)).max(30), is_active: z.boolean(), sort_order: z.number().int().min(0).max(9999), action: z.enum(["none", "escalate"]).default("none") }).parse(d))
  .handler(async ({ data, context }) => {
    assertAdmin(context.roles);
    const { upsertQa } = await import("./bot-qa.repo");
    await upsertQa({ ...data, id: data.id ?? null, action: data.action ?? "none" });
    return { ok: true };
  });

export const adminDeleteBotQa = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: { id: string }) => z.object({ id: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    assertAdmin(context.roles);
    const { deleteQa } = await import("./bot-qa.repo");
    await deleteQa(data.id);
    return { ok: true };
  });

export const adminCountOpenSupportChats = createServerFn({ method: "GET" }).middleware([requireAuth]).handler(async ({ context }) => {
  assertStaff(context.roles);
  return { count: await supportRepo.countEscalatedChats() };
});

const ASK_REQUEST_PROMPT = "للاستعلام عن حالة طلبكم، أرسل البريد الإلكتروني أو اسم الشركة المستخدم في الطلب 🙏";
const REQUEST_NOT_FOUND = "لم يتم العثور على طلب";
const OFFER_PENDING_REPLY = "تم ارسال طلبكم وبانتظار موافقة الادارة";

const REQUEST_STATUS_REPLY: Record<string, string> = {
  new: "تم استلام طلبكم وشكرا لثقتكم بنا",
  reviewing: "طلبكم قيد المراجعة حالياً",
  accepted: "تم قبول طلبكم",
  rejected: "نأسف تم رفض طلبكم. يمكنكم مراسلتنا عبر بوابة تواصل بنا لمعرفة التفاصيل",
};

const REQUEST_STATUS_LABEL: Record<string, string> = {
  new: "جديد",
  reviewing: "قيد المراجعة",
  accepted: "مقبول",
  rejected: "مرفوض",
};

const REQUEST_KEYWORDS = ["طلبي", "طلبنا", "حالة طلب", "حالة الطلب", "استعلام عن طلب", "وين طلبي", "وش صار على طلبي", "متابعة طلب", "request status", "my request"];

function asksAboutRequest(text: string): boolean {
  const t = normalizeAr(text);
  return REQUEST_KEYWORDS.some((k) => t.includes(normalizeAr(k)));
}

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;

async function answerRequestStatus(query: string): Promise<string | null> {
  const raw = clean_text(query ?? "");
  if (!raw) return null;
  const repo = await import("./project-requests.repo");
  const emailMatch = raw.match(EMAIL_RE);
  const name = raw.replace(/(حالة|طلب|طلبي|الطلب|شركة|شركه)/g, " ").replace(/\s+/g, " ").trim() || raw;

  let rows = emailMatch ? await repo.searchRequestsByEmail(emailMatch[0]) : [];
  if (!rows.length && !emailMatch) rows = await repo.searchRequestsByCompany(name);
  if (rows.length) {
    const rowsToShow = rows.slice(0, 5);
    const projectNames = new Map<string, string>();
    await Promise.all(
      rowsToShow
        .filter((r) => r.project_id)
        .map(async (r) => {
          try {
            if (!projectNames.has(r.project_id!)) {
              const p = await projectsRepo.getById(r.project_id!).catch(() => null);
              projectNames.set(r.project_id!, p?.name ?? "—");
            }
          } catch {
            projectNames.set(r.project_id!, "—");
          }
        }),
    );
    return rowsToShow
      .map((r) => {
        const label = REQUEST_STATUS_LABEL[r.status] ?? r.status;
        const projName = r.project_id ? projectNames.get(r.project_id) ?? "—" : "—";
        const lines = [`📄 ${r.company_name ?? "طلب"}`, `المشروع: ${projName}`, `حالة الطلب: ${label}`];
        if (r.note && r.note.trim()) lines.push(`الملاحظة: ${clean_text(r.note.trim())}`);
        else lines.push(REQUEST_STATUS_REPLY[r.status] ?? REQUEST_STATUS_REPLY.new);
        return clean_text(lines.join("\n"));
      })
      .join("\n\n");
  }

  try {
    const notifRepo = await import("./notifications.repo");
    let notifs: any[] = [];
    if (emailMatch) {
      notifs = await notifRepo.searchOfferNotificationsByEmail(emailMatch[0]);
    } else {
      notifs = await notifRepo.searchOfferNotificationsByCompany(name);
    }
    if (notifs.length) {
      return notifs.slice(0, 5).map((n: any) => {
        return clean_text([
          `📄 ${n.company_name ?? n.title ?? "طلب"}`,
          `المشروع: ${n.project_name ?? n.project_id ?? "—"}`,
          `حالة الطلب: جديد - في الإشعارات`,
          REQUEST_STATUS_REPLY.new
        ].join("\n"));
      }).join("\n\n");
    }
  } catch (e) {
    console.error("[notifications] search failed:", e);
  }

  try {
    let offers = emailMatch ? await offersRepo.searchOffersByEmail(emailMatch[0]) : [];
    if (!offers.length && !emailMatch) offers = await offersRepo.searchOffersByCompany(name);
    if (offers.length) return OFFER_PENDING_REPLY;
  } catch (e) {
    console.error("[answerRequestStatus] offers search failed, ignored:", e);
  }

  return REQUEST_NOT_FOUND;
}

// ─── OTP gate (الاستعلام عن حالة الطلب) ─────────────────────────────

const OTP_EMAIL_PROMPT = "للاستعلام عن حالة طلبكم، أرسل بريدكم الإلكتروني المسجل في الطلب 🙏";
const OTP_CODE_PROMPT = "تم إرسال كود التحقق إلى بريدكم الإلكتروني. أرسل الكود هنا للمتابعة (صالح لمدة 5 دقائق) ✅";
const OTP_WRONG_REPLY = "الكود غير صحيح. حاول مرة أخرى 🙏";
const OTP_BLOCKED_REPLY = "تم حظر هذا البريد مؤقتاً لمدة ساعة بسبب محاولات خاطئة متكررة. حاول لاحقاً 🙏";
const OTP_EXPIRED_REPLY = "انتهت صلاحية الكود. أرسل بريدكم الإلكتروني من جديد للمتابعة 🙏";
const OTP_SEND_FAILED_REPLY = "تعذر إرسال كود التحقق حالياً. حاول مرة أخرى لاحقاً 🙏";
const OTP_GENERIC_REPLY = "إذا كان البريد مسجلاً في الطلب سيصلك كود التحقق 🙏";
const OTP_NO_REQUEST_REPLY = "لا يوجد طلب مرتبط بالبريد المدخل. تأكد من البريد الإلكتروني وحاول مرة أخرى 🙏";

async function emailExistsAnywhere(email: string): Promise<boolean> {
  const repo = await import("./project-requests.repo");
  const requests = await repo.searchRequestsByEmail(email).catch(() => []);
  if (requests.length > 0) return true;
  const notifRepo = await import("./notifications.repo");
  const notifs = await notifRepo.searchOfferNotificationsByEmail(email).catch(() => []);
  return notifs.length > 0;
}

async function startOtpFlow(chatId: string, email: string): Promise<string> {
  if (await otpRepo.isBlocked(email)) return OTP_BLOCKED_REPLY;

  if (!(await emailExistsAnywhere(email))) return OTP_NO_REQUEST_REPLY;

  const existing = await otpRepo.findLatestByEmail(email);
  if (existing && new Date(existing.expires_at).getTime() > Date.now()) return OTP_GENERIC_REPLY;

  if (await otpRepo.countCodesSentSince(email, new Date(Date.now() - 60 * 1000).toISOString())) return OTP_GENERIC_REPLY;
  if ((await otpRepo.countCodesSentSince(email, new Date(Date.now() - 60 * 60 * 1000).toISOString())) >= 3) return OTP_GENERIC_REPLY;

  const code = String(Math.floor(100000 + Math.random() * 900000));
  await otpRepo.createCode(email, code, chatId);
  const sent = await sendResendEmail({
    to: email,
    subject: "كود التحقق — الاستعلام عن حالة الطلب",
    html: `<div dir="rtl" style="font-family:Arial,sans-serif;padding:20px"><h2>كود التحقق</h2><p>كود التحقق الخاص بالاستعلام عن حالة الطلب:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>صالح لمدة 5 دقائق.</p></div>`,
  });
  if (!sent) return OTP_SEND_FAILED_REPLY;
  await otpRepo.logCodeSent(email);
  return OTP_CODE_PROMPT;
}

async function verifyOtpCode(row: OtpRow, codeInput: string): Promise<string> {
  const now = Date.now();
  if (row.blocked_until && new Date(row.blocked_until).getTime() > now) return OTP_BLOCKED_REPLY;
  if (!row.expires_at || new Date(row.expires_at).getTime() < now) {
    await otpRepo.deleteCode(row.email);
    return OTP_EXPIRED_REPLY;
  }
  if (row.code === codeInput) {
    await otpRepo.deleteCode(row.email);
    return (await answerRequestStatus(row.email)) ?? OTP_EMAIL_PROMPT;
  }
  const attempts = await otpRepo.incrementAttempts(row.email);
  if (attempts >= 3) {
    await otpRepo.setBlockedUntil(row.email, new Date(now + 60 * 60 * 1000).toISOString());
    return OTP_BLOCKED_REPLY;
  }
  return OTP_WRONG_REPLY;
}

export const OFFER_FLOW_MARKER = "__OFFER_FLOW__";

const OFFER_KEYWORDS = [
  "كيف اقدم عرض سعر", "كيف أقدم عرض سعر", "عرض سعر", "تقديم عرض", "اقدم عرض", "أقدم عرض",
  "ارفع عرض", "أرفع عرض", "تسعير", "quote", "price offer", "submit offer",
];

const OFFER_TERMS = [
  "لتقديم عرض سعر على المشروع، اتبع الخطوات التالية:",
  "",
  "1) سجّل دخولك إلى لوحة العملاء أو أنشئ حساباً جديداً من صفحة تسجيل الدخول.",
  "2) اختر المشروع الذي ترغب بالتقديم عليه من قائمة المشاريع.",
  "3) اضغط على زر «تقديم عرض سعر» واملأ بيانات العرض.",
  "",
  "يمكنك الوصول إلى لوحة العملاء من رابط تسجيل الدخول الخاص بالعملاء.",
].join("\n");

function asksAboutOffer(text: string): boolean {
  const t = normalizeAr(text);
  return OFFER_KEYWORDS.some((k) => t.includes(normalizeAr(k)));
}

export const VIP_FLOW_MARKER = "__VIP_FLOW__";

const VIP_KEYWORDS = [
  "اشترك", "اشتراك", "vip", "ابغى اشترك", "اريد اشتراك", "اريد اشترك",
  "ابغى اشتراك", "الاشتراك", "اشتراك vip", "باقة", "باقه", "العملاء المميزون",
  "مميز", "اشتراك مميز", "اشترك vip",
];

const VIP_PLANS_TEXT = [
  "باقات اشتراك VIP المتاحة:",
  "",
  "باقة 100 ريال — 30 يوم",
  "تستقبل مشاريع خاصة عبر الإيميل بلا منافس + دعم فني VIP",
  "",
  "باقة 200 ريال — 60 يوم",
  "تستقبل مشاريع خاصة عبر الإيميل بلا منافس + دعم فني VIP",
  "",
  "باقة 300 ريال — 90 يوم",
  "تستقبل مشاريع خاصة عبر الإيميل بلا منافس + دعم فني VIP",
  "",
  "بيانات التحويل البنكي:",
  "البنك العربي — IBAN: SA8530100991109655808477",
  "",
  "اختر الباقة التي تناسبك، ثم عبّئ بياناتك وارفع صورة الإيصال.",
].join("\n");

function asksAboutVip(text: string): boolean {
  const t = normalizeAr(text);
  return VIP_KEYWORDS.some((k) => t.includes(normalizeAr(k)));
}
