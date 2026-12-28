"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/client/i18n";
import { scanConcurrency, ScanReader } from "@/lib/client/ocr";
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

export default function ScanTools({ store, pages, refresh }: {
  store: PageStore; pages: number[]; refresh: () => void;
}) {
  const { tr } = useLanguage();
  const [preview, setPreview] = useState<number>();
  const [progress, setProgress] = useState("");
  const [status, setStatus] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), [store]);

  async function run(all: boolean) {
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const count = all ? store.count : pages.length;
    const readers = Array.from({ length: Math.min(count, scanConcurrency()) }, () => new ScanReader());
    signal.addEventListener("abort", () => readers.forEach(reader => reader.close()), { once: true });
    let next = 0, completed = 0, found = 0;
    setStatus("");
    setProgress(tr("Распознавание · {0} из {1}", completed, count));
    try {
      await Promise.all(readers.map(async reader => {
        while (!signal.aborted && next < count) {
          const index = next++;
          const words = await store.recognize(all ? index + 1 : pages[index], reader, signal);
          if (signal.aborted) return;
          if (words.length) found++;
          setProgress(tr("Распознавание · {0} из {1}", ++completed, count));
        }
      }));
      if (signal.aborted) return;
      setStatus(found ? tr("Страниц с текстом: {0} из {1}", found, count) : tr("Текст не распознан."));
    } catch {
      if (!signal.aborted) setStatus(tr("Ошибка распознавания. Повторите попытку."));
    } finally {
      if (!signal.aborted) {
        controller.abort();
        active.current = null;
        setProgress("");
        refresh();
      }
    }
  }

  return (
    <section className="mb-3 rounded-2xl bg-white/5 p-3 text-xs">
      <h3 className="mb-1 text-sm font-semibold">{tr("Распознать сканы")}</h3>
      <p className="mb-2 text-white/65">{tr("Русский и английский · Сохранено на устройстве: {0} стр.", store.savedCount)}</p>
      {store.saveFailed && <p role="alert" className="mb-2 text-amber-300">
        {tr("Не все страницы сохранены. Проверьте свободное место и повторите попытку.")}
      </p>}
      <div className="flex flex-wrap gap-2">
        {progress ? <button className={button} onClick={() => {
          active.current?.abort();
          setProgress("");
          refresh();
        }}>{tr("Остановить")}</button> : <>
          {!!pages.length && <button className={button} onClick={() => run(false)}>{tr("Стр. {0}", pages.join(", "))}</button>}
          <button className={button} onClick={() => run(true)}>{tr("Вся книга")}</button>
        </>}
        {pages.filter(n => store.hasScan(n) && store.cachedWords(n).length).map(n =>
          <button className={button} key={n} onClick={() => setPreview(n)}>{tr("Текст скана · стр. {0}", n)}</button>)}
      </div>
      <p className="mt-2 empty:hidden" role="status">{progress || status}</p>
      {preview && <ScanPage page={preview} store={store} close={() => setPreview(undefined)} />}
    </section>
  );
}
