import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { getMe } from "@/lib/auth.functions";
import { getMyRoles } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const me = await getMe();
    if (!me) throw redirect({ to: "/auth" });

    const roles = await getMyRoles();
    if (!roles.includes("admin")) throw redirect({ to: "/auth" });
    return { user: me, roles };
  },
  pendingComponent: AdminVerificationLoading,
  component: () => <Outlet />,
});

function AdminVerificationLoading() {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverscroll = html.style.overscrollBehaviorY;
    const previousBodyOverscroll = body.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "none";
    body.style.overscrollBehaviorY = "none";
    return () => {
      html.style.overscrollBehaviorY = previousHtmlOverscroll;
      body.style.overscrollBehaviorY = previousBodyOverscroll;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6" dir="rtl" aria-busy="true">
      <div className="flex flex-col items-center gap-4 text-center text-foreground">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" aria-hidden="true" />
        <p>جارٍ التحقق من صلاحيات الدخول...</p>
      </div>
    </main>
  );
}
