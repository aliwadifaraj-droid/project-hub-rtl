import { useEffect } from "react";

export function SiteFooter() {
  useEffect(() => {
    if (window.location.pathname !== "/client-portal") return;

    const enhanceRestrictedBadge = () => {
      const badge = Array.from(document.querySelectorAll("span")).find(
        (element) => element.textContent?.trim() === "حالة الحساب: مقيد",
      );

      if (!(badge instanceof HTMLSpanElement) || badge.dataset.contactLink === "true") return;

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

    enhanceRestrictedBadge();
    const observer = new MutationObserver(enhanceRestrictedBadge);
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
