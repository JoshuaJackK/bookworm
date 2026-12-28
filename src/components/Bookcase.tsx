"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, CheckCheck, FolderInput, LibraryBig, ListChecks, Tags, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { shelfRows } from "@/lib/client/shelves";
import { hashString } from "@/lib/client/textures";
import type { BookMeta } from "@/lib/types";
import type { ShelfScene } from "@/lib/three/ShelfScene";
import Modal from "./Modal";
import "./bookcase.css";

type Names = [string, number][];
type Props = {
  scene: ShelfScene | null;
  books: BookMeta[];
  names: Names;
  scope: string | null;
  selected: string | null;
  onScope: (scope: string | null) => void;
  onChoose: (id: string) => void;
  onMove: (ids: string[]) => void;
  onOrganize: (ids: string[]) => void;
};

export function Bookcase({ scene, books, names, scope, selected, onScope, onChoose, onMove, onOrganize }: Props) {
  const { tr } = useLanguage();
  const scroll = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(0);
  const [active, setActive] = useState<BookMeta | null>(null);
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [position, setPosition] = useState(0);
  const rows = useMemo(() => capacity ? shelfRows(books, capacity, names) : [], [books, capacity, names]);
  const checked = selection ? books.filter(b => selection.has(b.id)).map(b => b.id) : [];
  const label = (name: string) => name || tr("Основная полка");
  const rowName = (row: typeof rows[number]) => row.count > 1
    ? label(row.name) + "  ·  " + row.number + " / " + row.count : label(row.name);

  useLayoutEffect(() => {
    const el = scroll.current!;
    const observer = new ResizeObserver(() => {
      const width = el.clientWidth - 2 * parseFloat(getComputedStyle(el).paddingLeft);
      const unit = Math.max(44, Math.min(68, window.innerHeight * .067));
      setCapacity(Math.max(3, Math.min(36, Math.floor(width / unit))));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = scroll.current!;
    if (!scene || !capacity) return;
    return scene.showBookcase(el, books);
  }, [scene, capacity, books]);

  const anchor = useRef(selected);
  useLayoutEffect(() => {
    if (!capacity) return;
    const el = scroll.current!;
    const idx = Math.max(0, rows.findIndex(row => row.books.some(b => b.id === anchor.current)));
    el.scrollTop = ((el.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0) * idx;
    anchor.current = null;
  }, [rows, capacity]);

  function toggle(ids: string[]) {
    const next = new Set(selection);
    const remove = ids.every(id => next.has(id));
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    setSelection(next);
  }

  return <section className="case-view" aria-label={tr("Книжный шкаф")}>
    <div className="case-toolbar">
      <LibraryBig className="case-symbol" size={21} />
      <select aria-label={tr("Выбрать полку")} value={scope === null ? "all" : "s" + scope}
        onChange={e => { onScope(e.target.value === "all" ? null : e.target.value.slice(1)); setSelection(null); setActive(null); }}>
        <option value="all">{tr("Все полки")} · {names.reduce((n, [, count]) => n + count, 0)}</option>
        {names.map(([name, count]) => <option value={"s" + name} key={name}>{label(name)} · {count}</option>)}
      </select>
      {rows.length > 1 && !selection && <select className="case-jump" aria-label={tr("Перейти к ряду")}
        value={Math.min(rows.length - 1, position)} onChange={e => {
          const el = scroll.current!;
          const i = Number(e.target.value);
          el.scrollTop = el.children[0].getBoundingClientRect().height * i;
          (el.children[i].querySelector("button") as HTMLButtonElement)?.focus({ preventScroll: true });
        }}>
        {rows.map((row, i) => <option key={i} value={i}>{tr("Ряд {0}", i + 1)} · {row.books[0].title.slice(0, 40)}</option>)}
      </select>}
      <div className="case-status" aria-live="polite">
        {selection ? tr("Выбрано книг: {0}", checked.length) : active && books.includes(active)
          ? [active.title, active.author].filter(Boolean).join(" · ") : tr("Книг: {0}", books.length)}
      </div>
      {selection ? <>
        <button title={tr("Выбрать все")} aria-label={tr("Выбрать все")} onClick={() => toggle(books.map(b => b.id))}>
          <CheckCheck size={18} />
        </button>
        <button disabled={!checked.length} onClick={() => onOrganize(checked)} aria-label={tr("Коллекции")}>
          <Tags size={17} /><span>{tr("Коллекции")}</span>
        </button>
        <button disabled={!checked.length} onClick={() => onMove(checked)} aria-label={tr("Переместить")}>
          <FolderInput size={18} /> <span>{tr("Переместить")}</span> {checked.length || ""}
        </button>
        <button aria-label={tr("Отмена")} onClick={() => setSelection(null)}><X size={18} /></button>
      </> : <button disabled={!books.length} onClick={() => setSelection(new Set())} aria-label={tr("Выбрать книги")}>
        <ListChecks size={19} /><span>{tr("Выбрать книги")}</span>
      </button>}
    </div>
    <div ref={scroll} className="case-scroll thin-scroll" onScroll={e => {
      const el = e.currentTarget;
      setPosition(Math.round(el.scrollTop / (el.firstElementChild?.getBoundingClientRect().height || 1)));
    }} onPointerLeave={() => setActive(null)}>
      {rows.map((row, i) => <div className="case-row" key={i}>
        <div className="case-volumes" style={{ gridTemplateColumns: `repeat(${capacity}, 1fr)` }}>
          {row.books.map(book => {
            const title = [book.title, book.author].filter(Boolean).join(" · ");
            return <button key={book.id} data-volume={book.id} title={title} aria-label={title}
              style={{ height: (81 + hashString(book.title) % 18) + "%" }}
              onPointerEnter={() => setActive(book)} onFocus={() => setActive(book)}
              aria-pressed={selection ? selection.has(book.id) : undefined}
              onClick={() => selection ? toggle([book.id]) : onChoose(book.id)}>
              {selection && <span>{selection.has(book.id) && <Check size={15} />}</span>}
            </button>;
          })}
        </div>
        <button className="case-plaque" title={selection ? tr("Выбрать ряд") : tr("Выбрать полку")}
          aria-pressed={selection ? row.books.every(b => selection.has(b.id)) : undefined}
          onClick={() => selection ? toggle(row.books.map(b => b.id)) : onScope(row.name)}>
          {rowName(row)}
        </button>
      </div>)}
    </div>
    {!books.length && <div className="case-empty">{tr("Ничего не найдено")}</div>}
  </section>;
}

export function MoveDialog({ names, count, busy, error, onClose, onSave }: {
  names: Names; count: number; busy: boolean; error: string;
  onClose: () => void; onSave: (name: string) => void;
}) {
  const { tr } = useLanguage();
  const [value, setValue] = useState("");
  const name = value.trim();
  const match = names.find(([n]) => n.toLocaleLowerCase() === name.toLocaleLowerCase());
  return <Modal title={tr("Переместить на полку")} onClose={() => { if (!busy) onClose(); }}>
    <p className="mb-3 text-sm text-amber-100/75">{tr("Выбрано книг: {0}", count)}</p>
    <fieldset disabled={busy}>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (name) onSave(match?.[0] ?? name); }}>
        <input className="field min-w-0" value={value} maxLength={60} placeholder={tr("Название новой полки")}
          aria-label={tr("Название новой полки")} onChange={e => setValue(e.target.value)} />
        <button className="btn-gold disabled:opacity-50" disabled={!name}>{name && match ? tr("Переместить") : tr("Создать")}</button>
      </form>
      <div className="thin-scroll mt-4 max-h-[40dvh] overflow-auto">
        {names.map(([name, n]) => <button key={name} className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-3 text-left hover:bg-white/10"
          onClick={() => onSave(name)}><LibraryBig size={17} /><span className="flex-1 truncate">{name || tr("Основная полка")}</span>
          <span className="text-amber-100/60">{n}</span></button>)}
      </div>
    </fieldset>
    {busy && <p role="status">{tr("Переносим книги…")}</p>}
    {error && <p role="alert" className="mt-3 text-red-200">{error}</p>}
  </Modal>;
}
