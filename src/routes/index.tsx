import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { listProjects } from "@/lib/admin.functions";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { buildR2Url, resolveImage } from "@/data/projects";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Clock, Hammer, House, Layers3, MapPin } from "lucide-react";

const projectsQuery = queryOptions({
  queryKey: ["projects"],
  queryFn: () => listProjects(),
});

const slides = [
  { eyebrow: "لوحة صاحب المشروع", title: "اعرض مشروعك مجاناً", description: "تابع العروض واختر المقاول المناسب.", action: "دخول المالك", href: "https://alamran.online/owner-login", color: "from-emerald-800 via-emerald-600 to-emerald-950", icon: House },
  { eyebrow: "لوحة العملاء", title: "قدّم عرض سعرك على مشاريع حقيقية..", description: "وصل إلى مشاريع حصرية في مدينتك", action: "دخول العملاء", href: "https://alamran.online/client-login", color: "from-blue-900 via-blue-700 to-blue-950", icon: BriefcaseBusiness },
  { eyebrow: "لوحة المعلم", title: "اعرض مهنتك واحصل على فرص", description: "نجار، حداد، بناء، مهندس، كهربائي وأكثر.", action: "دخول المعلم", href: "https://alamran.online/haraj", color: "from-orange-800 via-orange-500 to-orange-950", icon: Hammer },
  { eyebrow: "منصة العمران", title: "المالك والعميل والمعلم معاً", description: "كل أطراف البناء في مكان واحد.", action: "اكتشف المنصة", href: "https://alamran.online", color: "from-slate-900 via-cyan-900 to-slate-950", icon: Layers3 },
] as const;

const roles = [
  { title: "صاحب المشروع", href: "https://alamran.online/owner-login", color: "bg-emerald-600", icon: House },
  { title: "العملاء", href: "https://alamran.online/client-login", color: "bg-blue-600", icon: BriefcaseBusiness },
  { title: "المعلم", href: "https://alamran.online/haraj", color: "bg-orange-500", icon: Hammer },
] as const;

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "العمران — منصة مشاريع المقاولات" },
      { name: "description", content: "تصفح أحدث مشاريع المقاولات وقدّم عرض السعر الخاص بك مباشرة." },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(projectsQuery),
  component: HomePage,
});

