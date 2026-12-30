import { useEffect } from "react";

export function SiteFooter() {
  useEffect(() => {
    if (window.location.pathname !== "/client-portal") return;

    const enhanceAccountStatusBadge = () => {
      const badge = Array.from(document.querySelectorAll<HTMLElement>("span, a")).find((element) => {
        const text = element.textContent?.trim() ?? "";
        return text === "حالة الحساب: نشط" || text === "حالة الحساب: مقيد" || (element.dataset.contactLink === "true" && text.startsWith("حالة الحساب: مقيد"));
      });

      if (!badge) return;

      const row = badge.parentElement;
      if (row) {
        row.classList.remove("flex-wrap", "gap-2");
        row.classList.add("flex-nowrap", "gap-1", "sm:gap-2");
      }
      badge.classList.add("shrink-0", "whitespace-nowrap");

      if (!(badge instanceof HTMLSpanElement) || badge.dataset.contactLink === "true") return;
      if (badge.textContent?.trim() !== "حالة الحساب: مقيد") return;

      const link = document.createElement("a");
      link.href = "/contact";
      link.className = badge.className;
      link.dataset.contactLink = "true";
      link.setAttribute("aria-label", "حالة الحساب: مقيد — التواصل مع الإدارة");
      for (const child of Array.from(badge.childNodes)) {
        link.append(child.cloneNode(true));
      }

      const arrow = document.createElement("span");
      arrow.textContent = "‹";
      arrow.setAttribute("aria-hidden", "true");
      link.append(arrow);
      badge.replaceWith(link);
    };

    enhanceAccountStatusBadge();
    const observer = new MutationObserver(enhanceAccountStatusBadge);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  return (
    <footer className="border-t border-border/60 bg-secondary/40 mt-20">
      <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
        <img
          src="/seal.svg"
          alt="شعار منصة العمران"
          className="mx-auto mb-3 h-20 w-20 rounded-lg object-contain"
        />
        © {new Date().getFullYear()} العمران — منصة عرض مشاريع المقاولات
      </div>
    </footer>
  );
}
