"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import type { PageStore } from "@/lib/client/pageStore";
import type { Annotation } from "@/lib/types";

function preferences(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (Number.isFinite(value.zoom) && value.zoom >= .5 && value.zoom <= 4 &&
        Number.isFinite(value.top) && Number.isFinite(value.left)) return value;
  } catch { /* Storage is optional. */ }
  return { zoom: 1, top: 0, left: 0, page: 0 };
}

export default function SinglePage({ store, bookKey, page, onPage, onClose, marks }: {
  store: PageStore; bookKey: string; page: number; onPage: (n: number) => void;
  onClose: () => void; marks: Annotation[];
}) {
  const { tr } = useLanguage();
  const key = "bookworm.sheet." + bookKey;
  const [initial] = useState(() => preferences(key));
  const [zoom, setZoom] = useState<number>(initial.zoom);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const position = useRef(initial);
  const remember = useRef<() => void>(() => {});
  const adjust = (factor: number) => setZoom(z => factor ? Math.max(.5, Math.min(4, z * factor)) : 1);
  const turn = (direction: number) => onPage(Math.min(store.count, Math.max(1, page + direction)));

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    viewport.current!.focus();
    return () => el.close();
  }, []);
  useEffect(() => {
    let stopped = false;
    const target = sheet.current!;
    const el = viewport.current!;
    target.replaceChildren();
    store.referencePage(page).then(paint => {
      if (stopped) return;
      const canvas = paint();
      canvas.style.width = "100%";
      canvas.style.height = "auto";
      target.replaceChildren(canvas);
      const saved = position.current;
      el.scrollTo(saved.page === page ? saved.left : 0, saved.page === page ? saved.top : 0);
      remember.current();
      setFailed(false);
    }).catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, [store, page, marks]);

  useLayoutEffect(() => {
    const el = viewport.current!;
    const save = () => {
      if (!sheet.current?.firstChild) return;
      position.current = { zoom, page, top: el.scrollTop, left: el.scrollLeft };
      try { localStorage.setItem(key, JSON.stringify(position.current)); } catch { /* Session only */ }
    };
    remember.current = save;
    el.addEventListener("scroll", save);
    if (page === position.current.page) save();
    return () => el.removeEventListener("scroll", save);
  }, [zoom, page, key]);

  return <dialog ref={dialog} aria-label={tr("Одна страница")} onCancel={e => { e.preventDefault(); onClose(); }}
    onKeyDown={e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowLeft") turn(-1);
      else if (e.key === "ArrowRight") turn(1);
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") viewport.current!.scrollBy(0, e.key === "ArrowUp" ? -90 : 90);
      else if (e.key === "+" || e.key === "=") adjust(1.25);
      else if (e.key === "-") adjust(.8);
      else if (e.key === "0") adjust(0);
      else return;
      e.preventDefault();
    }}
    className="m-auto h-dvh max-h-none w-screen max-w-none bg-[#211d19] text-[#f4ecdc] backdrop:bg-black">
    <header className="flex h-12 items-center justify-center gap-1 text-sm tabular-nums">
      <button className="icon-btn" disabled={page === 1} aria-label={tr("Назад")} onClick={() => turn(-1)}><ChevronLeft size={18}/></button>
      {page} / {store.count}
      <button className="icon-btn" disabled={page === store.count} aria-label={tr("Вперёд")} onClick={() => turn(1)}><ChevronRight size={18}/></button>
      <button className="icon-btn" aria-label={tr("Уменьшить")} onClick={() => adjust(.8)}><Minus size={17}/></button>
      <button className="cursor-pointer" aria-label={tr("Сбросить масштаб")} onClick={() => adjust(0)}>{Math.round(zoom * 100)}%</button>
      <button className="icon-btn" aria-label={tr("Приблизить")} onClick={() => adjust(1.25)}><Plus size={17}/></button>
      <button className="icon-btn" aria-label={tr("Закрыть")} title="Esc" onClick={onClose}><X size={18}/></button>
    </header>
    <div ref={viewport} tabIndex={0} className="thin-scroll h-[calc(100dvh-3rem)] overflow-auto overscroll-contain outline-none">
      {failed && <p className="text-center">{tr("Не удалось открыть страницу")}</p>}
      <div ref={sheet} className="mx-auto shadow-2xl" style={{ width: zoom * 100 + "%" }} />
    </div>
  </dialog>;
}
