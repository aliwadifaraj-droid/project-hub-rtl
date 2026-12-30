import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { hashPassword, verifyPassword, signSessionToken, setSessionCookie, getSessionClaims } from "./auth.server";
import { findClientByEmail, createClient } from "./clients.repo";
import * as clientRepo from "./client.repo";
import * as projectsRepo from "./projects.repo";
import * as notificationsRepo from "./notifications.repo";
import { ensureProjectTypeColumn } from "./project-requests.repo";
import * as blockedRepo from "./blocked.repo";
import { BLOCKED_MESSAGE } from "./blocked.functions";
import { detectCity } from "./vip-notify.server";
import { requireAuth } from "./auth-middleware.server";
import { resolveStoredFileUrl } from "./storage-url";
import { insertSubscription, deleteSubscription } from "./push.repo";
import { getClientIp, checkRateLimit, recordFailedAttempt, resetRateLimit, formatRetryMs } from "./rate-limiter";
import { assertEmailAvailable } from "./email-dedup";

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const SIGNUP_MAX_ATTEMPTS = 3;
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_LOCKOUT_MS = 60 * 60 * 1000;
const OFFER_DAILY_LIMIT = 1;
const OFFER_WINDOW_MS = 24 * 60 * 60 * 1000;

function loginRateKey(email: string): string { return `login:${getClientIp()}:${email}`; }
function signupRateKey(): string { return `signup:${getClientIp()}`; }

const clientCredsSchema = z.object({
  email: z.string().email().max(255).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(6).max(72),
});

const signUpClientSchema = clientCredsSchema.extend({
  company_name: z.string().trim().min(2).max(200),
  phone: z.string().trim().min(4).max(40),
  city: z.string().trim().min(1).max(100),
  cr_number: z.string().trim().max(50).optional().default(""),
  bio: z.string().trim().max(2000).optional().default(""),
});

export const signUpClient = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => signUpClientSchema.parse(d))
  .handler(async ({ data }) => {
    const sKey = signupRateKey();
    const sLimit = checkRateLimit(sKey, SIGNUP_MAX_ATTEMPTS, SIGNUP_WINDOW_MS, SIGNUP_LOCKOUT_MS);
    if (!sLimit.allowed) throw new Error(formatRetryMs(sLimit.retryAfterMs));
    await assertEmailAvailable(data.email, "لوحة العملاء");
    const hash = await hashPassword(data.password);
    const clientId = await createClient(data.email, hash);
    await clientRepo.createClientProfile(clientId, data.email, {
      company_name: data.company_name, phone: data.phone, city: data.city,
      cr_number: data.cr_number, bio: data.bio,
    });
    resetRateLimit(sKey);
    const token = await signSessionToken({ sub: clientId, email: data.email, roles: ["client"] });
    setSessionCookie(token);
    return { id: clientId, email: data.email, roles: ["client"] };
  });

export const signInClient = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => clientCredsSchema.parse(d))
  .handler(async ({ data }) => {
    const key = loginRateKey(data.email);
    const limit = checkRateLimit(key, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS, LOGIN_LOCKOUT_MS);
    if (!limit.allowed) throw new Error(formatRetryMs(limit.retryAfterMs));
    const client = await findClientByEmail(data.email);
    if (!client) {
      recordFailedAttempt(key, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS, LOGIN_LOCKOUT_MS);
      throw new Error("بيانات الدخول غير صحيحة");
    }
    const ok = await verifyPassword(data.password, client.password_hash);
    if (!ok) {
      recordFailedAttempt(key, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS, LOGIN_LOCKOUT_MS);
      throw new Error("بيانات الدخول غير صحيحة");
    }
    resetRateLimit(key);
    const token = await signSessionToken({ sub: client.id, email: client.email, roles: ["client"] });
    setSessionCookie(token);
    return { id: client.id, email: client.email, roles: ["client"] };
  });

