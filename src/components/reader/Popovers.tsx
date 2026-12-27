"use client";

import { useLanguage } from "@/lib/client/i18n";
import { Trash2, X } from "lucide-react";
import { useState } from "react";
import type { Annotation } from "@/lib/types";

export interface NoteDraft {
  x: number;
  y: number;
  page: number;
  existing?: Annotation;
  px?: number;
  py?: number;
}

export const INK_COLORS = ["#1d3a8a", "#8a1c1c", "#1f6b3a", "#2b2b2b", "#7a2e8f"];
export const MARK_COLORS = ["#f7d648", "#8fd98a", "#ff8fb4", "#8ec5ff", "#ffad5c"];

function place(x: number, y: number, w: number, h: number) {
  return {
    left: Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)),
    top: y - h - 16 > 64 ? y - h - 16 : Math.min(window.innerHeight - h - 8, y + 24),
    width: w,
  };
}

export function NoteEditor({
  x,
  y,
  text,
  color,
  quote,
  page,
  onSave,
  onDelete,
  onClose,
}: {
  x: number;
  y: number;
  text: string;
  color: string;
  quote?: string;
  page: number;
  onSave: (text: string, color: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { tr } = useLanguage();
  const [value, setValue] = useState(text);
  const [tint, setTint] = useState(color);
  const pos = place(x, y, Math.min(300, window.innerWidth - 16), 250);

  return (
    <div className="rise fixed z-40 rounded-sm p-3 text-[#2a2112] shadow-2xl" style={{ ...pos, background: tint }}>
      <div className="flex items-center justify-between text-xs opacity-60">
        <span>{tr("Заметка на стр.")} {page}</span>
        <button className="cursor-pointer p-1" onClick={onClose} aria-label={tr("Закрыть")}>
          <X size={16} />
        </button>
      </div>
      {quote && <p className="line-clamp-2 font-['PT_Serif'] text-xs italic opacity-70">«{quote}»</p>}
      <textarea
        autoFocus
        rows={5}
        maxLength={5000}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); onClose(); }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && value.trim()) onSave(value.trim(), tint);
        }}
        placeholder={tr("Пишите на полях…")}
        className="w-full resize-none bg-transparent font-['Caveat'] text-2xl leading-7 outline-none placeholder:text-black/35"
      />
      <div className="flex items-center gap-1.5">
        {MARK_COLORS.map((c) => (
          <button key={c} onClick={() => setTint(c)} className={`h-5 w-5 cursor-pointer rounded-full border ${tint === c ? "border-black" : "border-black/20"}`} style={{ background: c }} aria-label={tr("Цвет листка")} />
        ))}
        {onDelete && (
          <button className="ml-auto cursor-pointer p-1" onClick={onDelete} aria-label={tr("Удалить заметку")}>
            <Trash2 size={17} />
          </button>
        )}
        <button
          className={`cursor-pointer rounded-full bg-black/80 px-3 py-1 text-sm text-white disabled:opacity-40 ${onDelete ? "" : "ml-auto"}`}
          disabled={!value.trim()}
          onClick={() => onSave(value.trim(), tint)}
        >
          {tr("Готово")}
        </button>
      </div>
    </div>
  );
}
