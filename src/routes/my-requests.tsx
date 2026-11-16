import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { requestMyRequestsOtp, verifyMyRequestsOtp } from "@/lib/my-requests.functions";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Search, Loader2, ClipboardList } from "lucide-react";

export const Route = createFileRoute("/my-requests")({
  component: MyRequests,
});

const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: "جديد", cls: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  reviewing: { label: "قيد المراجعة", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  accepted: { label: "مقبول", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  rejected: { label: "مرفوض", cls: "bg-red-500/15 text-red-700 dark:text-red-300" },
};

type Row = {
  id: string;
  company_name: string | null;
  facility_location: string | null;
  status: string;
  created_at: string;
  project_name: string | null;
};

function MyRequests() {
  const requestCode = useServerFn(requestMyRequestsOtp);
  const verifyCode = useServerFn(verifyMyRequestsOtp);
  const [sessionId] = useState(() => crypto.randomUUID());
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState("");

  async function onRequestCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const result = await requestCode({ data: { email: email.trim(), sessionId } });
      if (!result.accepted) {
        setMessage(
          result.reason === "not_found"
            ? "لا يوجد طلب مرتبط بهذا البريد الإلكتروني. تأكد من البريد وحاول مرة أخرى."
            : result.reason === "blocked"
              ? "تم إيقاف المحاولات مؤقتًا. حاول لاحقًا."
              : "تم تجاوز حد إرسال الرموز. حاول لاحقًا.",
        );
        return;
      }
      setCodeSent(true);
      setMessage("سيصلك رمز التحقق على البريد المسجل خلال 5 دقائق.");
    } catch {
      setMessage("تعذر إرسال الرمز الآن. حاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  }

  async function onVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const result = await verifyCode({ data: { email: email.trim(), code, sessionId } });
      if (!result.valid) {
        if (result.reason === "blocked") {
          setLocked(true);
          setMessage("تم إيقاف المحاولات مؤقتًا بعد تجاوز عدد المحاولات المسموح. حاول لاحقًا.");
        } else if (result.reason === "expired") {
          setCodeSent(false);
          setMessage("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.");
        } else {
          setMessage("رمز التحقق غير صحيح.");
        }
        return;
      }
      setRows(result.rows as Row[]);
    } catch {
      setMessage("تعذر التحقق من الرمز الآن. حاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <section className="container mx-auto px-4 py-12">
        <div className="mx-auto max-w-3xl">
          <div className="text-center">
            <span className="inline-grid h-14 w-14 place-items-center rounded-2xl bg-[image:var(--gradient-accent)] text-accent-foreground">
              <ClipboardList className="h-7 w-7" />
            </span>
            <h1 className="mt-4 text-3xl font-extrabold md:text-4xl">طلباتي</h1>
            <p className="mt-2 text-muted-foreground">تحقق من بريدك الإلكتروني لعرض طلباتك بأمان.</p>
          </div>

          {!rows ? (
            <form onSubmit={codeSent ? onVerifyCode : onRequestCode} className="mt-8 space-y-3">
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="البريد الإلكتروني المستخدم في الطلب"
                  disabled={codeSent}
                  className="flex-1 rounded-lg border border-input bg-background px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-70"
                />
                {!codeSent ? (
                  <button type="submit" disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-5 py-3 text-sm font-bold text-background hover:bg-foreground/90 disabled:opacity-60">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} إرسال الرمز
                  </button>
                ) : null}
              </div>
              {codeSent ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    disabled={locked}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="أدخل رمز التحقق المكوّن من 6 أرقام"
                    className="flex-1 rounded-lg border border-input bg-background px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-70"
                  />
                  <button type="submit" disabled={loading || locked} className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-5 py-3 text-sm font-bold text-background hover:bg-foreground/90 disabled:opacity-60">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} عرض الطلبات
                  </button>
                </div>
              ) : null}
              {message ? <p className="text-center text-sm text-muted-foreground">{message}</p> : null}
            </form>
          ) : (
            <div className="mt-8">
              {rows.length === 0 ? (
                <div className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">لا توجد طلبات مرتبطة بهذا البريد.</div>
              ) : (
                <div className="space-y-3">
                  {rows.map((r) => {
                    const s = STATUS[r.status] ?? STATUS.new;
                    return (
                      <div key={r.id} className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-card)]">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="font-bold">{r.project_name ?? r.facility_location}</h3>
                            <p className="mt-1 text-sm text-muted-foreground"><span className="font-medium text-foreground">{r.company_name}</span></p>
                            <p className="mt-1 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("ar")}</p>
                          </div>
                          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
