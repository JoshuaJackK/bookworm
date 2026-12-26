"use client";

import { useLanguage } from "@/lib/client/i18n";
import { useState } from "react";
import { basePath, cloudCode, switchLibrary } from "@/lib/client/api";
import Modal from "./Modal";

export default function CloudDialog({ onClose, incoming }: { onClose: () => void; incoming: string }) {
  const { tr } = useLanguage();
  const [code, setCode] = useState(cloudCode);
  const [input, setInput] = useState(incoming);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [migrate, setMigrate] = useState(false);
  const [reveal, setReveal] = useState(false);

  async function run(action: "create" | "connect" | "import") {
    setBusy(true);
    setStatus(tr("Подключение…"));
    try {
      const cloud = await import("@/lib/client/vault");
      const key = action === "create" ? cloud.newCode() : action === "connect" ? cloud.normalize(input) : code!;
      const vault = await cloud.connectVault(key, action === "create");
      if (action === "create") {
        localStorage.setItem("bookworm.cloud.v1", key);
        setCode(key);
        setReveal(true);
      }
      let count = 0;
      if (action === "import" || migrate) {
        count = await vault.importLocal(p => setStatus(tr("Перенос книг · ") + Math.round(p * 100) + "%"));
      }
      if (action === "connect") return switchLibrary(key);
      setStatus(action === "import" ? tr("Добавлено книг — ") + count : tr("Библиотека создана. Сохраните код в надёжном месте."));
    } catch (e) {
      setStatus(e instanceof Error && /^[А-Я]/.test(e.message) ? tr(e.message) : tr("Не удалось завершить синхронизацию. Проверьте сеть и повторите попытку."));
    } finally { setBusy(false); }
  }

  async function copy(link: boolean) {
    try {
      await navigator.clipboard.writeText(link ? location.origin + basePath + "/#sync=" + code : code!);
      setStatus(link ? tr("Личная ссылка скопирована") : tr("Код скопирован"));
    } catch { setReveal(true); setStatus(tr("Скопируйте код вручную.")); }
  }

  return <Modal title={tr("Синхронизация")} onClose={() => { if (!busy) onClose(); }}>
    <div className="space-y-4 text-sm leading-relaxed text-white/75">
      <p>{tr("Книги, место чтения, закладки и пометки хранятся в Firebase в зашифрованном виде. Для работы с облачной библиотекой нужен интернет.")}</p>
      <p className="text-[#f3d99a]">{tr("Код и ссылка дают полный доступ к библиотеке, включая удаление книг. Передавайте их только на свои устройства. Восстановить утраченный код нельзя.")}</p>
      <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
        {code ? <>
          <p className="text-emerald-300">{tr("Облачная библиотека подключена")}</p>
          <button className="cursor-pointer underline" onClick={() => setReveal(!reveal)}>{reveal ? tr("Скрыть код") : tr("Показать код")}</button>
          {reveal && <div className="select-all break-all rounded-xl bg-black/35 p-3 font-mono text-white">{code.match(/.{1,8}/g)?.join("-")}</div>}
          <div className="flex flex-wrap gap-2">
            <button className="btn-gold" onClick={() => copy(false)}>{tr("Копировать код")}</button>
            <button className="btn-ghost" onClick={() => copy(true)}>{tr("Личная ссылка")}</button>
          </div>
          <button className="btn-ghost w-full" onClick={() => run("import")}>{tr("Добавить местные книги в облако")}</button>
          <p>{tr("Скопируются отсутствующие книги вместе с прогрессом и пометками. Исходные файлы останутся в этом браузере.")}</p>
          <button className="cursor-pointer underline" onClick={() => {
            if (confirm(tr("Код сохранён? Чтобы вернуться в облачную библиотеку, его нужно будет ввести снова."))) switchLibrary();
          }}>{tr("Отключить это устройство")}</button>
        </> : <>
          <label className="flex items-start gap-3"><input className="mt-1" type="checkbox" checked={migrate} onChange={e => setMigrate(e.target.checked)}/>
            {tr("Скопировать в облако книги и пометки из этого браузера. Местные копии сохранятся.")}</label>
          <button className="btn-gold w-full" onClick={() => run("create")}>{tr("Создать облачную библиотеку")}</button>
        </>}
        {(!code || incoming) && <div className="space-y-2 border-t border-white/15 pt-4">
          <label htmlFor="library-code">{tr("Код с другого устройства")}</label>
          <input type="password" id="library-code" autoComplete="off" className="field w-full" value={input} placeholder={tr("Вставьте секретный код")} onChange={e => setInput(e.target.value)}/>
          <button disabled={!input} className="btn-ghost w-full" onClick={() => {
            if (!code || confirm(tr("Переключиться на другую библиотеку? Сохраните текущий код перед переключением."))) void run("connect");
          }}>{tr("Подключить библиотеку")}</button>
        </div>}
      </fieldset>
      <p role="status" className="text-[#f3d99a]">{status}</p>
    </div>
  </Modal>;
}
