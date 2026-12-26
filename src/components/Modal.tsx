"use client";

import { useLanguage } from "@/lib/client/i18n";
import { X } from "lucide-react";
import { ReactNode, useEffect } from "react";

export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { tr } = useLanguage();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="glass rise thin-scroll max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-3xl p-6"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-['Playfair_Display'] text-2xl">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={tr("Закрыть")}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
