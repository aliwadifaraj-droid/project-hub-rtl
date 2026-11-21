import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { signInClient, signUpClient, getClientSession } from "@/lib/client.functions";
import { getProjectOwnerSession, signInProjectOwner, signUpProjectOwner } from "@/lib/project-owner.functions";
import { signInTeacher, registerTeacher } from "@/lib/haraj.functions";
import { SiteHeader } from "@/components/site-header";
import { SAUDI_CITIES } from "@/lib/saudi-cities";
import { Loader2, Lock, UserPlus, Building2, Hammer, Users, Mail, Eye, EyeOff, HardHat } from "lucide-react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

export const Route = createFileRoute("/client-login")({
  head: () => ({
    meta: [
      { name: "theme-color", content: "#0f172a" },
      { name: "apple-mobile-web-app-title", content: "لوحة العميل" },
    ],
    links: [
      { rel: "manifest", href: "/manifest-client.json" },
    ],
  }),
  component: UnifiedLoginPage,
});

type Role = "client" | "owner" | "teacher";
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const PROFESSIONS = [
  "مهندس مدني",
  "مهندس معماري",
  "حداد",
  "نجار",
  "بناء",
  "كهربائي",
  "سباك",
  "مليس",
  "دهان",
  "أخرى",
];

const HARAJ_CITIES = [
  "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر",
  "الظهران", "الجبيل", "الأحساء", "الهفوف", "القطيف", "حفر الباطن",
  "الخرج", "بريدة", "عنيزة", "الرس", "تبوك", "أبها", "خميس مشيط", "نجران",
  "جازان", "صبيا", "حائل", "سكاكا", "عرعر", "رفحاء", "الباحة", "بلجرشي",
  "الطائف", "ينبع", "القنفذة", "الليث", "القريات", "طريف", "وادي الدواسر",
  "بيشة", "محايل عسير", "الزلفي", "المجمعة", "الدوادمي", "عفيف", "شرورة",
  "تثليث",
];

const ROLE_META: Record<Role, { label: string; icon: typeof Users; desc: string }> = {
  client: { label: "عميل", icon: Users, desc: "متابعة المشاريع وتقديم عروض الأسعار" },
  owner: { label: "صاحب مشروع", icon: Building2, desc: "نشر مشاريعك ومتابعة الطلبات الواردة" },
  teacher: { label: "معلم — حراج المعلمين", icon: Hammer, desc: "إدارة ملفك المهني ومتابعة العروض" },
};

