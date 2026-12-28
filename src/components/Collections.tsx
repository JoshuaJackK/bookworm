"use client";

import { useMemo, useState } from "react";
import { useLanguage } from "@/lib/client/i18n";
import { changeGroup, facets, fields, keyOf, labels, matches, volume, type Field, type Filters } from "@/lib/client/classification";
import { moveBooks } from "@/lib/client/shelves";
import { patchBook } from "@/lib/client/api";
import type { BookMeta } from "@/lib/types";
import Modal from "./Modal";

const names = { collections: "Коллекции", series: "Серии", genres: "Жанры", tags: "Теги" };
const byField = (books: BookMeta[], language: string) =>
  new Map(fields.map(f => [f, facets(books, f, language)]));

export function CollectionFilters({ books, current, apply, organize }: {
  books: BookMeta[]; current: Filters; apply: (filters: Filters) => void; organize: (ids: string[]) => void;
}) {
  const { tr, language } = useLanguage();
  const [filters, setFilters] = useState(current);
  const options = useMemo(() => byField(books, language), [books, language]);
  const found = books.filter(b => matches(b, filters, ""));
  return <div className="space-y-3 text-sm">
    {fields.map(f => <label key={f} className="block">
      <span className="mb-1 block text-[#ebd4a1]">{tr(names[f])}</span>
      <select className="field" aria-label={tr(names[f])} value={filters[f] ?? ""} onChange={e => setFilters({ ...filters, [f]: e.target.value })}>
        <option value="">{tr("Все")}</option>
        {filters[f] && !options.get(f)!.some(v => v.name === filters[f]) && <option>{filters[f]}</option>}
        {options.get(f)!.map(({ name, count }) => <option key={name} value={name}>{name} · {count}</option>)}
      </select>
    </label>)}
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <button className="btn-ghost" onClick={() => apply({})}>{tr("Сбросить")}</button>
      <button className="btn-gold" onClick={() => apply(filters)}>{tr("Показать книги")} · {found.length}</button>
    </div>
    <button disabled={!found.length} className="w-full cursor-pointer py-1 text-center text-[#ebd4a1] disabled:opacity-50"
      onClick={() => organize(found.map(b => b.id))}>{tr("Изменить группу книг")} · {found.length}</button>
    <p className="text-xs text-white/65">{tr("Создавайте коллекции и теги при редактировании книги или группы книг.")}</p>
  </div>;
}

export function editDetails(form: FormData) {
  const value = (f: string) => String(form.get(f) ?? "").trim();
  const series = value("series");
  return { series, seriesIndex: series ? volume(value("seriesIndex")) : null,
    collections: labels([value("collections")]), genres: labels([value("genres")]), tags: labels([value("tags")]) };
}

export function EditClassification({ book, books }: { book: BookMeta; books: BookMeta[] }) {
  const { tr, language } = useLanguage();
  const options = useMemo(() => byField(books, language), [books, language]);
  return <div className="space-y-2 text-sm">
    {fields.map(f => <div className="flex items-end gap-2" key={f}>
      <label className="min-w-0 flex-1 text-[#ebd4a1]">{tr(f === "series" ? "Серия" : names[f])}
        <input className="field mt-1 text-white" name={f} list={f + "-options"}
          defaultValue={f === "series" ? book.series : book[f]?.join(", ")} />
        <datalist id={f + "-options"}>{options.get(f)!.map(v => <option key={v.name}>{v.name}</option>)}</datalist>
      </label>
      {f === "series" && <label className="w-24 text-[#ebd4a1]">{tr("Номер")}
        <input className="field mt-1 text-white" name="seriesIndex" type="number" step="any" defaultValue={book.seriesIndex ?? ""} />
      </label>}
    </div>)}
    <p className="text-xs text-white/65">{tr("Коллекции, жанры и теги разделяйте запятыми.")}</p>
  </div>;
}

export function BulkClassification({ ids, books, close, refresh }: {
  ids: string[]; books: BookMeta[]; close: (done: boolean) => void; refresh: () => Promise<void>;
}) {
  const { tr, language } = useLanguage();
  const [field, setField] = useState<Field>("collections");
  const [remove, setRemove] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>();
  const options = useMemo(() => facets(books, field, language), [books, field, language]);
  const name = options.find(v => keyOf(v.name) === keyOf(value))?.name ?? value.trim();
  async function save() {
    setBusy(true);
    const byId = new Map(books.map(b => [b.id, b]));
    const errors = await moveBooks(failed ?? ids, async id => {
      const book = byId.get(id);
      if (book) await patchBook(id, { ...changeGroup(book, field, name, remove) });
    });
    await refresh();
    setBusy(false);
    if (errors.length) setFailed(errors);
    else close(true);
  }
  return <Modal title={tr("Изменить группу книг")} onClose={() => { if (!busy) close(false); }}>
    <form onSubmit={e => { e.preventDefault(); void save(); }}>
      <fieldset className="space-y-3 text-sm" disabled={busy}>
        <p className="text-[#ebd4a1]">{tr("Выбрано книг: {0}", (failed ?? ids).length)}</p>
        <select className="field" aria-label={tr("Категория")} value={field}
          onChange={e => { setField(e.target.value as Field); setValue(""); }}>
          {fields.map(f => <option key={f} value={f}>{tr(names[f])}</option>)}
        </select>
        <select className="field" aria-label={tr("Действие")} value={remove ? "remove" : "add"}
          onChange={e => setRemove(e.target.value === "remove")}>
          <option value="add">{tr(field === "series" ? "Заменить серию" : "Добавить")}</option>
          <option value="remove">{tr("Убрать")}</option>
        </select>
        <input className="field" list="groups" placeholder={tr("Название")} required value={value}
          pattern={field === "series" ? undefined : "[^,;]+"} onChange={e => setValue(e.target.value)} />
        <datalist id="groups">{options.map(v => <option key={v.name}>{v.name}</option>)}</datalist>
        {failed && <p role="alert" className="text-red-200">{tr("Не удалось сохранить. Повторите попытку.")}</p>}
        <button className="btn-gold w-full disabled:opacity-50" disabled={!name}>{tr("Сохранить")}</button>
      </fieldset>
    </form>
  </Modal>;
}
