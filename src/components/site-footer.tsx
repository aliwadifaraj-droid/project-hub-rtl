export function SiteFooter() {
  return (
    <footer className="border-t border-border/60 bg-secondary/40 mt-20">
      <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
        <img
          src="/Screenshot_٢٠٢٦١١١٨-١٨٣٤٤٢.jpg"
          alt="منصة العمران"
          className="mx-auto mb-3 h-20 w-20 rounded-lg object-contain"
        />
        © {new Date().getFullYear()} العمران — منصة عرض مشاريع المقاولات
      </div>
    </footer>
  );
}
