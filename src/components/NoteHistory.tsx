"use client";

import { useEffect, useRef, useState } from "react";
import { History, RotateCcw, X } from "lucide-react";
import type { Annotation } from "@/lib/types";
import { annotationHistory, getBook, saveAnnotation } from "@/lib/client/api";
import { revise, versionOf, type NoteVersion } from "@/lib/client/conflicts";
import { useLanguage } from "@/lib/client/i18n";

export default function NoteHistory({ bookId, note, onClose, onRestored, pending }: {
  bookId: string;
  note: Annotation;
  onClose: () => void;
  onRestored: () => void;
  pending?: () => boolean;
}) {
  const { language, tr } = useLanguage();
  const modal = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<NoteVersion[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let closed = false;
    Promise.all([getBook(bookId), annotationHistory(bookId, note.id)]).then(([book, rows]) => {
      const current = book.annotations.find(a => a.id === note.id);
      if (!current) throw Error("Missing note");
      if (closed) return;
      const time = (a: Annotation) => Date.parse(a.updatedAt ?? a.createdAt);
      setVersions([current, ...rows.sort((a, b) => time(b) - time(a))]);
    }).catch(() => {
      if (!closed) setError(tr("Не удалось загрузить историю. Проверьте подключение."));
    });
    return () => { closed = true; };
  }, [bookId, note.id, reload, tr]);

  async function restore(version: NoteVersion) {
    if (pending?.()) return setError(tr("Дождитесь сохранения заметки и обновите историю."));
    const current = versions[0];
    if (!confirm(tr("Восстановить эту версию? Текущий текст останется в истории."))) return;
    setBusy(true);
    try {
      const next = revise(current, { ...current, color: version.color, data: version.data, deletedAt: null });
      const result = await saveAnnotation(bookId, next, [versionOf(current)], true);
      if (result !== "write") {
        setError(tr("Пометка уже изменилась. Действие отменено."));
        return;
      }
      onRestored();
      onClose();
    } catch {
      setError(tr("Не удалось восстановить версию. Проверьте подключение."));
    } finally { setBusy(false); }
  }

  return <dialog ref={modal} aria-label={tr("История изменений")}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onKeyDown={e => e.stopPropagation()}
    className="thin-scroll m-auto max-h-[85dvh] w-[min(92vw,490px)] overflow-y-auto rounded-3xl border border-white/10 bg-[#241e19] px-5 pb-5 text-[#f5eee2] shadow-2xl backdrop:bg-black/65">
    <header className="sticky top-0 flex items-center gap-2 bg-[#241e19] py-4">
      <History size={18} className="text-[#f3d99a]" />
      <h2 className="mr-auto font-['PT_Serif'] text-xl">{tr("История изменений")}</h2>
      <button className="icon-btn" disabled={busy} aria-label={tr("Закрыть")} onClick={onClose}><X size={18}/></button>
    </header>
    {error ? <div role="alert" className="space-y-3 text-sm">
      <p>{error}</p>
      <button className="btn-ghost" onClick={() => { setError(""); setVersions([]); setReload(n => n + 1); }}>
        {tr("Обновить историю")}
      </button>
    </div> : !versions.length ? <p role="status">…</p> : versions.map((v, i) => (
      <article key={i} className="border-t border-white/10 py-4">
        <div className="mb-2 flex flex-wrap justify-between gap-1 text-xs">
          <span className="text-[#f3d99a]">{v.draft ? tr("Черновик после удаления") : v.deletedAt ? tr("В корзине") :
            i === 0 ? tr("Текущая версия") : tr("Предыдущая версия")}</span>
          <time className="text-white/65">{new Date(v.updatedAt ?? v.createdAt).toLocaleString(language)}</time>
        </div>
        <p className="whitespace-pre-wrap break-words border-l-2 pl-3 font-['PT_Serif']" style={{ borderColor: v.color }}>{v.data.text}</p>
        {i > 0 && !v.deletedAt && <button disabled={busy} className="btn-ghost mt-3 flex items-center gap-2 text-sm" onClick={() => restore(v)}>
          <RotateCcw size={14} />{tr("Восстановить версию")}
        </button>}
      </article>
    ))}
    {versions.length === 1 && !error && <p className="text-sm text-white/60">{tr("Пока нет предыдущих версий.")}</p>}
  </dialog>;
}
