"use client";

import { useEffect } from "react";
import { Globe2 } from "lucide-react";
import { setLanguage, useLanguage } from "@/lib/client/i18n";

export function LanguageMetadata() {
  const { language, tr } = useLanguage();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return <>
    <title>{tr("Bookworm — PDF как настоящая книга")}</title>
    <meta name="description" content={tr("Превратите любой PDF в живую 3D-книгу: свет лампы, шелест страниц, закладки и заметки.")} />
  </>;
}

export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { language, tr } = useLanguage();
  return (
    <div role="group" aria-label={tr("Язык интерфейса")}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-white/15 bg-black/25 p-1 text-sm">
      {compact && <Globe2 size={15} aria-hidden className="mx-1 hidden text-white/65 sm:block" />}
      {(["ru", "en"] as const).map(value => {
        const label = value === "ru" ? "Русский" : "English";
        return <button key={value} type="button" title={label} aria-label={label} lang={value}
          aria-pressed={language === value} onClick={() => setLanguage(value)}
          className={`cursor-pointer rounded-full font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-200 ${compact ? "h-7 w-8 text-xs" : "px-3 py-1"} ${language === value ? "bg-[#e8c98d] text-[#26190e]" : "text-white/80 hover:bg-white/10"}`}>
          {compact ? value.toUpperCase() : label}
        </button>;
      })}
    </div>
  );
}
