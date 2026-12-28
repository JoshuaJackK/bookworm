"use client";

import { useState } from "react";
import { useLanguage } from "@/lib/client/i18n";
import { migrateLibrary, removeLegacyFiles } from "@/lib/client/migration";
import type { BookMeta } from "@/lib/types";

export default function LegacyFiles() {
  const { tr } = useLanguage();
  const [verified, setVerified] = useState<BookMeta[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function run(remove: boolean) {
    if (remove && !confirm(tr("Удалить прежние файлы из облака? Они проверены на этом устройстве. Сохраните резервную копию перед удалением."))) return;
    if (!remove) setVerified([]);
    setBusy(true);
    setStatus(tr("Подготовка…"));
    try {
      if (remove) {
        await removeLegacyFiles(verified);
        setVerified([]);
        setStatus(tr("Прежние файлы удалены из облака."));
      } else {
        const books = await migrateLibrary("legacy", p => setStatus(Math.round(p * 100) + "%"));
        setVerified(books);
        setStatus(books.length ? tr("Файлы на устройстве проверены по SHA-256. Книг: {0}.", books.length)
          : tr("Прежних файлов в облаке нет."));
      }
    } catch { setStatus(tr("Не удалось завершить операцию. Проверьте файл и подключение.")); }
    finally { setBusy(false); }
  }
  return <details className="mt-4 border-t border-white/15 pt-3 text-sm text-white/75">
    <summary className="cursor-pointer">{tr("Книги из прежней версии")}</summary>
    <p className="my-2">{tr("Скачайте ранее загруженные файлы на это устройство. После проверки вы сможете удалить их из облака.")}</p>
    <button className="btn-ghost" disabled={busy} onClick={() => run(false)}>{tr("Перенести на устройство")}</button>
    <p className="mt-2 text-[#ebd4a1]" role="status">{status}</p>
    {!!verified.length && <>
      <p className="mt-2">{tr("Копии всё ещё в облаке. Сохраните резервную копию библиотеки, затем нажмите «Удалить проверенные файлы из облака».")}</p>
      <button className="mt-2 cursor-pointer text-red-200 underline" disabled={busy}
        onClick={() => run(true)}>{tr("Удалить проверенные файлы из облака")}</button>
    </>}
  </details>;
}
