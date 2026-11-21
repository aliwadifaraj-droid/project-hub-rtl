import { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpLeft,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react';

const projects = [
  { name: 'برج الواجهة الشمالية', type: 'تطوير تجاري', progress: 78, color: 'bg-[#D3A33A]' },
  { name: 'مجمّع وادي النخيل', type: 'سكني فاخر', progress: 54, color: 'bg-[#5D8DA8]' },
  { name: 'مركز الابتكار الحضري', type: 'مكاتب ومساحات عمل', progress: 32, color: 'bg-[#779B74]' },
];

const activities = [
  { title: 'تم اعتماد المخطط التنفيذي', project: 'برج الواجهة الشمالية', time: 'منذ 18 دقيقة', icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50' },
  { title: 'تمت إضافة مهمة جديدة', project: 'مجمّع وادي النخيل', time: 'منذ ساعتين', icon: ClipboardCheck, tone: 'text-[#A87417] bg-[#FBF3DB]' },
  { title: 'انضمام عضو جديد للفريق', project: 'مركز الابتكار الحضري', time: 'منذ 4 ساعات', icon: UsersRound, tone: 'text-[#4B81A9] bg-[#E9F2F7]' },
];

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState('كل المشاريع');

  return (
    <div className="min-h-screen overflow-hidden bg-[#F8F8F5] text-[#1D2328]" dir="rtl">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px] overflow-hidden bg-[#F1F0EA]">
        <div className="absolute -left-24 top-[-220px] h-[500px] w-[500px] rounded-full border-[70px] border-[#E7D6A3]/40" />
        <div className="absolute right-[14%] top-[-330px] h-[640px] w-[640px] rounded-full border border-[#D3A33A]/15" />
      </div>

      <header className="relative z-20 border-b border-black/[0.06] bg-[#F8F8F5]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-12">
          <a className="flex items-center gap-3" href="#الرئيسية" aria-label="مِعمار - الصفحة الرئيسية">
            <img className="h-12 w-12 object-contain" src="/logo.svg" alt="شعار مِعمار" />
            <div>
              <p className="text-lg font-bold leading-none tracking-tight">مِعمار</p>
              <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-[#70766F]">Project Hub</p>
            </div>
          </a>

          <nav className="hidden items-center gap-8 text-sm font-medium text-[#70766F] lg:flex" aria-label="التنقل الرئيسي">
            <a className="nav-link active" href="#الرئيسية">نظرة عامة</a>
            <a className="nav-link" href="#المشاريع">المشاريع</a>
            <a className="nav-link" href="#الفريق">الفريق</a>
            <a className="nav-link" href="#التقارير">التقارير</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-4">
            <button className="icon-button hidden sm:inline-flex" aria-label="البحث"><Search size={19} strokeWidth={1.8} /></button>
            <button className="icon-button relative hidden sm:inline-flex" aria-label="الإشعارات">
              <Bell size={19} strokeWidth={1.8} />
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#C96D4A] ring-2 ring-[#F8F8F5]" />
            </button>
            <div className="hidden h-8 w-px bg-black/10 sm:block" />
            <button className="hidden items-center gap-2 rounded-full bg-[#1D2328] py-2 pl-3 pr-2 text-xs font-semibold text-white transition hover:bg-[#39434A] sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#D3A33A] text-[#1D2328]">م</span>
              مريم الحربي
              <ChevronLeft size={14} className="text-white/60" />
            </button>
            <button className="icon-button lg:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}>
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="border-t border-black/[0.06] bg-[#F8F8F5] px-5 py-4 lg:hidden" aria-label="التنقل للجوال">
            <div className="flex flex-col gap-1 text-sm font-semibold text-[#70766F]">
              {['نظرة عامة', 'المشاريع', 'الفريق', 'التقارير'].map((item) => (
                <a className="rounded-xl px-4 py-3 transition hover:bg-[#F1F0EA] hover:text-[#1D2328]" href={`#${item}`} key={item} onClick={() => setMenuOpen(false)}>{item}</a>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main id="الرئيسية" className="relative z-10 mx-auto max-w-7xl px-5 pb-20 pt-12 sm:px-8 lg:px-12 lg:pt-20">
        <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20">
          <div className="max-w-2xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#D3A33A]/30 bg-[#FFF9E9] px-3 py-2 text-xs font-semibold text-[#8D661B]">
              <Sparkles size={15} />
              مساحة العمل التي تجمع رؤيتك
            </div>
            <h1 className="max-w-xl text-4xl font-bold leading-[1.18] tracking-[-0.04em] text-[#1D2328] sm:text-5xl lg:text-[4.25rem]">
              ابنِ أفكارك،<br />
              <span className="text-[#A87417]">وأدر مشاريعك</span> بثقة.
            </h1>
            <p className="mt-6 max-w-lg text-base leading-8 text-[#70766F] sm:text-lg">
              لوحة واحدة تمنح فريقك رؤية واضحة لكل مشروع، من الفكرة الأولى حتى آخر تفصيل في التنفيذ.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button className="primary-button"><Plus size={18} /> مشروع جديد</button>
              <button className="secondary-button">استكشف المساحة <ArrowLeft size={17} /></button>
            </div>
            <div className="mt-10 flex items-center gap-4 border-t border-black/[0.08] pt-6">
              <div className="flex -space-x-2 space-x-reverse">
                {['م', 'س', 'ع', '+'].map((letter, index) => <span className={`avatar ${index === 3 ? 'bg-[#F1F0EA] text-[#70766F]' : ''}`} key={letter}>{letter}</span>)}
              </div>
              <p className="text-sm text-[#70766F]"><strong className="text-[#1D2328]">+24 عضوًا</strong> يعملون بانسجام اليوم</p>
            </div>
          </div>

          <div className="relative flex min-h-[360px] items-center justify-center lg:min-h-[480px]">
            <div className="absolute h-72 w-72 rounded-full bg-[#E7D6A3]/30 blur-3xl sm:h-96 sm:w-96" />
            <div className="relative w-[min(78vw,390px)] rotate-[-2deg] rounded-[2rem] border border-white/80 bg-white/65 p-5 shadow-[0_30px_80px_rgba(46,48,39,0.14)] backdrop-blur-sm transition duration-500 hover:rotate-0 hover:scale-[1.02]">
              <div className="flex items-center justify-between border-b border-black/[0.07] pb-4">
                <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#C96D4A]" /><span className="h-2 w-2 rounded-full bg-[#D3A33A]" /><span className="h-2 w-2 rounded-full bg-[#779B74]" /></div>
                <span className="text-[10px] font-semibold text-[#8E948D]">نظرة عامة / 2026</span>
              </div>
              <div className="mt-5 flex items-start justify-between">
                <div><p className="text-xs text-[#8E948D]">قيمة المشاريع</p><p className="mt-1 text-2xl font-bold tracking-tight">١٢.٨ <span className="text-sm font-medium text-[#8E948D]">مليون</span></p></div>
                <div className="rounded-xl bg-[#EAF3EB] p-2 text-[#4D805A]"><BarChart3 size={19} /></div>
              </div>
              <div className="mt-6 flex h-28 items-end gap-2 border-b border-black/[0.06] px-2">
                {[34, 52, 43, 68, 58, 82, 74, 94, 85, 100].map((height, index) => <div className={`chart-bar ${index === 9 ? 'bg-[#1D2328]' : ''}`} style={{ height: `${height}%` }} key={height} />)}
              </div>
              <div className="mt-5 flex items-center justify-between text-[10px] text-[#8E948D]"><span>يناير</span><span>يونيو</span><span>ديسمبر</span></div>
              <div className="mt-5 rounded-2xl bg-[#F7F7F3] p-3"><div className="flex items-center justify-between"><span className="text-xs font-semibold">التقدم الإجمالي</span><span className="text-xs font-bold text-[#A87417]">٦٤٪</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E3E4DE]"><div className="h-full w-[64%] rounded-full bg-[#D3A33A]" /></div></div>
            </div>
            <div className="absolute bottom-4 left-0 hidden items-center gap-3 rounded-2xl border border-white bg-white/90 px-4 py-3 shadow-xl backdrop-blur sm:flex lg:left-[-18px]">
              <div className="rounded-xl bg-[#EAF3EB] p-2 text-[#4D805A]"><ShieldCheck size={18} /></div><div><p className="text-[10px] text-[#8E948D]">حالة الفريق</p><p className="mt-0.5 text-xs font-bold">كل شيء تحت السيطرة</p></div>
            </div>
          </div>
        </section>

        <section className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="ملخص العمل">
          {[{ label: 'مشاريع نشطة', value: '١٢', detail: '+٢ هذا الشهر', icon: Building2, color: 'bg-[#FFF9E9] text-[#A87417]' }, { label: 'المهام المكتملة', value: '٨٤٪', detail: '+١٢٪ من الشهر الماضي', icon: ClipboardCheck, color: 'bg-[#EAF3EB] text-[#4D805A]' }, { label: 'أعضاء الفريق', value: '٣٨', detail: 'من ٤ أقسام', icon: UsersRound, color: 'bg-[#E9F2F7] text-[#4B81A9]' }, { label: 'ساعات العمل', value: '١,٢٤٠', detail: 'هذا الشهر', icon: CalendarDays, color: 'bg-[#F7ECE7] text-[#B36142]' }].map(({ label, value, detail, icon: Icon, color }) => <div className="stat-card" key={label}><div className={`mb-5 flex h-10 w-10 items-center justify-center rounded-xl ${color}`}><Icon size={19} /></div><p className="text-sm text-[#70766F]">{label}</p><div className="mt-1 flex items-end justify-between gap-2"><p className="text-2xl font-bold tracking-tight">{value}</p><span className="text-[10px] font-medium text-[#8E948D]">{detail}</span></div></div>)}
        </section>

        <section id="المشاريع" className="mt-20 grid gap-8 lg:grid-cols-[1.45fr_0.85fr]">
          <div className="rounded-[2rem] border border-black/[0.07] bg-white p-5 shadow-[0_12px_35px_rgba(46,48,39,0.04)] sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="section-kicker">مساحة العمل</p><h2 className="section-title">مشاريعك الحالية</h2></div><button className="text-button">عرض الكل <ArrowLeft size={15} /></button></div>
            <div className="mt-6 flex gap-2 overflow-auto border-b border-black/[0.07] pb-4 text-sm font-semibold whitespace-nowrap"><button className={`filter-button ${activeFilter === 'كل المشاريع' ? 'selected' : ''}`} onClick={() => setActiveFilter('كل المشاريع')}>كل المشاريع</button><button className={`filter-button ${activeFilter === 'قيد التنفيذ' ? 'selected' : ''}`} onClick={() => setActiveFilter('قيد التنفيذ')}>قيد التنفيذ</button><button className={`filter-button ${activeFilter === 'مكتملة' ? 'selected' : ''}`} onClick={() => setActiveFilter('مكتملة')}>مكتملة</button></div>
            <div className="mt-2 divide-y divide-black/[0.06]">{projects.map((project) => <div className="flex items-center gap-4 py-5" key={project.name}><div className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white sm:flex ${project.color}`}><Building2 size={21} /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="truncate text-sm font-bold">{project.name}</h3><p className="mt-1 text-xs text-[#8E948D]">{project.type}</p></div><span className="text-sm font-bold">{project.progress}%</span></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#ECEDE8]"><div className={`h-full rounded-full ${project.color}`} style={{ width: `${project.progress}%` }} /></div></div><button className="icon-button hidden sm:inline-flex" aria-label={`فتح ${project.name}`}><ArrowUpLeft size={17} /></button></div>)}</div>
          </div>

          <div id="التقارير" className="rounded-[2rem] bg-[#1D2328] p-6 text-white shadow-[0_18px_45px_rgba(29,35,40,0.16)] sm:p-7"><div className="flex items-start justify-between"><div><p className="section-kicker text-[#D3A33A]">آخر التحديثات</p><h2 className="section-title text-white">نشاط الفريق</h2></div><div className="rounded-xl bg-white/10 p-2 text-[#E0AF3D]"><Bell size={18} /></div></div><div className="mt-5 divide-y divide-white/10">{activities.map(({ title, project, time, icon: Icon, tone }) => <div className="flex gap-3 py-4 first:pt-0 last:pb-0" key={title}><div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon size={15} /></div><div><p className="text-xs font-semibold leading-5 text-white">{title}</p><p className="mt-0.5 text-[11px] text-white/50">{project} · {time}</p></div></div>)}</div><button className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-3 text-xs font-semibold text-white/70 transition hover:border-white/30 hover:bg-white/5 hover:text-white">كل النشاطات <ArrowLeft size={14} /></button></div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-black/[0.07] bg-white/50">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-5 px-5 py-8 sm:flex-row sm:px-8 lg:px-12"><a className="flex items-center gap-2.5" href="#الرئيسية"><img className="h-10 w-10 object-contain" src="/logo.svg" alt="شعار مِعمار" /><span className="text-sm font-bold">مِعمار</span></a><p className="text-xs text-[#8E948D]">نبني الوضوح لكل خطوة قادمة.</p><div className="flex gap-5 text-xs font-semibold text-[#70766F]"><a className="transition hover:text-[#A87417]" href="#المساعدة">المساعدة</a><a className="transition hover:text-[#A87417]" href="#الخصوصية">الخصوصية</a></div></div>
      </footer>
    </div>
  );
}

export default App;
