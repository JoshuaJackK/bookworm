"use client";

import { LanguageSwitch } from "./Language";
import { useLanguage } from "@/lib/client/i18n";
import {
  ArrowUpDown,
  BookOpen,
  Info,
  Lamp,
  List,
  MonitorSmartphone,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CloudDialog from "./CloudDialog";
import { watchCloud, cloudCode, basePath, readerPath, isStatic, deleteBook, listBooks, normalizeKey, patchBook, setLibraryKey, libraryKey, uploadBook } from "@/lib/client/api";
import { ensureFonts } from "@/lib/client/fonts";
import { openBook } from "@/lib/client/books";
import { COVER_COLORS, hashString } from "@/lib/client/textures";
import type { ShelfScene } from "@/lib/three/ShelfScene";
import { BookMeta, MAX_FILE_SIZE } from "@/lib/types";
import Modal from "./Modal";
import SyncDialog from "./SyncDialog";

const SORTS = {
  recent: "Недавно читанные",
  added: "Недавно добавленные",
  title: "По названию",
  author: "По автору",
} as const;

const progress = (b: BookMeta) => (b.lastOpenedAt ? Math.round((b.lastPage / b.pageCount) * 100) : 0);

export default function Library() {
  const { tr, language } = useLanguage();
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const shelf = useRef<ShelfScene | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState<keyof typeof SORTS>("recent");
  const [query, setQuery] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "info" | "sync" | "edit" | "delete">(null);
  const [incoming, setIncoming] = useState("");
  const [cloud, setCloud] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [listView, setListView] = useState(false);
  const [lamp, setLamp] = useState(true);
  const [upload, setUpload] = useState<{ name: string; p: number } | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [ready, setReady] = useState(false);
  const [opening, setOpening] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await listBooks();
      setBooks((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const receiveLink = () => {
      const link = isStatic && location.hash.match(/^#sync=([a-f0-9]{64})$/i);
      if (link) {
        history.replaceState(null, "", location.pathname);
        if (link[1] !== cloudCode()) { setIncoming(link[1]); setPanel("sync"); }
      }
    };
    window.addEventListener("hashchange", receiveLink);
    const m = isStatic ? null : window.location.hash.match(/^#sync=([A-Z0-9]+)$/i);
    const k = m && normalizeKey(m[1]);
    if (k) {
      history.replaceState(null, "", "/");
      if (k !== libraryKey() && window.confirm(tr("Подключить это устройство к библиотеке из ссылки?"))) {
        setLibraryKey(k);
        localStorage.removeItem("folio.settings");
      }
    }
    const initial = window.setTimeout(() => {
      receiveLink();
      setCloud(!!cloudCode());
      void refresh();
    }, 0);
    const stop = watchCloud(null, refresh, () => setError(tr("Облачная библиотека недоступна. Обновите страницу.")));
    const reload = (e: StorageEvent) => { if (e.key === "bookworm.cloud.v1") location.reload(); };
    window.addEventListener("storage", reload);
    const timer = stop ? undefined : setInterval(() => document.visibilityState === "visible" && void refresh(), 6000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("hashchange", receiveLink);
      stop?.();
      window.removeEventListener("storage", reload);
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh, tr]);

  const visible = useMemo(() => {
    const q = (query ?? "").toLowerCase().trim();
    const list = (books ?? []).filter((b) => !q || `${b.title} ${b.author}`.toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title, language);
      if (sort === "author") return a.author.localeCompare(b.author, language);
      if (sort === "added") return b.createdAt.localeCompare(a.createdAt);
      return (b.lastOpenedAt ?? b.createdAt).localeCompare(a.lastOpenedAt ?? a.createdAt);
    });
  }, [books, query, sort, language]);

  const current = visible.find((b) => b.id === selected) ?? visible[0] ?? null;
  const index = current ? visible.indexOf(current) : -1;

  useEffect(() => {
    let dead = false;
    void Promise.all([import("@/lib/three/ShelfScene"), ensureFonts()]).then(([mod]) => {
      if (dead || !host.current) return;
      try {
        shelf.current = new mod.ShelfScene(
          host.current,
          (id) => setSelected(id),
          (id) => router.push(readerPath(id)),
        );
        setReady(true);
      } catch {
        setListView(true);
        setError("3D недоступно в этом браузере (нужен WebGL).");
      }
    });
    return () => {
      dead = true;
      shelf.current?.dispose();
      shelf.current = null;
    };
  }, [router]);

  useEffect(() => {
    if (ready) shelf.current?.setBooks(visible, current?.id ?? null);
  }, [ready, visible, current?.id]);

  useEffect(() => shelf.current?.setLamp(lamp), [lamp, ready]);

  const open = useCallback(
    (id: string) => {
      setOpening(true);
      if (!listView && id === current?.id && shelf.current) shelf.current.openSelected();
      else router.push(readerPath(id));
    },
    [listView, current?.id, router],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (panel || (e.target as HTMLElement).tagName === "INPUT" || !visible.length) return;
      if (e.key === "ArrowRight") setSelected(visible[Math.min(index + 1, visible.length - 1)].id);
      if (e.key === "ArrowLeft") setSelected(visible[Math.max(index - 1, 0)].id);
      if (e.key === "Enter" && current) open(current.id);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [visible, index, current, panel, open]);

  const addFile = useCallback(
    async (file: File) => {
      setError("");
      const format = file.name.match(/\.(pdf|epub|fb2|txt|cbz)$/i)?.[1].toLowerCase() ?? (file.type === "application/pdf" ? "pdf" : null);
      if (!format) return setError(tr("Поддерживаются PDF, EPUB, FB2, TXT и CBZ."));
      if (file.size > MAX_FILE_SIZE) return setError(tr("Файл больше 120 МБ."));
      const name = file.name.replace(/\.(pdf|epub|fb2|txt|cbz)$/i, "").replace(/_+/g, " ");
      setUpload({ name, p: 0 });
      try {
        const doc = await openBook(new Uint8Array(await file.arrayBuffer()), format);
        const pageCount = doc.numPages;
        await doc.pdf?.loadingTask.destroy();
        const meta = doc.title;
        const title = meta && meta.length > 2 && !/\\\d{3}|^microsoft|^untitled|\.(docx?|pdf|indd)$/i.test(meta) ? meta : name;
        const color = COVER_COLORS[hashString(title) % COVER_COLORS.length];
        const book = await uploadBook(file, { title, author: doc.author ?? "", pageCount, color }, (p) =>
          setUpload({ name: title, p }),
        );
        await refresh();
        setSort("added");
        setSelected(book.id);
        setQuery(null);
      } catch (e) {
        const msg = (e as Error).message;
        setError(/password/i.test(msg) ? tr("PDF защищён паролем — снимите защиту и попробуйте снова.") : tr("Не удалось добавить книгу: {0}", tr(msg)));
      } finally {
        setUpload(null);
      }
    },
    [refresh, tr],
  );

  const addDemo = async () => {
    setUpload({ name: tr("Демо-книга"), p: 0 });
    try {
      const res = await fetch(basePath + (language === "en" ? "/demo-en.pdf" : "/demo.pdf"));
      if (!res.ok) throw new Error("demo");
      await addFile(new File([await res.blob()], tr("Искусство медленного чтения.pdf"), { type: "application/pdf" }));
    } catch {
      setError(tr("Не удалось загрузить демо-книгу."));
      setUpload(null);
    }
  };

  const saveEdit = async (form: FormData) => {
    if (!current) return;
    await patchBook(current.id, {
      title: form.get("title"),
      author: form.get("author"),
      color: form.get("color"),
    }).catch((e) => setError((e as Error).message));
    setPanel(null);
    await refresh();
  };

  const empty = books !== null && books.length === 0;
  const next = index >= 0 ? visible[index + 1] : undefined;

  return (
    <main
      className="library-room relative isolate flex h-dvh flex-col overflow-hidden bg-black"
      style={{ "--room-image": 'url("' + basePath + '/library.png")' } as React.CSSProperties}
      data-lit={lamp}
      data-dim={listView || empty}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        if (f) void addFile(f);
      }}
    >
      <header className="library-tools relative z-20 flex items-center justify-between gap-1 p-2 sm:p-3">
        <div className="flex items-center gap-1">
          <button className="icon-btn" data-on={listView} onClick={() => setListView((v) => !v)} aria-label={tr("Список")} title={tr("Список")}>
            <List size={20} />
          </button>
          <button className="icon-btn" onClick={() => setQuery((q) => (q === null ? "" : null))} aria-label={tr("Поиск")} title={tr("Поиск")}>
            <Search size={20} />
          </button>
          <div className="relative">
            <button className="icon-btn" onClick={() => setSortOpen((v) => !v)} aria-label={tr("Сортировка")} title={tr("Сортировка")}>
              <ArrowUpDown size={20} />
            </button>
            {sortOpen && (
              <div className="glass rise absolute left-0 top-12 w-56 rounded-2xl p-1">
                {Object.entries(SORTS).map(([k, label]) => (
                  <button
                    key={k}
                    className={`block w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-white/10 ${sort === k ? "text-[#f3d99a]" : ""}`}
                    onClick={() => {
                      setSort(k as keyof typeof SORTS);
                      setSortOpen(false);
                    }}
                  >
                    {tr(label)}
                  </button>
                ))}
              </div>
            )}
          </div>
          {query !== null && (
            <input
              autoFocus
              className="field slidein absolute inset-x-3 top-full !w-[calc(100%-24px)] !rounded-full !py-2 text-sm md:static md:!w-64"
              placeholder={tr("Название или автор")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery(null)}
            />
          )}
        </div>
        <LanguageSwitch compact />
        <div className="flex items-center gap-1">
          <button className="icon-btn" onClick={() => setPanel("info")} aria-label={tr("О приложении")} title={tr("О приложении")}>
            <Info size={20} />
          </button>
          <button className="icon-btn" data-on={lamp} onClick={() => setLamp((v) => !v)} aria-label={tr("Лампа")} title={tr("Лампа")}>
            <Lamp size={20} />
          </button>
          <button className="icon-btn" onClick={() => fileInput.current?.click()} aria-label={tr("Добавить книгу")} title={tr("Добавить книгу")}>
            <Plus size={22} />
          </button>
          <button className="icon-btn" data-on={cloud} onClick={() => setPanel("sync")} aria-label={tr("Синхронизация")} title={cloud ? tr("Облачная библиотека подключена") : tr("Синхронизация")}>
            <MonitorSmartphone size={20} />
          </button>
        </div>
      </header>

      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.epub,.fb2,.txt,.cbz,application/pdf,application/epub+zip,text/plain,application/vnd.comicbook+zip"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void addFile(f);
        }}
      />

      {!listView && current && (
        <div
          key={current.id}
          className={`rise pointer-events-none relative z-10 shrink-0 px-4 text-center transition-opacity duration-500 ${opening ? "!opacity-0" : ""}`}
        >
          <h1 className="mx-auto line-clamp-2 max-w-5xl font-['Playfair_Display'] text-3xl font-medium leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            {current.title}
          </h1>
          <p className="mt-2 text-sm text-white/45">
            {[current.author, tr("{0} стр.", current.pageCount), progress(current) ? tr("прочитано {0}%", progress(current)) : tr("новая")]
              .filter(Boolean)
              .join("  ·  ")}
          </p>
          {next && (
            <span className="absolute -right-4 top-2 hidden max-w-[14vw] overflow-hidden whitespace-nowrap font-['Playfair_Display'] text-3xl italic text-white/20 [mask-image:linear-gradient(90deg,#000,transparent)] xl:block">
              {next.title}
            </span>
          )}
        </div>
      )}

      <div ref={host} className={`shelf-stage min-h-0 flex-1 ${listView || empty ? "invisible absolute inset-0" : ""}`} />

      {listView && !empty && (
        <ul className="thin-scroll mx-auto w-full max-w-3xl flex-1 space-y-2 overflow-y-auto px-4 pb-8">
          {visible.map((b, i) => (
            <li key={b.id} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
              <button
                className="flex w-full cursor-pointer items-center gap-4 rounded-2xl border border-white/10 p-3 text-left hover:bg-white/5"
                onClick={() => open(b.id)}
              >
                <span className="h-16 w-11 flex-none rounded-r-md border-l-4 border-black/40 shadow-lg" style={{ background: b.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-['Playfair_Display'] text-lg">{b.title}</span>
                  <span className="block truncate text-sm text-white/45">
                    {[b.author, tr("{0} стр.", b.pageCount)].filter(Boolean).join(" · ")}
                  </span>
                  <span className="mt-2 block h-1 rounded-full bg-white/10">
                    <span className="block h-full rounded-full bg-[#c4a362]" style={{ width: `${progress(b)}%` }} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {empty && (
        <section className="rise flex flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
          <p className="mb-5 text-sm font-medium uppercase tracking-[0.32em] text-[#e3c990]">Bookworm</p>
          <h1 className="max-w-3xl font-['Playfair_Display'] text-4xl leading-tight sm:text-6xl">
            {tr("Ваша книга в 3D")}
          </h1>
          <p className="mt-5 max-w-xl text-white/55">
            {tr("Перетащите сюда PDF, EPUB, FB2, TXT или CBZ либо выберите файл на устройстве.")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button className="btn-gold" onClick={() => fileInput.current?.click()}>
              {tr("Выбрать книгу")}
            </button>
            <button className="btn-ghost" onClick={addDemo}>
              {tr("Поставить на полку демо-книгу")}
            </button>
          </div>
          {cloud ? <p className="mt-6 text-sm text-white/60">{tr("Облачная библиотека подключена")}</p> :
          <button className="mt-6 cursor-pointer text-sm text-white/40 underline underline-offset-4" onClick={() => setPanel("sync")}>
            {isStatic ? tr("Синхронизация между устройствами") : tr("У меня уже есть код библиотеки")}
          </button>}
        </section>
      )}

      {!listView && !empty && books !== null && !current && <p className="pb-10 text-center text-white/45">{tr("Ничего не найдено")}</p>}
      {books === null && <p className="absolute inset-x-0 top-1/2 animate-pulse text-center text-white/40">{tr("Зажигаем лампу…")}</p>}

      {!listView && current && (
        <footer
          className={`relative z-10 flex items-center justify-center gap-2 p-4 transition-opacity ${opening ? "opacity-0" : ""}`}
        >
          <button className="icon-btn" onClick={() => setPanel("edit")} aria-label={tr("Изменить обложку и название")} title={tr("Изменить")}>
            <Pencil size={18} />
          </button>
          <button className="btn-gold flex items-center gap-2" onClick={() => open(current.id)}>
            <BookOpen size={18} /> {current.lastOpenedAt ? tr("Продолжить чтение") : tr("Открыть книгу")}
          </button>
          <button className="icon-btn" onClick={() => setPanel("delete")} aria-label={tr("Удалить")} title={tr("Удалить")}>
            <Trash2 size={18} />
          </button>
        </footer>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#c4a362] bg-black/70 font-['Playfair_Display'] text-3xl">
          {tr("Отпустите — переплетём")}
        </div>
      )}

      {upload && (
        <div className="glass rise fixed bottom-6 left-1/2 z-40 w-[min(360px,90vw)] -translate-x-1/2 rounded-2xl p-4">
          <p className="truncate text-sm">{tr("Переплетаем «{0}»…", upload.name)}</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#d8bc7a] transition-all duration-500"
              style={{ width: `${Math.max(6, upload.p * 100)}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="glass rise fixed left-1/2 top-16 z-40 flex w-[min(440px,92vw)] -translate-x-1/2 items-center gap-2 rounded-2xl py-2 pl-4 pr-2 text-sm text-red-200">
          <span className="flex-1">{tr(error)}</span>
          <button className="icon-btn" onClick={() => setError("")} aria-label={tr("Закрыть")}>
            <X size={16} />
          </button>
        </div>
      )}

      {panel === "sync" && (isStatic ? <CloudDialog incoming={incoming} onClose={() => {
        if (cloud !== !!cloudCode()) location.reload();
        else { setPanel(null); setIncoming(""); void refresh(); }
      }} /> : <SyncDialog onClose={() => setPanel(null)} />)}
      {panel === "info" && (
        <Modal title="Bookworm" onClose={() => setPanel(null)}>
          <ul className="space-y-2 text-sm text-white/70">
            <li>{tr("← → или свайп — выбрать книгу, Enter или клик — открыть.")}</li>
            <li>{tr("Перетащите PDF, EPUB, FB2, TXT или CBZ в окно (до 120 МБ).")}</li>
            <li>{tr("Внутри: тяните страницу за край, выделяйте текст, рисуйте, ставьте закладки и заметки.")}</li>
            <li>{tr("Значок устройств вверху — синхронизация по коду библиотеки.")}</li>
          </ul>
        </Modal>
      )}
      {panel === "edit" && current && (
        <Modal title={tr("Переплёт")} onClose={() => setPanel(null)}>
          <form action={saveEdit} className="space-y-3">
            <input name="title" className="field" defaultValue={current.title} placeholder={tr("Название")} required maxLength={240} />
            <input name="author" className="field" defaultValue={current.author} placeholder={tr("Автор")} maxLength={120} />
            <fieldset className="flex flex-wrap gap-2 py-2">
              {COVER_COLORS.map((c) => (
                <label key={c} className="cursor-pointer">
                  <input type="radio" aria-label={tr("Цвет") + " " + c} name="color" value={c} defaultChecked={c === current.color} className="peer sr-only" />
                  <span
                    className="block h-9 w-9 rounded-full border-2 border-transparent peer-checked:border-[#f3d99a] peer-focus-visible:border-white"
                    style={{ background: c }}
                  />
                </label>
              ))}
            </fieldset>
            <button className="btn-gold w-full">{tr("Сохранить")}</button>
          </form>
        </Modal>
      )}
      {panel === "delete" && current && (
        <Modal title={tr("Убрать с полки?")} onClose={() => setPanel(null)}>
          <p className="mb-5 text-sm text-white/65">
            {tr("«{0}» будет удалена вместе с закладками и заметками {1}.", current.title, isStatic && !cloud ? tr("в этом браузере") : tr("на всех устройствах"))}
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setPanel(null)}>
              {tr("Оставить")}
            </button>
            <button
              className="cursor-pointer rounded-full bg-red-800 px-5 py-2 font-bold"
              onClick={async () => {
                setPanel(null);
                await deleteBook(current.id).catch((e) => setError((e as Error).message));
                await refresh();
              }}
            >
              {tr("Удалить")}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
