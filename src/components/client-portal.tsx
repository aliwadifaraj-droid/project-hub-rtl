import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getMyClientProfile,
  getMyOffers,
  searchProjectsForClient,
  submitClientOffer,
  getClientSession,
  getAllProjectsForClient,
  saveClientPushSubscription,
  removeClientPushSubscription,
} from "@/lib/client.functions";
import { SiteHeader } from "@/components/site-header";
import { MeetingRoomButton } from "@/components/meeting-room";
import { SiteFooter } from "@/components/site-footer";
import {
  Building2, User, FileText, Search, Upload, LogOut, Lock,
  Loader2, CheckCircle2, Clock, XCircle, AlertCircle,
  TrendingUp, Briefcase, MapPin, Phone, MapPin as MapPinIcon, FileText as FileTextIcon,
  FolderKanban, Calendar, Crown, Images, Bell, X, ExternalLink,
  Smartphone, ScrollText, Info, LifeBuoy,
} from "lucide-react";

function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandalonePWA() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    (window.navigator as any).standalone === true
  );
}

function isIOSSafari() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isIOSInAppBrowser() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !isIOSSafari();
}

function getRiyadhGreeting() {
  if (typeof window === "undefined") return "مرحباً بك";
  try {
    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Riyadh",
        hour: "numeric",
        hour12: false,
      }).format(new Date())
    );
    return hour < 12 ? "صباح الخير" : "مساء الخير";
  } catch {
    return "مرحباً بك";
  }
}

type Tab = "projects" | "profile" | "offers" | "submit" | "policy" | "overview";

