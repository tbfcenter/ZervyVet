import Link from "next/link";
import { cn } from "@/lib/utils";

interface LegalLinksProps {
  lang?: "th" | "en";
  className?: string;
  linkClassName?: string;
  separatorClassName?: string;
}

export function LegalLinks({
  lang = "th",
  className,
  linkClassName,
  separatorClassName,
}: LegalLinksProps) {
  const linkCls = cn(
    "underline-offset-4 transition-colors hover:underline",
    linkClassName
  );
  const sepCls = cn("opacity-50", separatorClassName);

  return (
    <nav
      aria-label={lang === "th" ? "นโยบายและข้อกำหนด" : "Legal policies"}
      className={cn("flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1", className)}
    >
      <Link href="/privacy" className={linkCls}>
        {lang === "th" ? "นโยบายความเป็นส่วนตัว" : "Privacy Policy"}
      </Link>
      <span aria-hidden="true" className={sepCls}>
        ·
      </span>
      <Link href="/terms" className={linkCls}>
        {lang === "th" ? "ข้อกำหนดการใช้งาน" : "Terms & Conditions"}
      </Link>
      <span aria-hidden="true" className={sepCls}>
        ·
      </span>
      <Link href="/dsr" className={linkCls}>
        {lang === "th" ? "ขอใช้สิทธิข้อมูล (DSR)" : "Data Request (DSR)"}
      </Link>
    </nav>
  );
}