function HeroSlider({ compact }: { compact: boolean }) {
  const [active, setActive] = useState(0);
  const slide = slides[active];
  const SlideIcon = slide.icon;

  useEffect(() => {
    const timer = window.setInterval(() => setActive((current) => (current + 1) % slides.length), 10000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      className={compact
        ? "relative h-[60px] w-full overflow-hidden rounded-2xl bg-primary px-4 text-primary-foreground transition-[height] duration-300 ease-in-out"
        : `relative h-[180px] w-full overflow-hidden rounded-2xl bg-gradient-to-br ${slide.color} px-4 py-4 text-white shadow-lg shadow-slate-900/10 transition-[height] duration-300 ease-in-out sm:h-[220px] sm:px-8 sm:py-6`}
      aria-label={compact ? "الإعلان المختصر" : "الإعلانات الرئيسية"}
    >
      {compact ? (
        <a href={slide.href} target="_blank" rel="noreferrer" className="flex h-full items-center justify-center text-sm font-bold transition-opacity hover:opacity-80">
          {slide.title}
        </a>
      ) : (
        <>
      <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.3)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.3)_1px,transparent_1px)] [background-size:42px_42px]" />
      <div className="relative z-10 flex h-full items-center justify-between gap-3 sm:gap-8">
        <div key={active} className="flex min-w-0 flex-1 flex-col items-start justify-start pb-7 animate-in fade-in duration-700 sm:pb-8">
          <div className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/80 sm:text-xs"><SlideIcon size={14} /> {slide.eyebrow}</div>
          <h1 className="text-xl font-bold leading-tight tracking-tight sm:text-3xl">{slide.title}</h1>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-white/85 sm:text-sm">{slide.description}</p>
          <a href={slide.href} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/15 px-3 py-1.5 text-xs font-bold shadow-lg transition hover:-translate-y-0.5 hover:bg-white/25">
            {slide.action}<ArrowLeft size={14} />
          </a>
        </div>
        <div className="hidden shrink-0 items-center justify-center sm:flex" aria-hidden="true"><div className="grid size-24 place-items-center rounded-2xl border border-white/25 bg-white/10"><House className="size-12 text-white/65" strokeWidth={1.2} /></div></div>
      </div>

      {active === 3 && <div className="absolute bottom-8 left-4 right-4 z-10 grid grid-cols-3 gap-1.5 sm:bottom-9 sm:left-8 sm:right-8 sm:gap-2">{roles.map((role) => { const Icon = role.icon; return <a key={role.title} href={role.href} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 rounded-lg border border-white/20 bg-white/10 px-1.5 py-1 text-center text-[10px] font-semibold transition hover:bg-white/20 sm:justify-start sm:px-2 sm:text-xs"><span className={`grid size-5 shrink-0 place-items-center rounded-md ${role.color}`}><Icon size={12} /></span>{role.title}</a>; })}</div>}

      <button type="button" onClick={() => setActive((active + 1) % slides.length)} aria-label="الشريحة التالية" className="absolute right-2 top-3 z-20 grid size-7 place-items-center rounded-full border border-white/25 bg-black/10 transition hover:bg-black/25 sm:right-4 sm:top-1/2 sm:-translate-y-1/2"><ArrowRight size={15} /></button>
      <button type="button" onClick={() => setActive((active - 1 + slides.length) % slides.length)} aria-label="الشريحة السابقة" className="absolute left-2 top-3 z-20 grid size-8 place-items-center rounded-full border border-white/25 bg-black/10 transition hover:bg-black/25 sm:left-4 sm:top-1/2 sm:-translate-y-1/2"><ArrowLeft size={17} /></button>
      <div className="absolute bottom-1.5 left-0 right-0 z-20 flex items-center justify-center gap-3"><div className="flex gap-1.5" role="tablist" aria-label="شرائح الإعلانات">{slides.map((item, index) => <button key={item.title} type="button" role="tab" aria-selected={index === active} aria-label={`الإعلان ${index + 1}`} onClick={() => setActive(index)} className={`h-1.5 rounded-full transition-all ${index === active ? "w-7 bg-white" : "w-1.5 bg-white/40"}`} />)}</div><span className="font-sans text-[10px] text-white/60">0{active + 1} / 04</span></div>
        </>
      )}
    </section>
  );
}

function RecentProjectsAd() {
  const { data: projects } = useSuspenseQuery(projectsQuery);
  const availableProjects = projects
    .filter((project) => project.status !== "delivered" && project.status !== "cancelled")
    .slice(0, 3);
  const [active, setActive] = useState(0);

  useEffect(() => {
    setActive((current) => Math.min(current, Math.max(availableProjects.length - 1, 0)));
  }, [availableProjects.length]);

  useEffect(() => {
    if (availableProjects.length < 2) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % availableProjects.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [availableProjects.length]);

  if (availableProjects.length === 0) return null;

  const project = availableProjects[active];
  const image = project.cover_url || buildR2Url(project.cover_image) || resolveImage(project.cover_image ?? "");

  return (
    <section className="container mx-auto px-3 pb-10 sm:px-4" aria-label="أحدث المشاريع">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)]">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-primary/10" />
        <div key={project.id} className="relative grid min-h-[250px] animate-in fade-in slide-in-from-left-2 duration-500 md:grid-cols-[1.1fr_0.9fr]">
          <div className="order-2 flex flex-col justify-center p-6 sm:p-8 md:order-1">
            <span className="w-fit rounded-full bg-accent/10 px-3 py-1 text-xs font-bold text-accent">مشروع جديد</span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">{project.name}</h2>
            <p className="mt-3 line-clamp-2 max-w-2xl text-sm leading-7 text-muted-foreground">
              {project.description || "استكشف تفاصيل المشروع وابدأ تقديم عرضك مباشرة."}
            </p>
            <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {project.location ? <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-accent" /> {project.location}</span> : null}
              {project.duration ? <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-accent" /> {project.duration}</span> : null}
            </div>
            <Link
              to="/project/$id"
              params={{ id: project.id }}
              className="mt-6 inline-flex w-fit items-center gap-2 rounded-lg bg-foreground px-4 py-2.5 text-sm font-bold text-background transition hover:-translate-y-0.5 hover:bg-foreground/90"
            >
              عرض التفاصيل <ArrowLeft className="h-4 w-4" />
            </Link>
          </div>
          <div className="order-1 min-h-[180px] overflow-hidden bg-secondary md:order-2 md:min-h-full">
            <img src={image} alt={project.name} className="h-full w-full object-cover transition-transform duration-700 hover:scale-105" />
          </div>
        </div>
        {availableProjects.length > 1 ? (
          <div className="absolute bottom-3 left-0 right-0 z-10 flex justify-center gap-1.5" role="tablist" aria-label="أحدث المشاريع">
            {availableProjects.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={index === active}
                aria-label={`المشروع ${index + 1}`}
                onClick={() => setActive(index)}
                className={`h-1.5 rounded-full transition-all ${index === active ? "w-8 bg-accent" : "w-1.5 bg-border"}`}
              />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function HomePage() {
  const [compactBanner, setCompactBanner] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setCompactBanner(window.scrollY > 100);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-background" dir="rtl">
      <SiteHeader onMobileMenuChange={setMobileMenuOpen} />
      <main className="flex-1 pt-[180px] sm:pt-[220px]">
        <section
          aria-hidden={mobileMenuOpen}
          className={"fixed inset-x-0 top-16 z-50 border-b border-border/60 bg-background transition-[height] duration-300 ease-in-out " + (mobileMenuOpen ? "hidden lg:block" : "")}
        >
          <div className="container mx-auto px-3 sm:px-4"><HeroSlider compact={compactBanner} /></div>
        </section>
        <RecentProjectsAd />
      </main>
      <SiteFooter />
    </div>
  );
}