export const getClientSession = createServerFn({ method: "GET" }).handler(async () => {
  const claims = await getSessionClaims();
  if (!claims || !claims.roles?.includes("client")) return null;
  let profile = await clientRepo.getClientProfile(claims.sub);
  if (!profile) profile = await clientRepo.getClientProfileByEmail(claims.email);
  if (!profile) return null;
  const is_blocked = await blockedRepo.isBlocked(profile.company_name, profile.email);
  return { id: claims.sub, email: claims.email, company_name: profile.company_name, is_blocked, profile };
});

export const getMyClientProfile = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    let profile = await clientRepo.getClientProfile(context.userId);
    if (!profile) profile = await clientRepo.getClientProfileByEmail(context.email);
    return profile;
  });

const updateClientProfileSchema = z.object({ cr_number: z.string().trim().min(1, "رقم السجل التجاري مطلوب").max(50) });

export const updateMyClientProfile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: unknown) => updateClientProfileSchema.parse(d))
  .handler(async ({ context, data }) => {
    let profile = await clientRepo.getClientProfile(context.userId);
    if (!profile) profile = await clientRepo.getClientProfileByEmail(context.email);
    if (!profile) throw new Error("الملف غير موجود");
    await clientRepo.updateClientProfile(profile.user_id, { cr_number: data.cr_number });
    return { ok: true };
  });

export const getMyOffers = createServerFn({ method: "GET" }).handler(async () => {
  const claims = await getSessionClaims();
  if (!claims) throw new Error("Unauthorized");
  let profile = await clientRepo.getClientProfile(claims.sub);
  if (!profile) profile = await clientRepo.getClientProfileByEmail(claims.email);
  if (!profile) return [];
  const pendingByEmail = await notificationsRepo.searchOfferNotificationsByEmail(profile.email, 200);
  const pendingByCompany = await notificationsRepo.searchOfferNotificationsByCompany(profile.company_name, 200);
  const seenIds = new Set<string>();
  const mergedRaw = [...pendingByEmail, ...pendingByCompany].filter((n) => {
    if (seenIds.has(n.id)) return false;
    seenIds.add(n.id);
    return true;
  });
  const byOfferKey = new Map<string, typeof mergedRaw[number]>();
  for (const n of mergedRaw) {
    const key = `${n.project_id ?? ""}|${n.pdf_key ?? ""}`;
    if (!byOfferKey.has(key)) byOfferKey.set(key, n);
  }
  const { db, rowsToObjects } = await import("./db");
  const r = await db.execute(
    `SELECT id, project_id, company_name, facility_location, email, pdf_url, status, submitter_type, project_type, note, created_at
     FROM project_requests WHERE lower(trim(email)) = lower(trim(?)) OR lower(trim(company_name)) = lower(trim(?))
     ORDER BY created_at DESC LIMIT 200`,
    [profile.email, profile.company_name],
  );
  const accepted = rowsToObjects<any>(r).map((row) => ({
    id: String(row.id), project_id: row.project_id ?? null, project_name: row.facility_location ?? "",
    company_name: String(row.company_name ?? ""), email: String(row.email ?? ""), amount: "",
    pdf_key: row.pdf_url ?? null, pdf_filename: null, status: String(row.status ?? "new"),
    source: row.project_type ?? "platform", created_at: String(row.created_at ?? ""), is_accepted: true,
  }));
  const pending = Array.from(byOfferKey.values()).map((n) => ({
    id: n.id, project_id: n.project_id, project_name: n.project_name ?? "", company_name: n.company_name ?? "",
    email: n.email ?? "", amount: n.amount ?? "", pdf_key: n.pdf_key, pdf_filename: n.pdf_filename,
    status: n.offer_status ?? "new", source: n.source ?? "platform", created_at: n.created_at, is_accepted: false,
  }));
  return [...pending, ...accepted];
});