export function ClientPortal({ supportAction, vipAction }: { supportAction: React.ReactNode; vipAction: React.ReactNode }) {
  const [tab, setTab] = useState<Tab>("projects");
  const [notifStatus, setNotifStatus] = useState<"idle" | "subscribing" | "error">("idle");
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [showIOSHelp, setShowIOSHelp] = useState(false);
  const [greeting, setGreeting] = useState("مرحباً بك");
  const fetchSession = useServerFn(getClientSession);
  const doSaveSub = useServerFn(saveClientPushSubscription);
  const doRemoveSub = useServerFn(removeClientPushSubscription);
  const fetchProjects = useServerFn(getAllProjectsForClient);
  const fetchOffers = useServerFn(getMyOffers);

  const { data: session } = useQuery({
    queryKey: ["client-session"],
    queryFn: () => fetchSession(),
  });

  // نفس استعلامات التبويبات (نفس المفاتيح) — مشاركة ذاكرة التخزين المؤقت دون منطق جديد
  const { data: allProjects } = useQuery({
    queryKey: ["client-all-projects"],
    queryFn: () => fetchProjects(),
  });
  const { data: myOffers } = useQuery({
    queryKey: ["my-offers"],
    queryFn: () => fetchOffers(),
  });

  async function checkNotifPermission() {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setNotifEnabled(false);
      return;
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) { setNotifEnabled(false); return; }
      const sub = await reg.pushManager.getSubscription();
      setNotifEnabled(!!sub);
    } catch {
      setNotifEnabled(false);
    }
  }

  function urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64String2 = base64String.replace(/-/g, "+").replace(/_/g, "/");
    const rawData = atob(base64String2);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function subscribeToPush() {
    setNotifStatus("subscribing");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setNotifStatus("error"); return; }
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
      if (!vapidKey) { setNotifStatus("error"); return; }
      const existing = await registration.pushManager.getSubscription();
      if (existing) await existing.unsubscribe();
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) { setNotifStatus("error"); return; }
      await doSaveSub({ data: { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth } });
      setNotifEnabled(true);
      setNotifStatus("idle");
    } catch {
      setNotifStatus("error");
    }
  }

  async function unsubscribeFromPush() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) { sub.unsubscribe(); await doRemoveSub({ data: { endpoint: sub.endpoint } }); }
      }
      setNotifEnabled(false);
    } catch {
      setNotifStatus("error");
    }
  }

  async function handleToggleNotifications() {
    if (typeof window === "undefined") return;
    if (isIOS() && !isStandalonePWA()) { setShowIOSHelp(true); return; }
    if (notifEnabled) { await unsubscribeFromPush(); return; }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setNotifStatus("error"); return; }
    await subscribeToPush();
  }

  function handleLogout() { window.location.href = "/client-logout"; }

  useEffect(() => { checkNotifPermission(); }, []);
  useEffect(() => { setGreeting(getRiyadhGreeting()); }, []);

  const acceptedCount = (myOffers ?? []).filter((o: any) => o.is_accepted || o.status === "accepted").length;
  const isBlocked = session?.is_blocked === true;

  return (
    <div className="min-h-screen flex flex-col bg-[#fffbeb] pb-20">
      <SiteHeader />
      <div className="w-full border-b border-amber-200/70 bg-white px-4 py-2 sm:px-6 lg:px-8">
        <MeetingRoomButton userRole="client" variant="header" />
      </div>
      <div className="flex-1 w-full px-4 py-8 sm:px-6 lg:px-8">

        {/* بطاقة الترحيب البنية الداكنة — الجرس في الجهة اليسرى (end في RTL) */}
        <div className="relative mb-6 overflow-hidden rounded-2xl border border-[#46392a] bg-[#322719] p-6 text-[#f3ecdd] shadow-[var(--shadow-card)]">
          <button
            onClick={handleToggleNotifications}
            disabled={notifStatus === "subscribing"}
            aria-label={notifEnabled ? "الإشعارات مفعّلة" : "تفعيل الإشعارات"}
            title={notifEnabled ? "الإشعارات مفعّلة" : "تفعيل الإشعارات"}
            className={`absolute top-4 end-4 inline-flex h-6 w-fit items-center gap-1.5 rounded-full px-2 text-[11px] font-bold shadow transition disabled:opacity-60 ${
              notifEnabled
                ? "bg-emerald-500 text-white hover:bg-emerald-600"
                : "bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            {notifStatus === "subscribing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className={`h-3.5 w-3.5 ${notifEnabled ? "text-white" : "text-slate-800"}`} />}
            <span>{notifEnabled ? "الإشعارات مفعّلة" : "تفعيل الإشعارات"}</span>
            {notifStatus === "error" && <span className="h-1.5 w-1.5 rounded-full bg-destructive" />}
            {notifEnabled && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
          </button>

          <div className="flex items-center gap-3 pe-14">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/10 text-amber-200">
              <Building2 className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-[#cfc3ae]">{greeting}</p>
              <h1 className="text-xl font-bold text-white">لوحة العملاء</h1>
              <p className="truncate text-sm text-[#cfc3ae]">{session?.company_name || session?.email || ""}</p>
            </div>
          </div>

          {vipAction && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              {vipAction}
              <span className={`inline-flex h-6 w-fit items-center gap-1.5 rounded-full border px-2 text-[11px] font-semibold ${isBlocked ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isBlocked ? "bg-red-500" : "bg-emerald-500"}`} aria-hidden="true" />
                {isBlocked ? "حالة الحساب: مقيد" : "حالة الحساب: نشط"}
              </span>
            </div>
          )}
        </div>

        {/* بطاقات الإحصاءات */}
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard icon={<FolderKanban className="h-5 w-5 text-accent" />} label="المشاريع المتاحة" value={allProjects ? String(allProjects.length) : "—"} />
          <StatCard icon={<TrendingUp className="h-5 w-5 text-accent" />} label="عروضي المقدمة" value={myOffers ? String(myOffers.length) : "—"} />
          <StatCard icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />} label="العروض المقبولة" value={myOffers ? String(myOffers.length) : "—"} />
          <StatCard
            icon={<Bell className={`h-5 w-5 ${notifEnabled ? "text-emerald-600" : "text-muted-foreground"}`} />}
            label="حالة الإشعارات"
            value={notifEnabled ? "مفعّلة" : "غير مفعّلة"}
          />
        </div>

        {notifStatus === "error" && (
          <div className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-bold text-destructive">تعذّر تفعيل الإشعارات</p>
                <p className="mt-1 text-sm text-destructive/80">
                  يرجى التأكد من السماح بالإشعارات في المتصفح ثم المحاولة مرة أخرى.
                  {isIOS() && " على أجهزة الآيفون يجب إضافة الموقع للشاشة الرئيسية أولاً."}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="mb-6 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          <TabButton active={tab === "projects"} onClick={() => setTab("projects")} icon={<FolderKanban className="h-4 w-4" />}>المشاريع</TabButton>
          <TabButton active={tab === "offers"} onClick={() => setTab("offers")} icon={<TrendingUp className="h-4 w-4" />}>تتبع عروضي</TabButton>
          <TabButton active={tab === "submit"} onClick={() => setTab("submit")} icon={<FileText className="h-4 w-4" />}>تقديم عرض سعر</TabButton>
        </div>

        {tab === "projects" && <ProjectsTab />}
        {tab === "profile" && <ProfileTab />}
        {tab === "policy" && <PolicyTab />}
        {tab === "offers" && <OffersTab />}
        {tab === "submit" && <SubmitOfferTab />}
        {tab === "overview" && <OverviewTab />}
      </div>
      <SiteFooter />
      <BottomNav tab={tab} setTab={setTab} supportAction={supportAction} handleLogout={handleLogout} />
      {showIOSHelp && isIOS() && !isStandalonePWA() && (
        <IOSInstallHelp onClose={() => setShowIOSHelp(false)} />
      )}
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-[#fef3c7] p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-2">
        {icon}
        <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      </div>
      <p className="mt-2 text-xl font-bold">{value}</p>
    </div>
  );
}

type BottomNavItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  content?: React.ReactNode;
};

function BottomNav({ tab, setTab, supportAction, handleLogout }: {
  tab: Tab;
  setTab: (t: Tab) => void;
  supportAction: React.ReactNode;
  handleLogout: () => void;
}) {
  // الترتيب المرئي من اليمين لليسار في RTL = نفس ترتيب عناصر DOM
  const items: BottomNavItem[] = [
    { key: "profile", label: "بياناتي", icon: <User className="h-5 w-5" />, active: tab === "profile", onClick: () => setTab("profile") },
    { key: "support", label: "الدعم الفني", icon: <LifeBuoy className="h-5 w-5" />, content: supportAction },
    { key: "policy", label: "سياسة المنصة", icon: <ScrollText className="h-5 w-5" />, active: tab === "policy", onClick: () => setTab("policy") },
    { key: "overview", label: "لمحة", icon: <Info className="h-5 w-5" />, active: tab === "overview", onClick: () => setTab("overview") },
    { key: "logout", label: "تسجيل الخروج", icon: <LogOut className="h-5 w-5" />, onClick: handleLogout },
  ];
  return (
    <nav aria-label="التنقل السفلي" className="fixed inset-x-0 bottom-0 z-40 border-t border-amber-200/70 bg-white/95 backdrop-blur-md">
      <div className="flex items-stretch justify-around">
        {items.map((item) => {
          if (item.key === "support") {
            // عنصر الدعم الفني: يُعرض عبر supportAction القادم من الصفحة (رابط خارجي عادةً)
            return (
              <div key={item.key} className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10px] font-semibold text-muted-foreground">
                <span className="grid place-items-center">{item.icon}</span>
                <span className="max-w-full truncate">{item.label}</span>
                <span className="contents">{item.content}</span>
              </div>
            );
          }
          return (
            <button
              key={item.key}
              onClick={item.onClick}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold transition ${
                item.active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.icon}
              <span className="max-w-full truncate">{item.label}</span>
              <span className={`h-0.5 w-6 rounded-full ${item.active ? "bg-foreground" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function IOSInstallHelp({ onClose }: { onClose: () => void }) {
  const inAppBrowser = isIOSInAppBrowser();

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return (
    <div className="fixed inset-0 z-[200] flex items-end justify-center p-4 sm:items-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative z-10 w-full max-w-sm rounded-2xl border border-amber-300 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 bg-amber-500 px-5 py-4">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-white" />
            <h3 className="text-base font-bold text-white">تفعيل الإشعارات على آيفون</h3>
          </div>
          <button onClick={onClose} aria-label="إغلاق" className="rounded-lg bg-white/20 p-1.5 text-white transition hover:bg-white/30">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {inAppBrowser ? (
            <>
              <div className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-4">
                <p className="text-sm font-bold text-red-700">الموقع مفتوح داخل متصفح آخر، وليس Safari</p>
                <p className="mt-2 text-sm leading-relaxed text-red-700">
                  لن يظهر خيار «إضافة إلى الشاشة الرئيسية» هنا. يجب نقل الصفحة إلى Safari أولاً.
                </p>
              </div>
              <ol className="space-y-2">
                <li className="flex items-start gap-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">1</span>
                  <div>
                    <p className="text-sm font-bold text-gray-900">افتح قائمة المتصفح في أعلى الشاشة</p>
                    <p className="mt-0.5 text-xs text-gray-600">اضغط زر الخيارات أو زر المشاركة، ثم اختر «فتح في Safari»</p>
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">2</span>
                  <div>
                    <p className="text-sm font-bold text-gray-800">اضغط على <strong>«AA»</strong> في يسار شريط العنوان بأعلى Safari</p>
                    <p className="mt-0.5 text-xs text-gray-500">الشريط الذي يعرض عنوان الموقع</p>
                  </div>
                </li>
                <li className="flex items-start gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">3</span>
                  <p className="text-sm text-gray-800">اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> من القائمة</p>
                </li>
              </ol>
              <button onClick={onClose} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-white transition hover:bg-amber-600">
                فهمت — سأفتح الصفحة في Safari أولاً
              </button>
            </>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-gray-700">
                الإشعارات على آيفون تتطلب تثبيت الموقع كتطبيق أولاً. بعد التثبيت يعمل كل شيء تلقائياً.
              </p>

              {/* الطريقة الأسهل: iOS 17+ */}
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-4 space-y-3">
                <p className="text-xs font-bold text-amber-700 uppercase tracking-wide">الطريقة الأسهل — iOS 17 فما فوق</p>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">1</span>
                    <p className="text-sm text-gray-800">اضغط «فهمت» أدناه لإغلاق هذه اللوحة</p>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">2</span>
                    <div>
                      <p className="text-sm font-bold text-gray-800">اضغط على <strong>«AA»</strong> في يسار شريط العنوان بأعلى Safari</p>
                      <p className="mt-0.5 text-xs text-gray-500">الشريط الذي يعرض عنوان الموقع</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">3</span>
                    <p className="text-sm text-gray-800">اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> من القائمة</p>
                  </li>
                </ol>
              </div>

              {/* الطريقة القديمة: iOS 16 وما دون */}
              <details className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                <summary className="cursor-pointer text-xs font-semibold text-gray-600 select-none">
                  لم تجد «AA»؟ جرّب طريقة زر المشاركة (iOS 16 وما دون)
                </summary>
                <ol className="mt-3 space-y-2">
                  <li className="flex items-start gap-2 text-sm text-gray-700">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gray-400 text-[10px] font-bold text-white">1</span>
                    اضغط زر السهم <strong>↑</strong> في شريط Safari أسفل الشاشة
                  </li>
                  <li className="flex items-start gap-2 text-sm text-gray-700">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gray-400 text-[10px] font-bold text-white">2</span>
                    مرّر القائمة للأسفل واختر «إضافة إلى الشاشة الرئيسية»
                  </li>
                </ol>
              </details>

              <button onClick={onClose} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-bold text-white transition hover:bg-amber-600">
                فهمت — سأضغط «AA» في Safari
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TabButton({ active, onClick, icon, children }: {
  active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <button onClick={onClick} className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition sm:w-auto sm:justify-start ${active ? "bg-foreground text-background" : "border border-border bg-[#fffbeb] text-muted-foreground hover:bg-[#fef3c7]"}`}>
      {icon} {children}
    </button>
  );
}

type ClientProject = {
  id: string; name: string; description: string | null; location: string | null;
  duration: string | null; cover_url: string; pdf_url: string; status: string;
  is_exclusive: boolean; vip_end_at: string | null; created_at: string;
};

function ProjectsTab() {
  const fetchProjects = useServerFn(getAllProjectsForClient);
  const [selected, setSelected] = useState<ClientProject | null>(null);
  const { data: projects, isLoading } = useQuery({ queryKey: ["client-all-projects"], queryFn: () => fetchProjects() });

  if (isLoading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  if (!projects || projects.length === 0) {
    return (
      <div className="rounded-2xl border-border bg-[#fef3c7] p-12 text-center shadow-[var(--shadow-card)]">
        <Images className="mx-auto h-12 w-12 text-muted-foreground/50" />
        <h3 className="mt-4 text-lg font-bold">لا توجد مشاريع حالياً</h3>
        <p className="mt-2 text-sm text-muted-foreground">لم يتم نشر أي مشاريع بعد. يرجى العودة لاحقاً.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <FolderKanban className="h-5 w-5 text-accent" />
        <h2 className="text-lg font-bold">جميع المشاريع</h2>
        <span className="rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">{projects.length}</span>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {projects.map((p: ClientProject) => (
          <article key={p.id} onClick={() => setSelected(p)} className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-[#fef3c7] shadow-[var(--shadow-card)] transition hover:-translate-y-1 hover:shadow-[var(--shadow-elegant)]">
            <div className="relative aspect-[16/10] overflow-hidden bg-[#fef3c7]">
              {p.cover_url ? (
                <img src={p.cover_url} alt={p.name} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
              ) : (
                <div className="grid h-full w-full place-items-center text-muted-foreground/40"><Images className="h-10 w-10" /></div>
              )}
              {p.is_exclusive && (
                <span className="absolute top-3 end-3 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100/90 px-2.5 py-1 text-[11px] font-bold text-amber-700 backdrop-blur-sm">
                  <Crown className="h-3 w-3" /> حصري VIP
                </span>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-3 p-5">
              <h3 className="text-base font-bold leading-snug">{p.name}</h3>
              {p.description && <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{p.description}</p>}
              <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {p.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {p.location}</span>}
                {p.duration && <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> {p.duration}</span>}
              </div>
            </div>
          </article>
        ))}
      </div>
      {selected && <ProjectDetailModal project={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function ProjectDetailModal({ project, onClose }: { project: ClientProject; onClose: () => void }) {
  useEffect(() => {
    function handleEsc(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    document.addEventListener("keydown", handleEsc);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", handleEsc); document.body.style.overflow = ""; };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-[#fef3c7] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="flex-1">
            <h2 className="text-lg font-bold">{project.name}</h2>
            <div className="mt-1.5 flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {project.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {project.location}</span>}
              {project.duration && <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> {project.duration}</span>}
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {new Date(project.created_at).toLocaleDateString("ar")}</span>
            </div>
          </div>
          <button onClick={onClose} aria-label="إغلاق" className="shrink-0 rounded-lg border border-border bg-[#fffbeb] p-2 text-muted-foreground transition hover:bg-[#fef3c7] hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {project.cover_url && <div className="mb-5 overflow-hidden rounded-xl border-border"><img src={project.cover_url} alt={project.name} className="h-64 w-full object-cover" /></div>}
          {project.description && (
            <div className="mb-5">
              <h3 className="mb-2 text-sm font-bold">تفاصيل المشروع</h3>
              <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{project.description}</p>
            </div>
          )}
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {project.location && <div className="rounded-lg border-border bg-[#fffbeb] px-4 py-3"><p className="text-xs font-semibold text-muted-foreground">الموقع</p><p className="mt-0.5 text-sm font-medium">{project.location}</p></div>}
            {project.duration && <div className="rounded-lg border-border bg-[#fffbeb] px-4 py-3"><p className="text-xs font-semibold text-muted-foreground">المدة</p><p className="mt-0.5 text-sm font-medium">{project.duration}</p></div>}
          </div>
          {project.pdf_url ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-bold">ملف المشروع (PDF)</h3>
                <a href={project.pdf_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                  <ExternalLink className="h-3.5 w-3.5" /> فتح في نافذة جديدة
                </a>
              </div>
              <div className="overflow-hidden rounded-xl border border-border">
                <iframe src={project.pdf_url} title={project.name} className="h-[60vh] w-full" style={{ border: "none" }} />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border-border bg-[#fef3c7]/60 px-4 py-6 text-center">
              <FileText className="mx-auto h-8 w-8 text-muted-foreground/50" />
              <p className="mt-2 text-sm text-muted-foreground">لا يوجد ملف PDF لهذا المشروع</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ProfileTab() {
  const fetchProfile = useServerFn(getMyClientProfile);
  const { data: profile, isLoading } = useQuery({ queryKey: ["client-profile"], queryFn: () => fetchProfile() });

  if (isLoading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  const fields = [
    { icon: <Building2 className="h-4 w-4 text-muted-foreground" />, label: "اسم الشركة / المنشأة", value: profile?.company_name || "—" },
    { icon: <FileTextIcon className="h-4 w-4 text-muted-foreground" />, label: "البريد الإلكتروني", value: profile?.email || "—", locked: true },
    { icon: <Phone className="h-4 w-4 text-muted-foreground" />, label: "رقم الجوال", value: profile?.phone || "—" },
    { icon: <MapPinIcon className="h-4 w-4 text-muted-foreground" />, label: "المدينة", value: profile?.city || "—" },
    { icon: <FileText className="h-4 w-4 text-muted-foreground" />, label: "رقم السجل التجاري", value: profile?.cr_number || "غير متوفر" },
  ];

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-2xl border border-border bg-[#fef3c7] p-6 shadow-[var(--shadow-card)]">
        <div className="mb-5 flex items-center gap-2">
          <User className="h-5 w-5 text-accent" />
          <h2 className="text-lg font-bold">بيانات التسجيل</h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
            <Lock className="h-3 w-3" /> للعرض فقط
          </span>
        </div>
        <div className="space-y-3">
          {fields.map((f, i) => (
            <div key={i} className="flex items-start gap-3 rounded-lg border border-border bg-[#fffbeb] px-4 py-3">
              <span className="mt-0.5 shrink-0">{f.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-muted-foreground">{f.label}</p>
                <p className="mt-0.5 truncate text-sm font-medium">{f.value}</p>
              </div>
              {f.locked && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-600 border-amber-200">
                  <Lock className="h-3 w-3" /> ثابت
                </span>
              )}
            </div>
          ))}
        </div>
        {profile?.bio && (
          <div className="mt-3 rounded-lg border-border bg-[#fffbeb] px-4 py-3">
            <p className="text-xs font-semibold text-muted-foreground">نبذة عن الشركة</p>
            <p className="mt-1 text-sm leading-relaxed text-foreground">{profile.bio}</p>
          </div>
        )}
      </div>
      <div className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-4">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
          <div>
            <p className="text-sm font-bold text-blue-900">لتعديل بياناتك</p>
            <p className="mt-1 text-sm text-blue-700">لا يمكن تعديل البيانات ذاتياً بعد التسجيل. لطلب أي تعديل يرجى التواصل مع الإدارة عبر صفحة "تواصل بنا".</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PolicyTab() {
  const sections = [
    {
      num: "1",
      title: "التسجيل والحساب",
      clauses: [
        "التسجيل في منصة العمران مجاني.",
        "يحق للمنصة حذف الحساب أو إيقافه أو حظره عند انتهاك واضح لسياسة المنصة.",
      ],
    },
    {
      num: "2",
      title: "العداد التنازلي لتعميد المشاريع",
      clauses: [
        "عند تقديم عرض سعر للعملاء العاديين، ويصبح الطلب مقبولاً، يبدأ النظام عداداً تنازلياً من 3 ساعات. إذا وصل العداد إلى 0 ولم يتم تعميد المشروع، سيتم سحب المشروع وعرضه مرة أخرى أو إعطاؤه لعميل آخر.",
        "إذا كان العميل مميزاً ومشتركاً في إحدى الباقات الشهرية، وكان المشروع غير حصري، يبدأ العداد من 24 ساعة إلى 0، ويطبق عليه نفس الشرط.",
        "إذا كان المشروع حصرياً في مدينة المشترك، يبدأ العداد من 60 ساعة. إذا وصل العداد إلى 0 قبل أن يعتمد المشروع، يطبق عليه نفس الشرط.",
        "عند الاعتماد، يصبح المشروع ملكه، ويتم عقد اجتماع بين العميل وصاحب العمل وتحديد موعد لكتابة العقد.",
      ],
    },
    {
      num: "3",
      title: "تعميد المشاريع",
      clauses: [
        "بعد تقديم عرض السعر وقبوله من قبل المنصة، سيأتي للعميل بريد يقوم بتوجيهه إلى صفحته في المنصة، ثم اختيار اسم المشروع المعني، ثم الموافقة على إقرار العمولة، والتوقيع على الشاشة، واختيار إنشاء تعميد. وينشئ النظام التعميد.",
        "تتابع الإدارة التعميد ثم تعتمد مبلغ العمولة.",
        "هناك مبلغ بسيط سيتم دفعه بعد موافقة الإدارة، وهو رسوم ربط بين العميل ومهندس المشروع، إذا كان لا بد من اجتماع يعقد في غرفة الاجتماعات الموجودة في صفحة العميل. إذا لم يوجد، فلا داعي لدفع أي رسوم. هذا المبلغ ليس له علاقة بالعمولة.",
        "يتم دفع العمولة عند كتابة العقد، أو كما تم الاتفاق عليه في المنصة.",
      ],
    },
    {
      num: "4",
      title: "استغلال الثغرات - معدلة",
      clauses: [
        "أي عميل يستغل ثغرة في النظام أو يعبث بأنظمة المنصة، يحق للمنصة إيقاف حسابه مؤقتاً فوراً لحماية النظام، وإشعاره عبر الإيميل المرتبط بالمنشأة بسبب الإيقاف.",
        "للعميل حق الرد والتوضيح خلال 3 أيام عمل من تاريخ الإشعار، وبعد دراسة الرد، تقرر الإدارة إما إعادة تفعيل الحساب أو حذفه نهائياً، ويكون قرار الإدارة نهائياً.",
      ],
    },
    {
      num: "5",
      title: "مخالفة السياسات وحذف الحساب",
      clauses: [
        "عندما يخالف العميل سياسات المنصة مخالفة من المخالفات التي يتم الفصل فيها بحذف حسابه من منصة العمران، إذا كان العميل ليس مشتركاً، يتم إرسال إشعار حذف الحساب.",
        "عندما يكون صاحب الحساب مشتركاً كعميل مميز، إذا كان تطبيق قرار حذف الحساب في أول أيام الاشتراك، سوف تقوم الإدارة باسترداد مبلغ الباقة على حساب المشترك قبل الحذف، وبعد الاسترداد يتم حذف الحساب.",
      ],
    },
    {
      num: "6",
      title: "حدود مسؤولية المنصة بعد التعاقد",
      clauses: [
        "بعد ربط العميل بصاحب المشروع وكتابة العقد ومباشرة العمل، تكون العلاقة التعاقدية بين العميل وصاحب المشروع مباشرة، والمنصة ليست طرفاً في ذلك العقد، ولا تضمن تنفيذ أي من الطرفين لالتزاماته.",
        "لا تضمن المنصة سداد الدفعات ولا جودة التنفيذ ولا الالتزام بالمواعيد بين الطرفين ودور المنصة يقتصر على الربط وتوثيق الاتفاق المبرم عبر المنصة فقط.",
        "عند النزاعات، تحتفظ المنصة بسجل الاتفاقات التي تمت عبر المنصة، ويحق لأي طرف منازع طلب نسخة من بيانات اتفاقه الخاص، وتسلم المنصة البيانات وفقاً للأنظمة المعمول بها في المملكة العربية السعودية ونظام حماية البيانات الشخصية.",
        "لا يتم تسليم أي محادثات صوتية أو بيانات تخص طرفاً آخر إلا بموجب قرار قضائي أو طلب رسمي من جهة مختصة.",
      ],
    },
    {
      num: "7",
      title: "عدد العروض",
      clauses: [
        "يسمح للعميل تقديم عرض واحد في اليوم، وهذا تم تطبيقه على النظام، حفاظاً ومن أجل إتاحة الفرصة لجميع العملاء.",
      ],
    },
    {
      num: "8",
      title: "التعويض - معدلة",
      clauses: [
        "إذا رسى على العميل مشروع وتم إرسال إيميل عبر المنصة \"تم قبول طلبكم\"، ثم قام بتعميد المشروع، ثم سحب منه المشروع بسبب خطأ مثبت من المنصة أو مشكلة تقنية مثبتة في النظام، يحق للعميل تقديم طلب تعويض للإدارة خلال 7 أيام من تاريخ السحب.",
        "تدرس الإدارة الطلب، ويكون التعويض — في حال ثبوت الخطأ من المنصة — بأحد الخيارين التاليين فقط، ويُحدد بقرار من الإدارة:",
        "أ) إرجاع نفس المشروع إذا كان لا يزال متاحاً.",
        "ب) إتاحة فرصة أولوية للمشاركة في مشروع مشابه من حيث النوع والمدينة، عند توفره، عبر الإيميل الخاص وليس عبر صفحة المناقصات العامة.",
        "ولا يترتب على المنصة أي تعويض مالي أو التزام بتوفير مشروع محدد القيمة أو الحجم، ولا يعتبر هذا البند تعهداً ملزماً بتوفير مشروع بديل.",
      ],
    },
  ];

  return (
    <div className="max-w-3xl space-y-4">
      <div className="rounded-2xl border border-border bg-[#fef3c7] p-6 shadow-[var(--shadow-card)]">
        <div className="mb-5 flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-accent" />
          <h2 className="text-lg font-bold">سياسة منصة العمران</h2>
        </div>
        <div className="space-y-4">
          {sections.map((s) => (
            <div key={s.num} className="rounded-xl border border-border bg-[#fffbeb] p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-foreground text-xs font-bold text-background">{s.num}</span>
                <div className="flex-1">
                  <h3 className="text-sm font-bold">المادة {s.num}: {s.title}</h3>
                  <ol className="mt-2 list-inside list-decimal space-y-1.5">
                    {s.clauses.map((clause, idx) => (
                      <li key={idx} className="text-sm leading-relaxed text-muted-foreground">{clause}</li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-bold text-amber-900">إقرار الاستخدام</p>
              <p className="mt-1 text-sm text-amber-700">استمرارك في استخدام منصة العمران يعني قبولك الكامل لهذه السياسة وملحقاتها المستقبلية.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function OverviewTab() {
  return (
    <div className="max-w-3xl space-y-4">
      <div className="rounded-2xl border border-border bg-[#fef3c7] p-6 shadow-[var(--shadow-card)]">
        <div className="mb-5 flex items-center gap-2">
          <Info className="h-5 w-5 text-accent" />
          <h2 className="text-lg font-bold">لمحة</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          منصة العمران، منصة إلكترونية سعودية تعرض المشاريع للمناقصات عبر العملاء الذين يمتلكون حسابات في المنصة. التسجيل مجاناً، وتقديم عرض السعر عبر حسابك بكل سهولة.
        </p>
      </div>
    </div>
  );
}

function OffersTab() {
  const fetchOffers = useServerFn(getMyOffers);
  const { data: offers, isLoading } = useQuery({ queryKey: ["my-offers"], queryFn: () => fetchOffers() });

  if (isLoading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  if (!offers || offers.length === 0) {
    return (
      <div className="rounded-2xl border-border bg-[#fef3c7] p-12 text-center shadow-[var(--shadow-card)]">
        <Briefcase className="mx-auto h-12 w-12 text-muted-foreground/50" />
        <h3 className="mt-4 text-lg font-bold">لا توجد عروض بعد</h3>
        <p className="mt-2 text-sm text-muted-foreground">لم تقم بتقديم أي عرض سعر حتى الآن. استخدم تبويب "تقديم عرض سعر" للبدء.</p>
      </div>
    );
  }

  const statusMap: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
    new: { label: "جديد", color: "text-blue-600 bg-blue-50 border-blue-200", icon: <Clock className="h-3.5 w-3.5" /> },
    reviewing: { label: "قيد المراجعة", color: "text-amber-600 bg-amber-50 border-amber-200", icon: <Clock className="h-3.5 w-3.5" /> },
    pending: { label: "قيد الانتظار", color: "text-amber-600 bg-amber-50 border-amber-200", icon: <Clock className="h-3.5 w-3.5" /> },
    accepted: { label: "مقبول", color: "text-emerald-600 bg-emerald-50 border-emerald-200", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
    rejected: { label: "مرفوض", color: "text-destructive bg-destructive/5 border-destructive/20", icon: <XCircle className="h-3.5 w-3.5" /> },
  };

  return (
    <div className="space-y-3">
      <div className="mb-4 flex items-center gap-2">
        <TrendingUp className="h-5 w-5 text-accent" />
        <h2 className="text-lg font-bold">عروضي المقدمة</h2>
        <span className="rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">{offers.length}</span>
      </div>
      {offers.map((offer: any) => {
        const s = statusMap[offer.status] ?? statusMap.new;
        return (
          <div key={offer.id} className="rounded-xl border border-border bg-[#fef3c7] p-4 shadow-sm transition hover:shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">{offer.project_name || "—"}</h3>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.color}`}>{s.icon} {s.label}</span>
                </div>
                <div className="mt-2 flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Building2 className="h-3 w-3" /> {offer.company_name}</span>
                  {offer.amount && <span className="inline-flex items-center gap-1"><TrendingUp className="h-3 w-3" /> {offer.amount}</span>}
                  <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {new Date(offer.created_at).toLocaleDateString("ar")}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {offer.is_accepted && <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-600">عرض مقبول</span>}
                {offer.pdf_filename && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><FileText className="h-3 w-3" /> {offer.pdf_filename}</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SubmitOfferTab() {
  const fetchSession = useServerFn(getClientSession);
  const doSearch = useServerFn(searchProjectsForClient);
  const doSubmit = useServerFn(submitClientOffer);
  const qc = useQueryClient();
  const { data: session } = useQuery({ queryKey: ["client-session"], queryFn: () => fetchSession() });

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedProject, setSelectedProject] = useState<any | null>(null);
  const [amount, setAmount] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfKey, setPdfKey] = useState("");
  const [pdfFilename, setPdfFilename] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [searched, setSearched] = useState(false);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true); setSearched(true); setResult(null);
    try { setSearchResults(await doSearch({ data: { q: searchQuery.trim() } })); }
    catch { setSearchResults([]); }
    finally { setSearching(false); }
  }

  function selectProject(project: any) { setSelectedProject(project); setResult(null); setSearchQuery(""); setSearchResults([]); setSearched(false); }
  function clearSelection() { setSelectedProject(null); setAmount(""); setPdfFile(null); setPdfKey(""); setPdfFilename(""); setResult(null); }

  async function handlePdfUpload(file: File) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { setResult({ ok: false, message: "حجم الملف يجب أن يكون أقل من 20 ميغابايت" }); return; }
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") { setResult({ ok: false, message: "يجب أن يكون الملف بصيغة PDF" }); return; }
    setUploading(true); setResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("purpose", "bid-pdf");
      const res = await fetch("/api/public/upload", { method: "POST", body: formData });
      const json = await res.json();
      if (!res.ok || !json?.key) throw new Error(json?.error || "فشل رفع الملف");
      setPdfKey(json.key); setPdfFilename(file.name); setPdfFile(file);
      setResult({ ok: true, message: "تم رفع الملف بنجاح" });
    } catch (err) {
      setPdfKey("");
      setResult({ ok: false, message: err instanceof Error ? err.message : "فشل رفع الملف" });
    } finally { setUploading(false); }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !selectedProject) return;
    if (!amount?.trim()) { setResult({ ok: false, message: "السعر مطلوب" }); return; }
    if (!pdfKey) { setResult({ ok: false, message: "يجب رفع ملف PDF" }); return; }
    setSubmitting(true); setResult(null);
    try {
      const res = await doSubmit({ data: { projectId: selectedProject?.id || "", projectName: selectedProject?.name?.trim() || "", amount: amount?.trim() || "", pdfKey, pdfFilename: pdfFilename?.trim() || "offer.pdf" } });
      setResult({ ok: res.ok, message: res.message });
      if (res.ok) { qc.invalidateQueries({ queryKey: ["my-offers"] }); clearSelection(); }
    } catch (err) {
      setResult({ ok: false, message: err instanceof Error ? err.message : "حدث خطأ" });
    } finally { setSubmitting(false); }
  }

  return (
    <div className="space-y-4">
      <div className="mb-4 flex items-center gap-2">
        <FileText className="h-5 w-5 text-accent" />
        <h2 className="text-lg font-bold">تقديم عرض سعر</h2>
      </div>
      {session && (
        <div className="rounded-xl border-border bg-[#fef3c7]/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1 font-semibold"><Building2 className="h-4 w-4 text-accent" /> {session.company_name}</span>
            <span className="text-muted-foreground">{session.email}</span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">سيتم تقديم العرض باسم الشركة والبريد المسجل أعلاه (لا يمكن تغييرهما)</p>
        </div>
      )}
      {!selectedProject ? (
        <div className="rounded-2xl border border-border bg-[#fef3c7] p-6 shadow-[var(--shadow-card)]">
          <h3 className="mb-4 text-sm font-bold">ابحث عن المشروع</h3>
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 end-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="اكتب اسم المشروع..." className="inp ps-4 pe-10" autoFocus />
            </div>
            <button type="submit" disabled={searching || !searchQuery.trim()} className="inline-flex items-center gap-2 rounded-lg bg-foreground px-5 py-2.5 text-sm font-bold text-background transition hover:bg-foreground/90 disabled:opacity-60">
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} بحث
            </button>
          </form>
          {searched && !searching && searchResults.length === 0 && <p className="mt-4 text-center text-sm text-muted-foreground">لا توجد نتائج مطابقة</p>}
          {searchResults.length > 0 && (
            <div className="mt-4 space-y-2">
              {searchResults.map((p) => (
                <button key={p.id} onClick={() => selectProject(p)} className="block w-full rounded-lg border border-border bg-[#fffbeb] p-4 text-right transition hover:border-accent hover:bg-[#fef3c7]/70">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-sm">{p.name}</h4>
                      {p.location && <p className="mt-0.5 text-xs text-muted-foreground inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {p.location}</p>}
                    </div>
                    {p.is_exclusive && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-600 border-amber-200">حصري VIP</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border-border bg-[#fef3c7] p-6 shadow-[var(--shadow-card)]">
          <div className="mb-5 rounded-lg border border-border bg-[#fef3c7]/60 p-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold">{selectedProject.name}</h3>
                {selectedProject.location && <p className="mt-0.5 text-xs text-muted-foreground inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {selectedProject.location}</p>}
              </div>
              <button type="button" onClick={clearSelection} className="text-xs text-muted-foreground hover:text-foreground">تغيير</button>
            </div>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">السعر المقدم</label>
              <input type="text" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="مثال: 50000" className="inp" required />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">ملف العرض PDF</label>
              <input type="file" accept=".pdf,application/pdf" onChange={(e) => e.target.files?.[0] && handlePdfUpload(e.target.files[0])} className="inp" required />
              {uploading && <p className="text-xs mt-1">جاري الرفع...</p>}
              {pdfFilename && <p className="text-xs mt-1 text-emerald-600">✓ {pdfFilename}</p>}
            </div>
            {result && (
              <div className={`rounded-lg px-4 py-3 text-sm ${result.ok ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-destructive/5 text-destructive border-destructive/20"}`}>
                {result.message}
              </div>
            )}
            <button type="submit" disabled={submitting || uploading || !pdfKey} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-foreground px-5 py-3 text-sm font-bold text-background transition hover:bg-foreground/90 disabled:opacity-60">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} ارسال العرض
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
