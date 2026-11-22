import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Eye, EyeOff, HardHat, Hammer, Loader2, Lock, Mail, Users } from "lucide-react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { SiteHeader } from "@/components/site-header";
import { SAUDI_CITIES } from "@/lib/saudi-cities";
import { getClientSession, signInClient, signUpClient } from "@/lib/client.functions";
import { getProjectOwnerSession, signInProjectOwner, signUpProjectOwner } from "@/lib/project-owner.functions";
import { registerTeacher, signInTeacher } from "@/lib/haraj.functions";

export const Route = createFileRoute("/client-login")({
  head: () => ({ meta: [{ name: "theme-color", content: "#0f172a" }, { name: "apple-mobile-web-app-title", content: "لوحة العميل" }], links: [{ rel: "manifest", href: "/manifest-client.json" }] }),
  component: UnifiedLoginPage,
});

type Role = "client" | "owner" | "teacher";
const ROLE_META: Record<Role, { label: string; description: string; icon: typeof Users }> = {
  client: { label: "عميل", description: "متابعة المشاريع وتقديم عروض الأسعار", icon: Users },
  owner: { label: "صاحب مشروع", description: "نشر مشاريعك ومتابعة الطلبات الواردة", icon: Building2 },
  teacher: { label: "معلم", description: "إدارة ملفك المهني ومتابعة العروض", icon: Hammer },
};
const PROFESSIONS = ["مهندس مدني", "مهندس معماري", "حداد", "نجار", "بناء", "كهربائي", "سباك", "مليس", "دهان", "أخرى"];
const HARAJ_CITIES = ["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الطائف", "أبها", "تبوك", "حائل", "جازان", "نجران", "بريدة", "الخرج", "ينبع", "الأحساء"];
const inputClass = "w-full rounded-2xl border border-[#d9cdbf] bg-[#fffdfa] px-4 py-3.5 text-sm text-[#3a2615] outline-none focus:border-[#a97925] focus:ring-2 focus:ring-[#a97925]/15";
const OWNER_SESSION_RETRY_DELAYS_MS = [100, 250, 500] as const;

function Field({ label, children }: { label: string; children: React.ReactNode }): React.ReactElement {
  return <div><label className="mb-1.5 block text-sm font-semibold">{label}</label>{children}</div>;
}

