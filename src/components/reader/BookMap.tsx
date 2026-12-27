"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, LocateFixed, Pin, PinOff, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { mapBlock } from "@/lib/client/bookMap";
import type { PageStore } from "@/lib/client/pageStore";
import type { OutlineItem } from "@/lib/client/pdf";
import type { Annotation } from "@/lib/types";
import "./bookMap.css";

export default function BookMap({ store, current, held, outline, annotations, onClose, onJump, onPin }: {
  store: PageStore;
  current: number;
  held: number | null;
  outline: OutlineItem[];
  annotations: Annotation[];
  onClose: () => void;
  onJump: (page: number) => void;
  onPin: (page: number | null) => void;
}) {
  const { tr } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [selected, select] = useState(current);
  const { count, aspect } = store;
  const { first, last, spreads } = mapBlock(selected, count);
  const chapters = useMemo(() => outline.filter(c => c.page >= 1 && c.page <= count)
    .sort((a, b) => a.page - b.page), [outline, count]);
  const chapter = chapters.findLast(c => c.page <= selected);
  const marks = useMemo(() => {
    const result = new Map<number, Set<string>>();
    for (const { page, color } of annotations) {
      if (!result.has(page)) result.set(page, new Set());
      result.get(page)!.add(color);
    }
    return [...result].sort(([a], [b]) => a - b);
  }, [annotations]);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  useLayoutEffect(() => {
    grid.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  useEffect(() => {
    let cancelled = false;
    const sheets = Array.from(grid.current!.querySelectorAll("canvas"));
    async function paint() {
      while (!cancelled && sheets.length) {
        const canvas = sheets.shift()!;
        try {
          await store.thumbnail(Number(canvas.dataset.page), canvas);
        } catch {
          canvas.hidden = true;
        }
      }
    }
    // Let rapid slider moves settle before starting another pair of decodes.
    const timer = window.setTimeout(() => {
      void paint();
      void paint();
    }, 65);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [first, last, store, annotations]);

  const pinned = selected === held;
  const multipleBlocks = first > 1 || last < count;
  const move = (n: number) => select(Math.max(1, Math.min(count, n)));
  const pageLabel = (n: number) => tr("Страница") + " " + n;
  return (
    <dialog ref={dialog} className="book-map" aria-label={tr("Карта книги")}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === dialog.current) onClose(); }}
      onKeyDown={e => {
        if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement ||
          e.altKey || e.ctrlKey || e.metaKey) return;
        switch (e.key) {
          case "Enter":
            if (e.target !== grid.current) return;
            onJump(selected);
            break;
          case "ArrowLeft": move(selected - 1); break;
          case "ArrowRight": move(selected + 1); break;
          case "PageUp": move(first - 1); break;
          case "PageDown": move(last + 1); break;
          case "Home": move(1); break;
          case "End": move(count); break;
          default: return;
        }
        e.preventDefault();
        grid.current?.focus({ preventScroll: true });
      }}>
      <header>
        <h2>{tr("Карта книги")}</h2>
        <button className="map-location" onClick={() => select(current)}>
          <LocateFixed size={16} />{tr("Читаю · {0}", current)}
        </button>
        <button className="icon-btn" aria-label={tr("Закрыть")} onClick={onClose}><X size={20}/></button>
      </header>
      {(multipleBlocks || chapters.length > 0 || marks.length > 0 || held !== null) && <nav>
        {chapters.length > 0 && <select aria-label={tr("Оглавление")} value={chapter?.page ?? ""}
          onChange={e => select(Number(e.target.value))}>
          <option disabled value="">{tr("Оглавление")}</option>
          {chapters.map((c, i) => <option key={i} value={c.page}>{c.page} · {c.title}</option>)}
        </select>}
        {(marks.length > 0 || held) && <select aria-label={tr("Мои места")} value=""
          onChange={e => select(Number(e.target.value))}>
          <option disabled value="">{tr("Мои места")}</option>
          {held && <option value={held}>{tr("Закреплена стр. {0}", held)}</option>}
          {marks.map(([n]) => <option key={n} value={n}>{pageLabel(n)}</option>)}
        </select>}
        {multipleBlocks && <div className="map-range">
          <button className="icon-btn" disabled={first === 1} aria-label={tr("Назад")} onClick={() => move(first - 1)}><ChevronLeft size={18}/></button>
          <span>{first}–{last}</span>
          <button className="icon-btn" disabled={last === count} aria-label={tr("Вперёд")} onClick={() => move(last + 1)}><ChevronRight size={18}/></button>
        </div>}
      </nav>}
      <div className="map-grid thin-scroll" ref={grid} tabIndex={-1}>
        {spreads.map(pair => (
          <div className="map-spread" key={pair[0]} style={{ maxWidth: Math.round(390 / aspect) }}>
            {pair.map(n => (
              <button key={n} className={n % 2 ? "map-right" : undefined}
                style={{ gridColumn: n % 2 + 1 }} aria-pressed={n === selected}
                aria-current={n === current ? "page" : undefined} aria-label={pageLabel(n)}
                onClick={() => select(n)} onDoubleClick={() => onJump(n)}>
                <span className="map-sheet" style={{ aspectRatio: 1 / aspect }}>
                  <canvas data-page={n} />
                  <small>{tr("Не удалось открыть страницу")}</small>
                  <i>{[...(marks.find(([p]) => p === n)?.[1] ?? [])].slice(0, 4).map(color =>
                    <b key={color} style={{ backgroundColor: color }}/>)}</i>
                  {held === n && <Pin size={17} />}
                </span>
                <span>{n}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <footer>
        <input type="range" aria-label={tr("Страница")} min={1} max={count} value={selected}
          onChange={e => select(Number(e.target.value))} />
        <span aria-live="polite">{selected} / {count}</span>
        <button className="map-pin" onClick={() => onPin(pinned ? null : selected)}>
          {pinned ? <PinOff size={16}/> : <Pin size={16}/>}
          {pinned ? tr("Открепить стр. {0}", selected) : tr("Закрепить стр. {0}", selected)}
        </button>
        <button className="btn-gold" onClick={() => onJump(selected)}>{tr("Перейти сюда")}<ArrowUpRight size={16}/></button>
      </footer>
    </dialog>
  );
}
