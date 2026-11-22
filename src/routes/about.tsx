import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import {
  ArrowRight,
  Building2,
  Eye,
  Handshake,
  LayoutDashboard,
  ShieldCheck,
  Target,
  Timer,
  Users,
  Wrench,
} from "lucide-react";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "من نحن — منصة العمران" },
      { name: "description", content: "تعرف على منصة العمران، رؤيتنا ورسالتنا وقيمنا وخدماتنا." },
    ],
  }),
  component: AboutPage,
});

const values = [
  { title: "الشفافية", description: "عروض واضحة، وأسعار مكشوفة، بدون مفاجآت.", icon: Eye },
  { title: "الجودة", description: "مقاولون مصنّفون، وأعمال تُسلّم بمعايير تليق بمشروعك.", icon: ShieldCheck },
  { title: "سرعة الإنجاز", description: "مناقصات سريعة، ومتابعة مستمرة من فريق العمل، لأن وقتك له قيمة.", icon: Timer },
  { title: "الثقة", description: "نحن وسيطك الأمين، نحمي حقك وحق المقاول.", icon: Handshake },
];

const services = [
  {
    title: "لوحة العملاء — للمؤسسات والمقاولين",
    description:
      "خاصة بالمؤسسات التي ترغب بتقديم عروض الأسعار والمنافسة على المشاريع المطروحة.",
    icon: Building2,
  },
  {
    title: "لوحة صاحب المشروع",
    description:
      "خاصة بالراغبين بالانضمام معنا لطرح مشاريعهم، والبحث عن مقاول مناسب، ومتابعة جميع إجراءات التقديمات من خلال لوحة تحكم خاصة بهم، خطوة بخطوة.",
    icon: LayoutDashboard,
  },
  {
    title: "لوحة حراج المعلمين",
    description:
      "خاصة بأصحاب المهن الفردية والمهندسين الباحثين عن عمل، لعرض مهاراتهم والوصول لفرص حقيقية.",
    icon: Wrench,
  },
];

const stats = [
  { value: "+350", label: "مقاول مصنّف مسجل" },
  { value: "+40", label: "مشروع" },
  { value: "24/7", label: "متابعة من فريق العمل" },
  { value: "+252", label: "معلم ومهندس مسجل لدينا" },
  { value: "+155", label: "صاحب مشروع مسجل" },
];

function AboutPage() {
  return (
    <div className="min-h-screen" dir="rtl">
      <SiteHeader />

      <main className="container mx-auto max-w-4xl px-4 py-12 sm:py-16">
        <section className="text-center">
          <h1 className="text-4xl font-extrabold sm:text-5xl">من نحن</h1>
          <p className="mt-3 text-lg font-semibold text-muted-foreground">نحن منصة العمران.</p>
        </section>

        <section className="mt-10 rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
          <p className="leading-8">
            منصة إلكترونية بحتة، هدفنا نسهّل على صاحب المشروع الوصول للمقاول الصح.
          </p>
          <p className="mt-4 leading-8">
            لدينا أكثر من 350 مقاول مصنّف مسجّل في المنصة، نأخذ مشروعك ونطرحه للمنافسة والمناقصة،
            عشان تحصل على السعر المنافس، والجودة المضمونة.
          </p>
          <p className="mt-4 leading-8">
            حتى اليوم، لدينا أكثر من 40 مشروع، منها ما تم تسليمه، ومنها ما هو تحت الإجراء، ومنها ما
            هو قيد المناقصة الآن.
          </p>
        </section>

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[image:var(--gradient-accent)] text-accent-foreground">
                <Eye className="h-5 w-5" />
              </span>
              <h2 className="text-xl font-bold">رؤيتنا</h2>
            </div>
            <p className="mt-3 leading-8">
              نتطلع إلى غدٍ أجمل، حيث يصبح البناء في السعودية أسهل، أوضح، وأسرع.
            </p>
            <p className="mt-3 leading-8">
              رؤيتنا أن تكون العمران المنصة الأولى التي يبدأ منها أي مشروع، ويثق بها كل مالك
              ومقاول، من أول فكرة إلى آخر مفتاح.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[image:var(--gradient-accent)] text-accent-foreground">
                <Target className="h-5 w-5" />
              </span>
              <h2 className="text-xl font-bold">مهمتنا</h2>
            </div>
            <p className="mt-3 leading-8">مهمتنا أن نختصر عليك الطريق.</p>
            <p className="mt-3 leading-8">
              نربط صاحب المشروع بأفضل المقاولين المصنّفين، ونحوّل المنافسة إلى فرصة عادلة للجميع،
              ونبقى معك في كل خطوة: من طرح المشروع، إلى استقبال العروض، إلى المتابعة حتى التسليم.
            </p>
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-bold">قيمنا</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-2">
            {values.map((v, index) => (
              <li
                key={v.title}
                className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                  <v.icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-bold">
                    {index + 1}. {v.title}
                  </h3>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">{v.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-bold">خدماتنا</h2>
          <div className="mt-4 grid gap-4">
            {services.map((s) => (
              <div
                key={s.title}
                className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)]"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[image:var(--gradient-accent)] text-accent-foreground">
                  <s.icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-bold">{s.title}</h3>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">{s.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-bold">أرقامنا</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-border bg-card p-6 text-center shadow-[var(--shadow-card)]"
              >
                <div className="text-3xl font-extrabold text-accent">{stat.value}</div>
                <div className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
                  <Users className="h-4 w-4" />
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-12 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg bg-[image:var(--gradient-accent)] px-6 py-3 text-base font-bold text-accent-foreground shadow-sm transition hover:opacity-90"
          >
            <ArrowRight className="h-5 w-5" />
            العودة للرئيسية
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
