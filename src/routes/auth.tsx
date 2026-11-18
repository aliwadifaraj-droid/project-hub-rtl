import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Eye, HardHat, Loader2, LockKeyhole, Mail, UserPlus } from "lucide-react";
import { signIn, signUp, getMe } from "@/lib/auth.functions";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const doSignIn = useServerFn(signIn);
  const doSignUp = useServerFn(signUp);
  const doGetMe = useServerFn(getMe);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    doGetMe().then((me) => { if (me) navigate({ to: "/admin", replace: true }); }).catch(() => undefined);
  }, [doGetMe, navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setInfo(null); setLoading(true);
    try {
      if (mode === "login") await doSignIn({ data: { email, password } });
      else await doSignUp({ data: { email, password } });
      navigate({ to: "/admin", replace: true });
    } catch (err) { setError(err instanceof Error ? err.message : "حدث خطأ"); }
    finally { setLoading(false); }
  }

  const isLogin = mode === "login";
  return <div className="min-h-screen bg-[#F9F5EE] px-4 py-10 text-[#201A17] sm:px-8 sm:py-16" dir="rtl">
    <main className="mx-auto max-w-2xl">
      <section className="rounded-[2rem] border border-[#E6DDCF] bg-white px-6 py-10 shadow-[0_16px_45px_rgba(104,82,42,0.08)] sm:px-14 sm:py-14">
        <div className="text-center">
          <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full border-2 border-[#C19A2E] text-[#C19A2E] sm:h-36 sm:w-36">
            <HardHat className="h-16 w-16 stroke-[1.25] sm:h-[4.5rem] sm:w-[4.5rem]" />
          </div>
          <h2 className="mt-8 text-4xl font-extrabold tracking-tight text-[#B78918] sm:text-5xl">منصة العمران</h2>
          <p className="mt-3 text-2xl font-semibold text-[#C9B98F] sm:text-3xl">للمشاريع والمقاولات</p>
          <h1 className="mt-12 text-4xl font-extrabold tracking-tight sm:text-5xl">{isLogin ? "دخول لوحة التحكم" : "إنشاء حساب جديد"}</h1>
          <p className="mt-6 text-xl text-[#201A17] sm:text-2xl">سجل الدخول إلى حساب الإدارة</p>
        </div>

        <form onSubmit={onSubmit} className="mt-12 space-y-8">
          <div>
            <label htmlFor="admin-email" className="mb-3 block text-right text-2xl font-bold">البريد الإلكتروني *</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute right-5 top-1/2 h-8 w-8 -translate-y-1/2 text-[#B78918]" />
              <input id="admin-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="example@email.com" autoComplete="email" className="h-20 w-full rounded-full border-2 border-[#C19A2E] bg-white px-7 pl-16 pr-20 text-xl outline-none placeholder:text-[#9B9B9B] focus:ring-2 focus:ring-[#C19A2E]" />
            </div>
          </div>
          <div>
            <label htmlFor="admin-password" className="mb-3 block text-right text-2xl font-bold">كلمة المرور *</label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute right-5 top-1/2 h-8 w-8 -translate-y-1/2 text-[#B78918]" />
              <Eye className="pointer-events-none absolute left-5 top-1/2 h-8 w-8 -translate-y-1/2 text-[#B78918]" />
              <input id="admin-password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} placeholder="••••••••" autoComplete="current-password" className="h-20 w-full rounded-full border-2 border-[#C19A2E] bg-white px-7 pl-20 pr-20 text-xl outline-none placeholder:text-[#999999] focus:ring-2 focus:ring-[#C19A2E]" />
            </div>
          </div>
          {error ? <p className="text-center text-sm text-destructive">{error}</p> : null}
          {info ? <p className="text-center text-sm text-emerald-600">{info}</p> : null}
          <button type="submit" disabled={loading} className="inline-flex h-20 w-full items-center justify-center gap-3 rounded-2xl bg-[#C19A2E] px-5 text-2xl font-bold text-white transition hover:bg-[#AE881F] disabled:opacity-60">
            {loading ? <Loader2 className="h-7 w-7 animate-spin" /> : <LockKeyhole className="h-7 w-7" />}
            {isLogin ? "تسجيل الدخول" : "إنشاء الحساب"}
          </button>
          {isLogin ? <Link to="/forgot-password" className="flex h-20 w-full items-center justify-center rounded-2xl border-2 border-[#E2DED6] bg-white text-2xl font-semibold text-[#201A17] transition hover:bg-[#FAF8F3]">نسيت كلمة السر؟</Link> : null}
          <Link to="/" className="block text-center text-xl text-[#A6802A] transition hover:text-[#80621E]">العودة للموقع</Link>
        </form>
      </section>
    </main>
  </div>;
}
