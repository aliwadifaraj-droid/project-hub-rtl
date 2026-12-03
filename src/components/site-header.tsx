import { Link, useRouterState } from "@tanstack/react-router";
import { ClipboardList, Megaphone, Bell, MessagesSquare, Briefcase, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listMyNotifications,
  countMyUnreadNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "@/lib/notifications.functions";
import { countUnreadTeamMessages } from "@/lib/chat.functions";
import { getMe } from "@/lib/auth.functions";
import { getMyRoles } from "@/lib/admin.functions";
import { hasAdminRole } from "@/lib/role-label";

const CHAT_SEEN_KEY = "team_chat_last_seen";

export function SiteHeader({ onMobileMenuChange }: { onMobileMenuChange?: (open: boolean) => void } = {}) {
  const [signedIn, setSignedIn] = useState(false);
  const [open, setOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const qc = useQueryClient();
  const countUnread = useServerFn(countMyUnreadNotifications);
  const listNotifs = useServerFn(listMyNotifications);
  const markRead = useServerFn(markNotificationRead);
  const markAllRead = useServerFn(markAllNotificationsRead);
  const fetchMe = useServerFn(getMe);
  const countChatFn = useServerFn(countUnreadTeamMessages);
  const fetchRoles = useServerFn(getMyRoles);

  useEffect(() => {
    setIsStandalone(
      window.matchMedia("(display-mode: standalone)").matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchMe()
      .then((me) => {
        if (mounted) setSignedIn(!!me);
      })
      .catch(() => {
        if (mounted) setSignedIn(false);
      });
    return () => {
      mounted = false;
    };
  }, [fetchMe, path]);

  useEffect(() => {
    setMobileMenuOpen(false);
    onMobileMenuChange?.(false);
  }, [path, onMobileMenuChange]);

  const { data: roles } = useQuery({
    queryKey: ["my-roles"],
    queryFn: () => fetchRoles(),
    enabled: signedIn,
    retry: false,
  });
  const isAdmin = hasAdminRole(roles);
  const hideClientLinks = signedIn && !isAdmin;
  const onClientPortal = path.startsWith("/client-portal");

  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["notif-unread-count"],
    queryFn: () => countUnread(),
    enabled: signedIn,
    refetchInterval: 30000,
  });
  const { data: notifs } = useQuery({
    queryKey: ["my-notifications"],
    queryFn: () => listNotifs(),
    enabled: signedIn && open,
  });

  const { data: chatUnread = 0, refetch: refetchChat } = useQuery({
    queryKey: ["chat-unread-count"],
    queryFn: async () => {
      const since = typeof window !== "undefined" ? localStorage.getItem(CHAT_SEEN_KEY) : null;
      const res = await countChatFn({ data: { since } });
      return res.count;
    },
    enabled: signedIn && isAdmin,
  });

  void refetchChat;

  async function toggle(next: boolean) {
    setOpen(next);
    if (next && unreadCount > 0) {
      await markAllRead();
      qc.invalidateQueries({ queryKey: ["notif-unread-count"] });
    }
  }

  function handleChatClick() {
    if (typeof window !== "undefined") {
      localStorage.setItem(CHAT_SEEN_KEY, new Date().toISOString());
    }
    qc.setQueryData(["chat-unread-count"], 0);
  }

  function closeMobileMenu() {
    setMobileMenuOpen(false);
    onMobileMenuChange?.(false);
  }

  function toggleMobileMenu() {
    setMobileMenuOpen((isOpen) => {
      const next = !isOpen;
      onMobileMenuChange?.(next);
      return next;
    });
  }

  if (path.startsWith("/haraj")) return null;

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2 font-bold text-lg">
          <img
            src="/IMG-20261121-WA1869.jpg"
            alt="شعار منصة العمران"
            className="h-14 w-14 rounded-lg object-contain"
          />
          <span>العمران</span>
        </Link>

        <nav className={"hidden min-w-0 flex-1 items-center justify-between gap-4 " + (mobileMenuOpen ? "lg:flex" : "")}>
          <div className="flex items-center gap-1 sm:gap-2">
            {!hideClientLinks && !onClientPortal && !isStandalone && (
              <>
                <Link
                  to="/projects"
                  className="rounded-md px-2 py-2 text-sm font-medium text-muted-foreground transition hover:text-foreground data-[status=active]:text-foreground"
                >
                  المشاريع
                </Link>
                <Link
                  to="/ads"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-2 text-sm font-medium text-muted-foreground transition hover:text-foreground data-[status=active]:text-foreground"
                >
                  <Megaphone className="h-4 w-4" /> الإعلانات
                </Link>
                <Link
                  to="/about"
                  className="inline-flex items-center gap-1 rounded-md bg-[image:var(--gradient-accent)] px-2 py-2 text-sm font-bold text-accent-foreground shadow-sm transition hover:opacity-90 data-[status=active]:opacity-100"
                >
                  من نحن
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {!hideClientLinks && !onClientPortal && !isStandalone && (
              <Link
                to="/my-requests"
                className="inline-flex items-center gap-1 rounded-md px-2 py-2 text-sm font-medium text-muted-foreground transition hover:text-foreground data-[status=active]:text-foreground"
              >
                <ClipboardList className="h-4 w-4" /> طلباتي
              </Link>
            )}
            <Link
              to="/client-portal"
              className="inline-flex items-center gap-1 rounded-md px-2 py-2 text-sm font-medium text-muted-foreground transition hover:text-foreground data-[status=active]:text-foreground"
            >
              <Briefcase className="h-4 w-4" /> بوابة العملاء
            </Link>
            {!onClientPortal && (
              <Link
                to="/contact"
                className="rounded-md bg-foreground px-3 py-2 text-sm font-semibold text-background transition hover:bg-foreground/90"
              >
                تواصل بنا
              </Link>
            )}

            {signedIn && isAdmin && (
              <Link
                to="/admin/chat"
                onClick={handleChatClick}
                aria-label="شات الفريق"
                className={"relative inline-flex h-9 w-9 items-center justify-center rounded-md border transition " + (
                  chatUnread > 0
                    ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                    : "border-border bg-background hover:bg-secondary"
                )}
              >
                <MessagesSquare className="h-4 w-4" />
                {chatUnread > 0 && (
                  <span className="absolute -top-1.5 -end-1.5 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-background bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {chatUnread > 99 ? "99+" : chatUnread}
                  </span>
                )}
              </Link>
            )}

            {signedIn && (
              <div className="relative">
                <button
                  onClick={() => toggle(!open)}
                  aria-label="إشعاراتي"
                  className={"relative inline-flex h-9 w-9 items-center justify-center rounded-md border transition " + (
                    unreadCount > 0
                      ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                      : "border-border bg-background hover:bg-secondary"
                  )}
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -end-1.5 grid min-h-5 min-w-5 place-items-center rounded-full border-2 border-background bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
                {open && (
                  <div className="absolute end-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-lg border border-border bg-card shadow-lg">
                    <div className="border-b border-border px-3 py-2 text-sm font-semibold">إشعاراتي</div>
                    <div className="max-h-96 overflow-auto">
                      {(notifs ?? []).length === 0 ? (
                        <div className="p-4 text-center text-xs text-muted-foreground">لا توجد إشعارات</div>
                      ) : (
                        (notifs ?? []).map((n) => {
                          const content = (
                            <div className={"border-b border-border px-3 py-2 text-xs hover:bg-secondary " + (n.read ? "" : "bg-primary/5")}>
                              <div className="font-semibold">{n.title}</div>
                              {n.body ? <div className="mt-0.5 text-muted-foreground">{n.body}</div> : null}
                              {n.link ? (
                                <div className="mt-1 text-[11px] text-primary underline">عرض المنشور</div>
                              ) : null}
                              <div className="mt-1 text-[10px] text-muted-foreground">
                                {new Date(n.created_at).toLocaleString("ar")}
                              </div>
                            </div>
                          );
                          return n.link ? (
                            <a
                              key={n.id}
                              href={n.link}
                              onClick={async () => {
                                await markRead({ data: { id: n.id } });
                                qc.invalidateQueries({ queryKey: ["my-notifications"] });
                                setOpen(false);
                              }}
                              className="block"
                            >
                              {content}
                            </a>
                          ) : (
                            <div key={n.id}>{content}</div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/client-login"
            onClick={closeMobileMenu}
            className="rounded-md bg-foreground px-3 py-2 text-sm font-semibold text-background transition hover:bg-foreground/90"
          >
            دخول
          </Link>
          <button
            type="button"
            onClick={toggleMobileMenu}
            aria-label={mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground transition hover:bg-secondary"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <div
        aria-hidden={!mobileMenuOpen}
        className={"absolute inset-x-0 top-full h-[calc(100dvh-4rem)] z-50 lg:hidden " + (mobileMenuOpen ? "pointer-events-auto" : "pointer-events-none hidden")}
      >
          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={closeMobileMenu}
            className={"absolute inset-0 bg-foreground/20 transition-opacity " + (mobileMenuOpen ? "opacity-100" : "opacity-0")}
          />
          <aside className={"absolute inset-y-0 end-0 w-[min(20rem,calc(100vw-2rem))] overflow-y-auto border-s border-border bg-background p-4 shadow-xl transition-transform duration-200 " + (mobileMenuOpen ? "translate-x-0" : "translate-x-full")}>
            <nav className="flex flex-col gap-1">
              <>
                <Link
                    to="/projects"
                    onClick={closeMobileMenu}
                    className="rounded-md px-3 py-3 text-sm font-medium text-foreground transition hover:bg-secondary"
                  >
                    المشاريع
                  </Link>
                  <Link
                    to="/ads"
                    onClick={closeMobileMenu}
                    className="inline-flex items-center gap-2 rounded-md px-3 py-3 text-sm font-medium text-foreground transition hover:bg-secondary"
                  >
                    <Megaphone className="h-4 w-4" /> الإعلانات
                  </Link>
                  <Link
                    to="/about"
                    onClick={closeMobileMenu}
                    className="inline-flex items-center gap-2 rounded-md px-3 py-3 text-sm font-bold text-foreground transition hover:bg-secondary"
                  >
                    من نحن
                  </Link>
                  <Link
                    to="/my-requests"
                    onClick={closeMobileMenu}
                    className="inline-flex items-center gap-2 rounded-md px-3 py-3 text-sm font-medium text-foreground transition hover:bg-secondary"
                  >
                    <ClipboardList className="h-4 w-4" /> طلباتي
                  </Link>
              </>
              <Link
                to="/client-portal"
                onClick={closeMobileMenu}
                className="inline-flex items-center gap-2 rounded-md px-3 py-3 text-sm font-medium text-foreground transition hover:bg-secondary"
              >
                <Briefcase className="h-4 w-4" /> بوابة العملاء
              </Link>

                <Link
                  to="/contact"
                  onClick={closeMobileMenu}
                  className="rounded-md px-3 py-3 text-sm font-medium text-foreground transition hover:bg-secondary"
                >
                  تواصل بنا
                </Link>

            </nav>
          </aside>
        </div>
    </header>
  );
}
