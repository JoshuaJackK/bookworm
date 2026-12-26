"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Minus, Plus, PinOff, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import type { PageStore } from "@/lib/client/pageStore";

export default function HeldPage({ store, page, open, onClose, onJump, onClear }: {
  store: PageStore;
  page: number;
  open: boolean;
  onClose: () => void;
  onJump: () => void;
  onClear: () => void;
}) {
  const { tr } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [paint, setPaint] = useState<(() => HTMLCanvasElement) | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const adjust = useCallback((factor: number) => {
    setZoom(z => factor ? Math.min(4, Math.max(1, z * factor)) : 1);
  }, []);

  // Warm just one sheet. A late render cannot reopen the dialog or replace a new pin.
  useEffect(() => {
    let disposed = false;
    store.referencePage(page).then(draw => {
      if (!disposed) setPaint(() => draw);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; };
  }, [store, page]);

  useLayoutEffect(() => {
    if (!open) return;
    const modal = dialog.current!;
    modal.showModal();
    viewport.current?.focus({ preventScroll: true });
    return () => modal.close();
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !paint) return;
    const canvas = paint();
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    sheet.current!.replaceChildren(canvas);
  }, [open, paint]);

  const title = tr("Закреплено · стр. {0}", page);
  return (
    <dialog ref={dialog} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === dialog.current) onClose(); }}
      className="m-auto w-[min(96vw,1050px)] max-w-none overflow-hidden rounded-2xl border border-white/10 bg-[#211d19] text-[#f4ecdc] shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm">
      <header className="flex items-center gap-1 px-2 py-1">
        <span className="mr-auto pl-1 text-xs sm:text-sm">{title}</span>
        <button className="icon-btn" disabled={zoom <= 1} aria-label={tr("Уменьшить")} onClick={() => adjust(.8)}><Minus size={17} /></button>
        <button className="cursor-pointer text-xs tabular-nums" aria-label={tr("Сбросить масштаб")} onClick={() => adjust(0)}>{Math.round(zoom * 100)}%</button>
        <button className="icon-btn" disabled={zoom >= 4} aria-label={tr("Приблизить")} onClick={() => adjust(1.25)}><Plus size={17} /></button>
        <button className="icon-btn" aria-label={tr("Закрыть")} onClick={onClose}><X size={19} /></button>
      </header>
      <div ref={viewport} tabIndex={0} className="thin-scroll h-[calc(90dvh-108px)] overflow-auto overscroll-contain bg-black/30 outline-none"
        onKeyDown={e => {
          if (e.key === "+" || e.key === "=") adjust(1.25);
          else if (e.key === "-") adjust(.8);
          else if (e.key === "0") adjust(0);
          else return;
          e.preventDefault();
        }}>
        {!paint && <p className="p-8 text-center text-sm">{failed ? tr("Не удалось открыть страницу") : tr("Загрузка страницы…")}</p>}
        <div ref={sheet} className="mx-auto shadow-xl" style={{
          width: "min(" + (zoom * 100) + "%, calc((90dvh - 108px) * " + (zoom / store.aspect) + "))",
        }} />
      </div>
      <footer className="flex items-center justify-between gap-1 p-2 text-xs sm:text-sm">
        <button className="flex cursor-pointer items-center gap-1 px-2 text-white/70 hover:text-white" onClick={onClear}>
          <PinOff size={15} />{tr("Открепить")}
        </button>
        <button className="btn-gold flex items-center gap-1 !px-3 !py-2" onClick={onJump}>
          {tr("Перейти сюда")}<ArrowUpRight size={16} />
        </button>
      </footer>
    </dialog>
  );
}
