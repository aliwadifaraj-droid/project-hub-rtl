import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getVisits } from "@/lib/visits.functions";
import { Eye, Calendar, CalendarDays, CalendarRange, Loader2 } from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export function AdminVisitCounter() {
  const fetchVisits = useServerFn(getVisits);
  const { data, isLoading } = useQuery({
    queryKey: ["visit-stats"],
    queryFn: () => fetchVisits(),
    refetchInterval: 60000,
  });

  if (isLoading) {
    return (
      <div className="grid place-items-center rounded-xl border border-border bg-card p-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const stats = data ?? { today: 0, week: 0, month: 0, total: 0, daily: [] };
  const chartData = (stats.daily ?? []).map((d) => ({
    date: d.date.slice(5),
    count: d.count,
  }));

  const cards = [
    {
      label: "اليوم",
      value: stats.today,
      icon: Calendar,
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-50 dark:bg-emerald-950/40",
    },
    {
      label: "الأسبوع",
      value: stats.week,
      icon: CalendarDays,
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-50 dark:bg-blue-950/40",
    },
    {
      label: "الشهر",
      value: stats.month,
      icon: CalendarRange,
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-50 dark:bg-amber-950/40",
    },
    {
      label: "الإجمالي",
      value: stats.total,
      icon: Eye,
      color: "text-foreground",
      bg: "bg-secondary",
    },
  ];

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)]">
      <div className="mb-4 flex items-center gap-2">
        <Eye className="h-5 w-5 text-accent" />
        <h2 className="text-lg font-bold">عداد الزيارات</h2>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className={`flex items-center gap-3 rounded-lg ${c.bg} p-3`}
          >
            <c.icon className={`h-5 w-5 ${c.color}`} />
            <div>
              <div className={`text-2xl font-bold tabular-nums ${c.color}`}>
                {c.value.toLocaleString("ar")}
              </div>
              <div className="text-xs text-muted-foreground">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
          آخر 30 يوماً
        </h3>
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="visitGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.4} />
                <stop offset="95%" stopColor="var(--accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.5} />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              interval={4}
            />
            <YAxis
n              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              allowDecimals={false}
            />
            <Tooltip
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: "8px",
                fontSize: "12px",
              }}
              labelStyle={{ color: "var(--muted-foreground)" }}
            />
            <Area
              type="monotone"
              dataKey="count"
              stroke="var(--accent)"
              strokeWidth={2}
              fill="url(#visitGradient)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
