import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminListProjectOwners, adminSetProjectOwnerApproval } from "@/lib/project-owner-admin.functions";
import { Loader2, CheckCircle2, XCircle, UserPlus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/owner-requests")({
  component: OwnerRequestsPage,
});

type Owner = {
  id: string;
  email: string;
  company_name: string;
  phone: string;
  city: string;
  bio: string;
  created_at: string;
  banned: number;
  approval_status: string;
};

function OwnerRequestsPage() {
  const list = useServerFn(adminListProjectOwners);
  const setApproval = useServerFn(adminSetProjectOwnerApproval);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin-owner-requests"], queryFn: () => list() });
  const [busyId, setBusyId] = useState<string | null>(null);

  const requests = (data ?? []).filter((o: Owner) => o.approval_status === "pending");

  async function handleDecision(owner: Owner, decision: "approved" | "rejected") {
    setBusyId(owner.id);
    try {
      await setApproval({ data: { owner_id: owner.id, approval_status: decision } });
      toast.success(decision === "approved" ? "تم قبول الطلب وتمكين صاحب المشروع من الدخول" : "تم رفض الطلب");
      qc.invalidateQueries({ queryKey: ["admin-owner-requests"] });
      qc.invalidateQueries({ queryKey: ["pending-owner-requests-count"] });
    } catch (e: any) {
      toast.error(e?.message ?? "حدث خطأ");
    } finally {
      setBusyId(null);
    }
  }

  if (isLoading)
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );

  return (
    <div dir="rtl">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-lg bg-[image:var(--gradient-accent)] text-accent-foreground">
          <UserPlus className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl md:text-2xl font-bold">طلبات أصحاب المشاريع ({requests.length})</h1>
          <p className="text-sm text-muted-foreground">حسابات جديدة بانتظار موافقة الإدارة</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 text-slate-100 shadow-lg">
        {/* Desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-slate-800 text-slate-200">
              <tr>
                <th className="p-3 font-semibold">الاسم</th>
                <th className="p-3 font-semibold">البريد</th>
                <th className="p-3 font-semibold">الهاتف</th>
                <th className="p-3 font-semibold">المدينة</th>
                <th className="p-3 font-semibold">تاريخ الطلب</th>
                <th className="p-3 font-semibold">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((o: Owner) => (
                <tr key={o.id} className="border-t border-slate-800 hover:bg-slate-800/50">
                  <td className="p-3 font-medium">{o.company_name || "لا يوجد اسم"}</td>
                  <td className="p-3">{o.email}</td>
                  <td className="p-3 text-slate-400">{o.phone || "—"}</td>
                  <td className="p-3 text-slate-400">{o.city || "—"}</td>
                  <td className="p-3 text-slate-400 text-xs">{new Date(o.created_at).toLocaleDateString("ar")}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleDecision(o, "approved")}
                        disabled={busyId === o.id}
                        className="inline-flex items-center gap-1 rounded-md bg-green-500/20 px-2.5 py-1 text-xs font-medium text-green-400 transition hover:bg-green-500/30 disabled:opacity-50"
                      >
                        {busyId === o.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        قبول
                      </button>
                      <button
                        onClick={() => handleDecision(o, "rejected")}
                        disabled={busyId === o.id}
                        className="inline-flex items-center gap-1 rounded-md bg-red-500/20 px-2.5 py-1 text-xs font-medium text-red-400 transition hover:bg-red-500/30 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        رفض
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    لا توجد طلبات معلقة
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile */}
        <div className="md:hidden divide-y divide-slate-800">
          {requests.map((o: Owner) => (
            <div key={o.id} className="space-y-2 p-4">
              <div className="flex items-center justify-between">
                <div className="font-bold">{o.company_name || "لا يوجد اسم"}</div>
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs text-amber-400">قيد المراجعة</span>
              </div>
              <div className="text-sm text-slate-300">{o.email}</div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{o.phone || "—"}</span>
                <span>•</span>
                <span>{o.city || "—"}</span>
                <span>•</span>
                <span>{new Date(o.created_at).toLocaleDateString("ar")}</span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => handleDecision(o, "approved")}
                  disabled={busyId === o.id}
                  className="inline-flex items-center gap-1 rounded-md bg-green-500/20 px-2.5 py-1 text-xs font-medium text-green-400 transition hover:bg-green-500/30 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  قبول
                </button>
                <button
                  onClick={() => handleDecision(o, "rejected")}
                  disabled={busyId === o.id}
                  className="inline-flex items-center gap-1 rounded-md bg-red-500/20 px-2.5 py-1 text-xs font-medium text-red-400 transition hover:bg-red-500/30 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  رفض
                </button>
              </div>
            </div>
          ))}
          {requests.length === 0 && (
            <div className="p-8 text-center text-slate-400">لا توجد طلبات معلقة</div>
          )}
        </div>
      </div>
    </div>
  );
}