export const getAllProjectsForClient = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const rows = await projectsRepo.listAllProjects();
    return Promise.all(rows.map(async (p) => {
      const exclusive = await projectsRepo.getProjectExclusive(p.id).catch(() => null);
      const activeExclusive = !!exclusive && Date.now() < new Date(exclusive.vip_end_at).getTime();
      const cover_url = await resolveStoredFileUrl(p.cover_image, 60 * 60 * 24 * 7).catch(() => "");
      const pdf_url = p.pdf_file ? await resolveStoredFileUrl(p.pdf_file, 60 * 60 * 24 * 7).catch(() => "") : "";
      return { id: p.id, name: p.name, description: p.description, location: p.location, duration: p.duration,
        cover_url, pdf_url, is_exclusive: activeExclusive, vip_end_at: activeExclusive ? exclusive!.vip_end_at : null, created_at: p.created_at };
    }));
  } catch (e) {
    console.error("[getAllProjectsForClient] unexpected error:", e);
    return [];
  }
});

export const searchProjectsForClient = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ q: z.string().trim().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const rows = await projectsRepo.searchByName(data.q);
    return Promise.all(rows.map(async (p) => {
      const exclusive = await projectsRepo.getProjectExclusive(p.id).catch(() => null);
      const activeExclusive = !!exclusive && Date.now() < new Date(exclusive.vip_end_at).getTime();
      return { id: p.id, name: p.name, location: p.location, is_exclusive: activeExclusive,
        vip_end_at: activeExclusive ? exclusive!.vip_end_at : null };
    }));
  });

const submitClientOfferSchema = z.object({
  projectId: z.string().uuid(), projectName: z.string().trim().min(2).max(200),
  amount: z.string().trim().min(1).max(60), pdfKey: z.string().trim().min(1).max(500),
  pdfFilename: z.string().trim().min(1).max(200),
});

