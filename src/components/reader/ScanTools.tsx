"use client";

import { FileDown } from "lucide-react";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/client/i18n";
import { scanLanguages } from "@/lib/client/ocr";
import type { PageStore } from "@/lib/client/pageStore";

const button = "cursor-pointer rounded-xl bg-white/10 px-3 py-2 hover:bg-white/20";

function ScanPage({ store, page, close }: { store: PageStore; page: number; close: () => void }) {
  const { tr } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [message, setMessage] = useState("");
  const words = store.cachedWords(page);
  const { W, H } = store;
  useEffect(() => {
    dialog.current?.showModal();
    void store.renderRaw(page, W, H).then(image => {
      canvas.current?.getContext("2d")?.drawImage(image, 0, 0);
    }).catch(() => setMessage(tr("Не удалось открыть страницу.")));
  }, [store, page, W, H, tr]);

  async function copy() {
    const selection = window.getSelection();
    const text = selection?.toString().trim() || words.map((w, i) =>
      (i === 0 ? "" : words[i - 1].line === w.line ? " " : "\n") + w.t).join("");
    try {
      await navigator.clipboard.writeText(text);
      setMessage(tr("Текст скопирован"));
    } catch {
      setMessage(tr("Выделите текст и скопируйте через меню браузера."));
    }
  }

  return (
    <dialog ref={dialog} onClose={close} aria-label={tr("Текст скана")}
      className="m-auto max-h-[95dvh] w-[min(94vw,860px)] overflow-auto rounded-2xl bg-neutral-900 text-white backdrop:bg-black/75">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-neutral-900 p-3 text-sm">
        <button className={button} onMouseDown={e => e.preventDefault()} onClick={copy}>{tr("Копировать")}</button>
        <span className="flex-1" role="status">{message || tr("Выделите фрагмент или скопируйте всю страницу.")}</span>
        <button className={button} onClick={close}>{tr("Закрыть")}</button>
      </div>
      <div className="relative">
        <canvas ref={canvas} width={W} height={H} className="block w-full" />
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full cursor-text select-text selection:bg-sky-400/50" fill="transparent">
          <text>
            {words.map((w, i) => (
              <Fragment key={i}>
                {i > 0 && " "}
                <tspan x={w.x * W} y={(w.y + w.h) * H} fontSize={w.h * H}
                  textLength={w.w * W} lengthAdjust="spacingAndGlyphs">{w.t}</tspan>
              </Fragment>
            ))}
          </text>
        </svg>
      </div>
    </dialog>
  );
}

export function ScanBadge({ store }: { store: PageStore }) {
  const { tr } = useLanguage();
  const { status, completed, total } = useSyncExternalStore(store.scans.subscribe, store.scans.snapshot);
  const running = status === "running" || status === "exporting";
  if (!running && status !== "failed" && status !== "exportFailed" && !store.saveFailed) return null;
  return (
    <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#e6ca8d] px-1.5 text-[10px] leading-4 font-semibold text-black tabular-nums"
      title={status === "exporting" ? tr("Создание PDF · {0} из {1}", completed, total)
        : running ? tr("Распознавание · {0} из {1}", completed, total) : tr("Проверьте распознавание")}>
      {running ? Math.floor(completed * 100 / total) + "%" : "!"}
    </span>
  );
}

export default function ScanTools({ store, pages, onClose }: {
  store: PageStore; pages: number[]; onClose: () => void;
}) {
  const { tr } = useLanguage();
  const [preview, setPreview] = useState<number>();
  const { scans } = store;
  const { status, completed, total, found } = useSyncExternalStore(scans.subscribe, scans.snapshot);

  const busy = status === "running" || status === "exporting";
  return (
    <fieldset disabled={status === "switching"} className="mb-3 min-w-0 rounded-2xl bg-white/5 p-3 text-xs disabled:opacity-60">
      <h3 className="mb-1 text-sm font-semibold">{tr("Распознать сканы")}</h3>
      <label className="mt-2 block text-white/80">
        {tr("Язык распознавания")}
        <select className="field mt-1 cursor-pointer !py-2 text-sm disabled:cursor-default disabled:opacity-60"
          value={store.scanLanguage()} disabled={busy}
          onChange={event => void scans.selectLanguage(store, event.target.value)}>
          {Object.entries(scanLanguages).map(([code, name]) =>
            <option className="bg-neutral-900 text-white" key={code} value={code}>{tr(name)}</option>
          )}
        </select>
      </label>
      <p className="my-2 text-white/65">{tr("Сохранено на устройстве: {0} стр.", store.savedCount)}</p>
      {store.saveFailed && <p role="alert" className="mb-2 text-amber-300">
        {tr("Не все страницы сохранены. Проверьте свободное место и повторите попытку.")}
      </p>}
      <div className="flex flex-wrap gap-2">
        {busy ? <>
          <button className={button} onClick={onClose}>{tr("Свернуть и читать")}</button>
          <button className={button} onClick={() => scans.stop()}>{tr("Остановить")}</button>
        </> : <>
          {!!pages.length && <button className={button} onClick={() => scans.run(store, pages)}>{tr("Стр. {0}", pages.join(", "))}</button>}
          <button className={button} onClick={() => scans.run(store)}>{tr("Вся книга")}</button>
        </>}
        {pages.filter(n => store.hasScan(n) && store.cachedWords(n).length).map(n =>
          <button className={button} key={n} onClick={() => setPreview(n)}>{tr("Текст скана · стр. {0}", n)}</button>)}
      </div>
      {!busy && <div className="mt-3 border-t border-white/10 pt-3">
        <button className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#e6ca8d] px-3 py-2 font-semibold text-neutral-900 hover:bg-[#f5dca9]"
          onClick={() => scans.run(store, "pdf")}>
          <FileDown size={16} /> {tr("Скачать PDF с текстовым слоем")}
        </button>
        <p className="mt-1.5 text-white/65">{tr("Перед скачиванием распознаем оставшиеся страницы книги.")}</p>
      </div>}
      <p className="mt-2 empty:hidden" role="status">
        {status === "exporting" && (completed === total ? tr("Сохранение PDF…") : tr("Создание PDF · {0} из {1}", completed, total))}
        {status === "exported" && tr("PDF готов. Проверьте загрузки браузера.")}
        {status === "exportFailed" && tr("Не удалось создать PDF. Проверьте свободную память и доступ к исходному файлу.")}
        {status === "running" && tr("Распознавание · {0} из {1}", completed, total)}
        {status === "failed" && tr("Ошибка распознавания. Повторите попытку.")}
        {status === "done" && (found ? tr("Страниц с текстом: {0} из {1}", found, total) : tr("Текст не распознан."))}
      </p>
      {preview && <ScanPage page={preview} store={store} close={() => setPreview(undefined)} />}
    </fieldset>
  );
}
