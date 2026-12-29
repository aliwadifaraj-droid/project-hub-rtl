import { QueryClient, QueryClientProvider, useSuspenseQuery } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  redirect,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import clientDashboardFixesCss from "../client-dashboard-fixes.css?url&v=20261229-2";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { MaintenanceGate } from "../components/maintenance-gate";
import { SupportChatWidget } from "../components/support-chat-widget";
import { getHideSupportChat } from "@/lib/site-settings.functions";
import { getMaintenance } from "@/lib/maintenance.functions";
import { getMe } from "@/lib/auth.functions";
import { getClientSession } from "@/lib/client.functions";
import { getProjectOwnerSession } from "@/lib/project-owner.functions";
import { hasAdminRole } from "@/lib/role-label";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

const hideSupportChatQuery = { queryKey: ["hide-support-chat-public"] as const, queryFn: () => getHideSupportChat() };

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "العمران — منصة مشاريع المقاولات" },
      { name: "description", content: "تصفح أحدث مشاريع المقاولات وقدّم عرض السعر الخاص بك مباشرة." },
      { property: "og:title", content: "العمران — منصة مشاريع المقاولات" },
      { property: "og:description", content: "تصفح أحدث مشاريع المقاولات وقدّم عرض السعر الخاص بك مباشرة." },
      { property: "og:type", content: "website" },
      { name: "twitter:title", content: "العمران — منصة مشاريع المقاولات" },
      { name: "twitter:description", content: "تصفح أحدث مشاريع المقاولات وقدّم عرض السعر الخاص بك مباشرة." },
      { property: "og:image", content: "/seal.svg" },
      { name: "twitter:image", content: "/seal.svg" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: clientDashboardFixesCss },
      { rel: "icon", type: "image/svg+xml", href: "/seal.svg" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "apple-touch-icon", href: "/seal.svg" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "العمران" },
      { name: "mobile-web-app-capable", content: "yes" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    const p = location.pathname;
    if (p.startsWith("/lovable/") || p === "/email/unsubscribe") return;
    if (p === "/index") {
      throw redirect({ to: "/" });
    }

    const ALLOW_PREFIXES = ["/maintenance", "/auth", "/login", "/client-login", "/reset-password", "/api/", "/admin"];
    const allowed = ALLOW_PREFIXES.some((pre) => p === pre || p.startsWith(pre));
    if (allowed) return;

    const [m, me, clientSession, ownerSession] = await Promise.all([
      getMaintenance(),
      getMe().catch(() => null),
      getClientSession().catch(() => null),
      getProjectOwnerSession().catch(() => null),
    ]);

    const signedInEmail = me?.email ?? clientSession?.email ?? ownerSession?.email;
    const isExempt = !!(signedInEmail && m.exemptEmails.includes(signedInEmail.toLowerCase()));
    if (m.enabled && !(me && hasAdminRole(me.roles)) && !isExempt) {
      throw redirect({ to: "/maintenance", replace: true });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(hideSupportChatQuery),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <MaintenanceGate />
      <Outlet />
      <PublicSupportWidget />
    </QueryClientProvider>
  );
}

function PublicSupportWidget() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data: hideChat } = useSuspenseQuery(hideSupportChatQuery);
  if (
    path.startsWith("/admin") ||
    path.startsWith("/auth") ||
    path.startsWith("/reset-password") ||
    path.startsWith("/lovable/") ||
    path.startsWith("/email/")
  ) return null;
  if (hideChat?.enabled) return null;
  return <SupportChatWidget />;
}
