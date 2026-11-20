import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMe } from "@/lib/auth.functions";

const SESSION_RETRY_DELAYS_MS = [100, 250, 500] as const;

async function getConfirmedSession() {
  let me = await getMe();
  for (const delay of SESSION_RETRY_DELAYS_MS) {
    if (me) break;
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
    me = await getMe();
  }
  return me;
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // getMe تعيد null للعملاء، فتتم إعادة توجيههم لصفحة دخول الادمن
    const me = await getConfirmedSession();
    if (!me) throw redirect({ to: "/auth" });
    return { user: me };
  },
  component: () => <Outlet />,
});