export const submitClientOffer = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => submitClientOfferSchema.parse(d))
  .handler(async ({ data }) => {
    const claims = await getSessionClaims();
    if (!claims) throw new Error("يجب تسجيل الدخول");
    let profile = await clientRepo.getClientProfile(claims.sub);
    if (!profile) profile = await clientRepo.getClientProfileByEmail(claims.email);
    if (!profile) throw new Error("الملف غير موجود، يرجى إكمال بياناتك أولاً");
    const companyName = profile.company_name;
    const email = profile.email;
    const { db, rowsToObjects } = await import("./db");
    await ensureProjectTypeColumn();
    const since = new Date(Date.now() - OFFER_WINDOW_MS).toISOString();
    const recentOffers = await db.execute(
      `SELECT COUNT(*) AS cnt FROM (
         SELECT COALESCE(project_id, '') || '|' || COALESCE(pdf_key, '') AS k FROM notifications
          WHERE email = ? AND source = 'client_portal' AND created_at > ?
         UNION SELECT COALESCE(project_id, '') || '|' || COALESCE(pdf_url, '') AS k FROM project_requests
          WHERE email = ? AND project_type = 'client_portal' AND created_at > ?)`,
      [email, since, email, since],
    );
    if (Number(rowsToObjects<{ cnt: number }>(recentOffers)[0]?.cnt ?? 0) >= OFFER_DAILY_LIMIT) {
      return { ok: false as const, message: "لقد وصلت إلى الحد الأقصى من تقديم العروض اليومي (عرض في اليوم). حاول غداً." };
    }
    await projectsRepo.ensureOffersEnabledColumn();
    const project = await projectsRepo.getById(data.projectId);
    if (!project) return { ok: false as const, message: "المشروع غير موجود" };
    const projByName = await projectsRepo.getByNameExact(data.projectName);
    if (!projByName || projByName.id !== data.projectId) return { ok: false as const, message: "اسم المشروع غير مطابق" };
    if (project.status === "cancelled") return { ok: false as const, message: "⚠️ تنبيه: تم إلغاء هذا المشروع ولا يمكنك التقديم عليه" };
    if (project.status === "delivered") return { ok: false as const, message: "⚠️ تنبيه: هذا المشروع تم تسليمه ولا يمكن التقديم عليه" };
    const exclusive = await projectsRepo.getProjectExclusive(project.id).catch(() => null);
    if (exclusive && Date.now() < new Date(exclusive.vip_end_at).getTime()) {
      const projectCity = detectCity(project.location ?? "");
      const { getActiveVipByEmail } = await import("./vip.repo");
      const vipRow = await getActiveVipByEmail(email).catch(() => null);
      const isVipActive = !!vipRow && (!vipRow.expires_at || new Date(vipRow.expires_at).getTime() > Date.now());
      const vipCityMatches = isVipActive && !!projectCity && vipRow!.city && vipRow!.city.trim().toLowerCase() === projectCity.trim().toLowerCase();
      if (!vipCityMatches) return { ok: false as const, message: `هذا المشروع حصري خاص بعملاء VIP${projectCity ? ` في ${projectCity}` : ""}` };
    }
    if (await notificationsRepo.checkDuplicateOffer({ projectName: data.projectName, companyName, projectId: project.id })) {
      return { ok: false as const, message: "هذا المشروع سبق وتم تقديم عرض سعر له من قبلكم" };
    }
    if (await blockedRepo.isBlocked(companyName, email)) return { ok: false as const, message: BLOCKED_MESSAGE };
    const recentDup = await db.execute(
      `SELECT id FROM notifications WHERE user_id = ? AND project_id = ? AND pdf_key = ? AND created_at > datetime('now', '-30 seconds') LIMIT 1`,
      [claims.sub, project.id, data.pdfKey],
    );
    if (recentDup.rows.length > 0) return { ok: false as const, message: "تم استلام عرضك بنجاح. سيتم اشعاركم بأي تحديث" };
    const checkEmailNotif = await db.execute(`SELECT id FROM notifications WHERE email = $1 AND project_name = $2 AND status = 'pending'`, [email, data.projectName]);
    if (checkEmailNotif.rows.length > 0) return { ok: false as const, message: "هذا الايميل مستخدم في عرض سعر سابق لنفس المشروع" };
    const checkNameNotif = await db.execute(`SELECT id FROM notifications WHERE company_name = $1 AND project_name = $2 AND status = 'pending'`, [companyName, data.projectName]);
    if (checkNameNotif.rows.length > 0) return { ok: false as const, message: "اسم المنشأة مستخدم في عرض سعر سابق لنفس المشروع" };
    const checkEmailReq = await db.execute(`SELECT id FROM project_requests WHERE email = $1 AND facility_location = $2`, [email, data.projectName]);
    if (checkEmailReq.rows.length > 0) return { ok: false as const, message: "هذا الايميل مستخدم في عرض سعر سابق لنفس المشروع" };
    const checkNameReq = await db.execute(`SELECT id FROM project_requests WHERE company_name = $1 AND facility_location = $2`, [companyName, data.projectName]);
    if (checkNameReq.rows.length > 0) return { ok: false as const, message: "اسم المنشأة مستخدم في عرض سعر سابق لنفس المشروع" };
    const staff = await listAdminUserIds();
    const ids = await notificationsRepo.insertOfferNotificationMany(staff.map((uid) => ({
      user_id: uid, title: "عرض سعر جديد", body: `${companyName} — ${data.projectName} — ${data.amount}`,
      link: "/admin/offers", project_id: project.id, project_name: data.projectName, company_name: companyName,
      email, amount: data.amount, pdf_key: data.pdfKey, pdf_filename: data.pdfFilename, source: "client_portal",
      submitter_type: "user", offer_status: "new", status: "pending",
    })));
    return { ok: true as const, id: ids[0] ?? "", message: "تم استلام عرضك بنجاح. سيتم اشعاركم بأي تحديث" };
  });

export const saveClientPushSubscription = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().url().max(2000), p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }).parse(d))
  .handler(async ({ data }) => {
    const claims = await getSessionClaims();
    if (!claims) throw new Error("يجب تسجيل الدخول");
    await insertSubscription({ userId: claims.sub, endpoint: data.endpoint, p256dh: data.p256dh, auth: data.auth });
    return { ok: true };
  });

export const removeClientPushSubscription = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().url().max(2000) }).parse(d))
  .handler(async ({ data }) => {
    await deleteSubscription(data.endpoint);
    return { ok: true };
  });

async function listAdminUserIds(): Promise<string[]> {
  const { db, rowsToObjects } = await import("./db");
  const r = await db.execute(`SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','employee')`);
  return rowsToObjects<{ user_id: string }>(r).map((x) => String(x.user_id));
}