function UnifiedLoginPage() {
  const navigate = useNavigate();
  const doSignInClient = useServerFn(signInClient);
  const doSignUpClient = useServerFn(signUpClient);
  const fetchClientSession = useServerFn(getClientSession);
  const doSignInOwner = useServerFn(signInProjectOwner);
  const doSignUpOwner = useServerFn(signUpProjectOwner);
  const fetchOwnerSession = useServerFn(getProjectOwnerSession);
  const doSignInTeacher = useServerFn(signInTeacher);
  const doRegisterTeacher = useServerFn(registerTeacher);

  const [role, setRole] = useState<Role>("client");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [crNumber, setCrNumber] = useState("");
  const [bio, setBio] = useState("");
  const [fullName, setFullName] = useState("");
  const [profession, setProfession] = useState("");
  const [professionOther, setProfessionOther] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPromptEvent | null>(null);
  const [installMessage, setInstallMessage] = useState<string | null>(null);

  useEffect(() => {
    fetchClientSession()
      .then((s) => {
        if (s) navigate({ to: "/client-portal", replace: true });
      })
      .catch(() => undefined);
    fetchOwnerSession()
      .then((s) => {
        if (s) navigate({ to: "/project-owner", replace: true });
      })
      .catch(() => undefined);
  }, [fetchClientSession, fetchOwnerSession, navigate]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw-client.js").catch(() => {});
    }
    const handler = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as InstallPromptEvent);
      setInstallMessage(null);
    };
    const installedHandler = () => {
      setDeferredPrompt(null);
      setInstallMessage("تمت إضافة لوحة العميل إلى الشاشة الرئيسية");
    };
    window.addEventListener("beforeinstallprompt", handler);
    window.addEventListener("appinstalled", installedHandler);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installedHandler);
    };
  }, []);

  function showInstallInstructions() {
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) {
      setInstallMessage("لوحة العميل مضافة بالفعل إلى الشاشة الرئيسية");
      return;
    }

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    setInstallMessage(
      isIOS
        ? "اضغط على زر المشاركة في سفاري ثم «إلى الشاشة الرئيسية»"
        : "افتح قائمة المتصفح ثم اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»",
    );
  }

  async function handleInstallClick() {
    setInstallMessage(null);
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      setDeferredPrompt(null);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice.outcome === "accepted") {
          setInstallMessage("جارٍ إضافة لوحة العميل إلى الشاشة الرئيسية");
        }
      } catch {
        showInstallInstructions();
      }
      return;
    }

    showInstallInstructions();
  }

  function switchRole(next: Role) {
    setRole(next);
    setMode("login");
    setError(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (role === "client") {
        if (mode === "login") {
          await doSignInClient({ data: { email, password } });
          const session = await fetchClientSession();
          if (!session) {
            throw new Error("حسابك موقوف حالياً. لا يمكنك الدخول إلى لوحة العملاء.");
          }
        } else {
          if (!companyName.trim()) throw new Error("اسم الشركة مطلوب");
          if (!phone.trim()) throw new Error("رقم الجوال مطلوب");
          if (!city.trim()) throw new Error("المدينة مطلوبة");
          await doSignUpClient({
            data: { email, password, company_name: companyName, phone, city, cr_number: crNumber, bio },
          });
        }
        navigate({ to: "/client-portal", replace: true });
      } else if (role === "owner") {
        if (mode === "login") {
          await doSignInOwner({ data: { email, password } });
        } else {
          await doSignUpOwner({
            data: { email, password, company_name: companyName, phone, city, cr_number: crNumber, bio },
          });
        }
        navigate({ to: "/project-owner", replace: true });
      } else {
        if (mode === "login") {
          const result = await doSignInTeacher({ data: { email, password } });
          localStorage.setItem("teacher_name", result.name);
          navigate({ to: "/haraj/dashboard", replace: true });
        } else {
          if (!fullName.trim()) throw new Error("الاسم الكامل مطلوب");
          if (!/^05\d{8}$/.test(phone.trim())) throw new Error("يجب أن يبدأ الرقم بـ 05 ويتكون من 10 أرقام");
          if (!city) throw new Error("المدينة مطلوبة");
          if (!profession) throw new Error("المهنة مطلوبة");
          if (profession === "أخرى" && !professionOther.trim()) throw new Error("يرجى كتابة المهنة");
          await doRegisterTeacher({
            data: {
              full_name: fullName.trim(),
              phone: phone.trim(),
              city,
              profession,
              profession_other: professionOther.trim() || "",
              email: email.trim(),
              password,
            },
          });
          toast.success("تم التسجيل بنجاح! سجّل دخولك الآن.");
          setMode("login");
          setPassword("");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ");
    } finally {
      setLoading(false);
    }
  }

  const isLogin = mode === "login";
  const isTeacher = role === "teacher";
  const isClientOrOwner = role === "client" || role === "owner";
  const isBlockedError = error?.includes("حسابك موقوف") ?? false;

  return (
    <div className="min-h-screen bg-[#f6efea] px-4 py-6 sm:py-10" dir="rtl">
      <SiteHeader />
      <Toaster />
      <main className="mx-auto flex min-h-[calc(100vh-80px)] max-w-6xl items-center justify-center">
        <div className="w-full max-w-[520px] rounded-[40px] border border-[#eadfd4] bg-[#fffdfa] px-5 py-8 shadow-[0_24px_70px_rgba(88,65,42,0.14)] sm:px-10 sm:py-10">
          <div className="mb-8 text-center">
            <div className="mb-4 flex items-center justify-center gap-3 text-[#3a2615]">
              <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-[#a97925] bg-[#f5eadb] text-[#a97925]">
                <HardHat className="h-9 w-9" strokeWidth={1.7} />
              </span>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">منصة العمران</h1>
            </div>
            <p className="text-sm font-medium text-[#8a7a6d]">سجّل الدخول إلى حسابك</p>
          </div>

          <div className="mb-7 grid grid-cols-3 gap-2.5" role="tablist" aria-label="نوع الحساب">
            {(Object.keys(ROLE_META) as Role[]).map((r) => {
              const meta = ROLE_META[r];
              const Icon = meta.icon;
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchRole(r)}
                  className={`flex min-h-14 items-center justify-center rounded-xl border px-2 py-3 text-sm font-bold transition-all duration-200 sm:text-base ${
                    active
                      ? "border-[#a97925] bg-[#b88326] text-white shadow-[0_6px_14px_rgba(169,121,37,0.22)]"
                      : "border-[#eee4d9] bg-[#f3ece4] text-[#654923] hover:border-[#d6bd9b] hover:bg-[#eee2d4]"
                  }`}
                >
                  <span className="hidden"><Icon className="h-5 w-5" /></span>
                  {meta.label.replace(" — حراج المعلمين", "")}
                </button>
              );
            })}
          </div>

          </div>

          <div className="mb-7 grid grid-cols-3 gap-2.5" role="tablist" aria-label="نوع الحساب">
            {(Object.keys(ROLE_META) as Role[]).map((r) => {
              const meta = ROLE_META[r];
              const Icon = meta.icon;
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchRole(r)}
                  className={`flex min-h-14 items-center justify-center rounded-xl border px-2 py-3 text-sm font-bold transition-all duration-200 sm:text-base ${
                    active
                      ? "border-[#a97925] bg-[#b88326] text-white shadow-[0_6px_14px_rgba(169,121,37,0.22)]"
                      : "border-[#eee4d9] bg-[#f3ece4] text-[#654923] hover:border-[#d6bd9b] hover:bg-[#eee2d4]"
                  }`}
                >
                  <span className="hidden"><Icon className="h-5 w-5" /></span>
                  {meta.label.replace(" — حراج المعلمين", "")}
                </button>
              );
            })}
          </div>

          <p className="mb-7 text-center text-base text-[#75685d]">{ROLE_META[role].desc}</p>

          <form onSubmit={onSubmit} className="space-y-5">
            {!isLogin && isTeacher && (
              <>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">الاسم الكامل *</label>
                  <div className="relative">
                    <Users className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#a97925]" />
                    <input
                      type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] py-3.5 pl-4 pr-12 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="مثال: محمد عبدالله"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">رقم الهاتف *</label>
                  <div className="relative">
                    <input
                      type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] py-3.5 pl-4 pr-4 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="05xxxxxxxx" dir="ltr"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">المدينة *</label>
                  <select required value={city} onChange={(e) => setCity(e.target.value)} className="w-full appearance-none rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15">
                    <option value="">اختر المدينة</option>
                    {HARAJ_CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">المهنة *</label>
                  <select required value={profession} onChange={(e) => setProfession(e.target.value)} className="w-full appearance-none rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15">
                    <option value="">اختر المهنة</option>
                    {PROFESSIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  {profession === "أخرى" && (
                    <input
                      type="text" value={professionOther}
                      onChange={(e) => setProfessionOther(e.target.value)}
                      className="mt-2 w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="اكتب مهنتك هنا"
                    />
                  )}
                </div>
              </>
            )}

            {!isLogin && isClientOrOwner && (
              <>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">اسم الشركة / المنشأة *</label>
                  <input
                    type="text" required value={companyName} onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="مثال: شركة المقاولات المتقدمة"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">رقم الجوال *</label>
                  <input
                    type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="05xxxxxxxx"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">المدينة *</label>
                  <select
                    required value={city} onChange={(e) => setCity(e.target.value)}
                    className="w-full appearance-none rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15"
                  >
                    <option value="">اختر المدينة</option>
                    {SAUDI_CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">رقم السجل التجاري (اختياري)</label>
                  <input
                    type="text" value={crNumber} onChange={(e) => setCrNumber(e.target.value)}
                    className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="1010xxxxxx"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold">نبذة عن الشركة (اختياري)</label>
                  <textarea
                    value={bio} onChange={(e) => setBio(e.target.value)}
                    className="min-h-[80px] w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="نبذة مختصرة عن شركتك"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-semibold">البريد الإلكتروني *</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#a97925]" />
                <input
                  type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] py-3.5 pl-12 pr-4 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" placeholder="example@email.com" dir="ltr"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold">كلمة المرور *</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#a97925]" />
                <input
                  type={showPassword ? "text" : "password"} required value={password} onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] py-3.5 pl-12 pr-12 text-sm text-[#3a2615] outline-none transition placeholder:text-[#a69a8e] focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15" minLength={6} dir="ltr"
                />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#a97925] transition hover:text-[#7e581d]">
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive" role="alert">
                <p>{error}</p>
                {isBlockedError && (
                  <Link
                    to="/contact"
                    className="mt-3 inline-flex w-full items-center justify-center rounded-lg border border-foreground bg-foreground px-4 py-2.5 text-sm font-bold text-background transition hover:bg-foreground/90"
                  >
                    التواصل مع الإدارة عبر صفحة «تواصل بنا»
                  </Link>
                )}
              </div>
            )}

            <button
              type="submit" disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#b88326] px-5 py-3.5 text-base font-bold text-white shadow-[0_8px_18px_rgba(169,121,37,0.22)] transition hover:bg-[#a67320] disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isLogin ? "تسجيل الدخول" : "إنشاء الحساب"}
            </button>

            {isLogin && isClientOrOwner && (
              <Link
                to="/forgot-password"
                className="inline-flex w-full items-center justify-center rounded-2xl border border-[#b88326] bg-transparent px-5 py-3.5 text-base font-bold text-[#76511d] transition hover:bg-[#f3e8dc]"
              >
                نسيت كلمة السر؟
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                setMode(isLogin ? "signup" : "login");
                setError(null);
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-[#b88326] bg-[#fffdfa] px-5 py-3.5 text-base font-bold text-[#76511d] transition hover:bg-[#f3e8dc]"
            >
              {isLogin ? "إنشاء حساب جديد" : "العودة لتسجيل الدخول"}
            </button>
            <p className="pt-1 text-center text-xs text-[#8f8174]">بالتسجيل أنت توافق على الشروط والأحكام وسياسة الخصوصية</p>
            <Link to="/" className="block text-center text-xs text-[#8f8174] transition hover:text-[#76511d]">
              العودة للموقع
            </Link>
          </form>

          <button
            type="button"
            onClick={handleInstallClick}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-2.5 text-xs font-semibold text-[#8f8174] transition hover:bg-[#f3e8dc] hover:text-[#76511d]"
          >
            أضف لوحة العميل للشاشة الرئيسية 📱
          </button>
          {installMessage && (
            <p className="mt-2 text-center text-xs text-[#8f8174]" role="status">
              {installMessage}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
