"use client";

import Link from "next/link";
import { ArrowLeft, Globe, Phone } from "lucide-react";
import type { PublicClinicBrand } from "@/lib/public-brand";
import { LegalLinks } from "./legal-footer";

interface LegalPageShellProps {
  brand: PublicClinicBrand;
  lang: "th" | "en";
  onToggleLang: () => void;
  titleTh: string;
  titleEn: string;
  subtitleTh: string;
  subtitleEn: string;
  updatedAtTh: string;
  updatedAtEn: string;
  children: React.ReactNode;
}

export function LegalPageShell({
  brand,
  lang,
  onToggleLang,
  titleTh,
  titleEn,
  subtitleTh,
  subtitleEn,
  updatedAtTh,
  updatedAtEn,
  children,
}: LegalPageShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      <header className="bg-[#042130] text-white">
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/book"
              className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {lang === "th" ? "กลับหน้าจองคิว" : "Back to Booking"}
            </Link>

            <div className="flex items-center gap-2">
              {brand.phone && (
                <a
                  href={`tel:${brand.phone.replace(/[^\d+]/g, "")}`}
                  className="hidden items-center gap-1.5 rounded-full border border-white/20 px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/10 sm:inline-flex"
                >
                  <Phone className="h-3.5 w-3.5" />
                  {brand.phone}
                </a>
              )}
              <button
                type="button"
                onClick={onToggleLang}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20"
              >
                <Globe className="h-3.5 w-3.5" />
                {lang === "th" ? "EN" : "ไทย"}
              </button>
            </div>
          </div>

          <div className="mt-5">
            <p className="text-xs font-semibold text-[#5EEAD4]">
              {brand.clinic_name} · Zervy Vet
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              {lang === "th" ? titleTh : titleEn}
            </h1>
            <p className="mt-1.5 text-sm text-[#CBD5E1]">
              {lang === "th" ? subtitleTh : subtitleEn}
            </p>
            <p className="mt-2 text-xs text-[#94A3B8]">
              {lang === "th" ? updatedAtTh : updatedAtEn}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <div className="sf-card rounded-2xl bg-white p-6 sm:p-8">{children}</div>
      </main>

      <footer className="border-t border-[#E5E5EA] bg-white">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-[#535862] sm:flex-row sm:px-6">
          <span>
            {brand.clinic_name} · Zervy Vet
          </span>
          <LegalLinks
            lang={lang}
            linkClassName="hover:text-[#0F766E]"
            separatorClassName="text-[#CBD5E1]"
          />
        </div>
      </footer>
    </div>
  );
}