async function getConfirmedOwnerSession(fetchOwnerSession: () => Promise<Awaited<ReturnType<typeof getProjectOwnerSession>>>) {
  let session = await fetchOwnerSession();
  for (const delay of OWNER_SESSION_RETRY_DELAYS_MS) {
    if (session) break;
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
    session = await fetchOwnerSession();
  }
  return session;
}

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

  useEffect(() => {
    fetchClientSession().then((session) => { if (session) navigate({ to: "/client-portal", replace: true }); }).catch(() => undefined);
    fetchOwnerSession().then((session) => { if (session) navigate({ to: "/project-owner", replace: true }); }).catch(() => undefined);
  }, [fetchClientSession, fetchOwnerSession, navigate]);

  function switchRole(nextRole: Role): void { setRole(nextRole); setMode("login"); setError(null); }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setError(null); setLoading(true);
    try {
      if (role === "client") {
        if (mode === "login") {
          await doSignInClient({ data: { email, password } });
          navigate({ to: "/client-portal", replace: true });
          return;
        }
        if (!companyName.trim()) throw new Error("اسم الشركة مطلوب");
        if (!phone.trim()) throw new Error("رقم الجوال مطلوب");
        if (!city) throw new Error("المدينة مطلوبة");
        await doSignUpClient({ data: { email, password, company_name: companyName, phone, city, cr_number: crNumber, bio } });
        navigate({ to: "/client-portal", replace: true }); return;
      }
      if (role === "owner") {
        if (mode === "login") await doSignInOwner({ data: { email, password } });
        else {
          if (!companyName.trim()) throw new Error("اسم الشركة مطلوب");
          if (!phone.trim()) throw new Error("رقم الجوال مطلوب");
          if (!city) throw new Error("المدينة مطلوبة");
          await doSignUpOwner({ data: { email, password, company_name: companyName, phone, city, cr_number: crNumber, bio } });
        }
        const ownerSession = await getConfirmedOwnerSession(fetchOwnerSession);
        if (!ownerSession) throw new Error("تعذر تأكيد جلسة الدخول");
        navigate({ to: "/project-owner", replace: true }); return;
      }
      if (mode === "login") {
        const result = await doSignInTeacher({ data: { email, password } });
        localStorage.setItem("teacher_name", result.name);
        navigate({ to: "/haraj/dashboard", replace: true }); return;
      }
      if (!fullName.trim()) throw new Error("الاسم الكامل مطلوب");
      if (!/^05\d{8}$/.test(phone.trim())) throw new Error("يجب أن يبدأ الرقم بـ 05 ويتكون من 10 أرقام");
      if (!city || !profession) throw new Error("المدينة والمهنة مطلوبتان");
      if (profession === "أخرى" && !professionOther.trim()) throw new Error("يرجى كتابة المهنة");
      await doRegisterTeacher({ data: { full_name: fullName.trim(), phone: phone.trim(), city, profession, profession_other: professionOther.trim(), email: email.trim(), password } });
      toast.success("تم التسجيل بنجاح! سجّل دخولك الآن."); setMode("login"); setPassword("");
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "حدث خطأ أثناء تسجيل الدخول");
    } finally { setLoading(false); }
  }

  const isLogin = mode === "login";
  const isBusiness = role === "client" || role === "owner";
  const isBlockedError = error?.includes("حسابك موقوف") ?? false;
  return (
    <div className="min-h-screen bg-[#f6efea] px-4 py-6 sm:py-10" dir="rtl"><SiteHeader /><Toaster />
      <main className="mx-auto flex min-h-[calc(100vh-80px)] max-w-6xl items-center justify-center"><div className="w-full max-w-[520px] rounded-[40px] border border-[#eadfd4] bg-[#fffdfa] px-5 py-8 shadow-[0_24px_70px_rgba(88,65,42,0.14)] sm:px-10 sm:py-10">
        <div className="mb-8 text-center"><div className="mb-4 flex items-center justify-center gap-3 text-[#3a2615]"><span className="grid h-16 w-16 place-items-center rounded-full border-2 border-[#a97925] bg-[#f5eadb] text-[#a97925]"><HardHat className="h-9 w-9" strokeWidth={1.7} /></span><h1 className="text-3xl font-black tracking-tight sm:text-4xl">منصة العمران</h1></div><p className="text-sm font-medium text-[#8a7a6d]">سجّل الدخول إلى حسابك</p></div>
        <div className="mb-7 grid grid-cols-3 gap-2.5" role="tablist" aria-label="نوع الحساب">{(Object.keys(ROLE_META) as Role[]).map((accountRole) => { const meta = ROLE_META[accountRole]; const Icon = meta.icon; const active = role === accountRole; return <button key={accountRole} type="button" role="tab" aria-selected={active} onClick={() => switchRole(accountRole)} className={`flex min-h-14 items-center justify-center gap-1 rounded-xl border px-2 py-3 text-sm font-bold transition-all sm:text-base ${active ? "border-[#a97925] bg-[#b88326] text-white shadow-[0_6px_14px_rgba(169,121,37,0.22)]" : "border-[#eee4d9] bg-[#f3ece4] text-[#654923] hover:border-[#d6bd9b]"}`}><Icon className="h-4 w-4" />{meta.label}</button>; })}</div>
        <p className="mb-7 text-center text-base text-[#75685d]">{ROLE_META[role].description}</p>
        <form onSubmit={onSubmit} className="space-y-5">
          {!isLogin && role === "teacher" && <><Field label="الاسم الكامل *"><input type="text" required value={fullName} onChange={(event) => setFullName(event.target.value)} className={inputClass} /></Field><Field label="رقم الهاتف *"><input type="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="05xxxxxxxx" className={inputClass} /></Field><Field label="المدينة *"><select required value={city} onChange={(event) => setCity(event.target.value)} className={inputClass}><option value="">اختر المدينة</option>{HARAJ_CITIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field><Field label="المهنة *"><select required value={profession} onChange={(event) => setProfession(event.target.value)} className={inputClass}><option value="">اختر المهنة</option>{PROFESSIONS.map((item) => <option key={item} value={item}>{item}</option>)}</select>{profession === "أخرى" && <input type="text" value={professionOther} onChange={(event) => setProfessionOther(event.target.value)} placeholder="اكتب مهنتك هنا" className={`mt-2 ${inputClass}`} />}</Field></>}
          {!isLogin && isBusiness && <><Field label="اسم الشركة / المنشأة *"><input type="text" required value={companyName} onChange={(event) => setCompanyName(event.target.value)} className={inputClass} /></Field><Field label="رقم الجوال *"><input type="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="05xxxxxxxx" className={inputClass} /></Field><Field label="المدينة *"><select required value={city} onChange={(event) => setCity(event.target.value)} className={inputClass}><option value="">اختر المدينة</option>{SAUDI_CITIES.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field><Field label="رقم السجل التجاري (اختياري)"><input type="text" value={crNumber} onChange={(event) => setCrNumber(event.target.value)} className={inputClass} /></Field><Field label="نبذة عن الشركة (اختياري)"><textarea value={bio} onChange={(event) => setBio(event.target.value)} className={`${inputClass} min-h-[80px]`} /></Field></>}
          <Field label="البريد الإلكتروني *"><div className="relative"><Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#a97925]" /><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="example@email.com" dir="ltr" className={`${inputClass} pl-12`} /></div></Field>
          <Field label="كلمة المرور *"><div className="relative"><Lock className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#a97925]" /><input type={showPassword ? "text" : "password"} required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} dir="ltr" className={`${inputClass} pl-12 pr-12`} /><button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"} className="absolute right-4 top-1/2 -translate-y-1/2 text-[#a97925]">{showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button></div></Field>
          {error && <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert"><p>{error}</p>{isBlockedError && <Link to="/contact" className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-[#17100b] px-4 py-2.5 font-bold text-white">التواصل مع الإدارة عبر صفحة «تواصل بنا»</Link>}</div>}
          <button type="submit" disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#b88326] px-5 py-3.5 text-base font-bold text-white shadow-[0_8px_18px_rgba(169,121,37,0.22)] transition hover:bg-[#a67320] disabled:opacity-60">{loading && <Loader2 className="h-4 w-4 animate-spin" />}{isLogin ? "تسجيل الدخول" : "إنشاء الحساب"}</button>
          {isLogin && isBusiness && <Link to="/forgot-password" className="inline-flex w-full items-center justify-center rounded-2xl border border-[#b88326] px-5 py-3.5 text-base font-bold text-[#76511d] transition hover:bg-[#f3e8dc]">نسيت كلمة السر؟</Link>}
          <button type="button" onClick={() => { setMode(isLogin ? "signup" : "login"); setError(null); }} className="inline-flex w-full items-center justify-center rounded-2xl border border-[#b88326] bg-[#fffdfa] px-5 py-3.5 text-base font-bold text-[#76511d] transition hover:bg-[#f3e8dc]">{isLogin ? "إنشاء حساب جديد" : "العودة لتسجيل الدخول"}</button><p className="pt-1 text-center text-xs text-[#8f8174]">بالتسجيل أنت توافق على الشروط والأحكام وسياسة الخصوصية</p><Link to="/" className="block text-center text-xs text-[#8f8174] transition hover:text-[#76511d]">العودة للموقع</Link>
        </form>
      </div></main>
    </div>
  );
}
