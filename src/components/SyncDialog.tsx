"use client";

import { serviceMessage, useLanguage } from "@/lib/client/i18n";
import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { formatKey, libraryKey, normalizeKey } from "@/lib/client/api";
import { connectServerKey } from "@/lib/client/rotation";
import { RotateCode } from "./RotateCode";
import LegacyFiles from "./LegacyFiles";
import Modal from "./Modal";

export type SyncDialogProps = {
  input: string;
  setInput: (value: string) => void;
  onClose: () => void;
};

export default function SyncDialog({ input, setInput, onClose }: SyncDialogProps) {
  const { tr } = useLanguage();
  const [key, setKey] = useState(libraryKey);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setError(tr("Не удалось скопировать — выделите код вручную."));
    }
  };

  const connect = async () => {
    if (busy) return;
    const k = normalizeKey(input);
    if (!k) return setError(tr("Код состоит из 16 букв и цифр."));
    setBusy(true);
    try {
      await connectServerKey(k);
      window.location.reload();
    } catch (e) {
      setError(serviceMessage(e, "Не удалось завершить синхронизацию. Проверьте сеть и повторите попытку."));
      setBusy(false);
    }
  };

  return (
    <Modal title={tr("Синхронизация")} onClose={() => { if (!busy) onClose(); }}>
      <fieldset className="min-w-0" disabled={busy}>
      <p className="text-sm leading-relaxed text-white/65">
        {tr("Файлы и названия книг остаются на устройстве. Синхронизируются только SHA-256 файла, пометки, закладки и прогресс. На другом устройстве подключите тот же код и добавьте тот же файл. Имя файла может отличаться.")}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-white/65">
        {tr("Коллекции, серии, жанры и теги хранятся на этом устройстве. Для переноса используйте «Копию библиотеки».")}
      </p>
      <div className="my-4 select-all rounded-2xl border border-[#c4a362]/40 bg-black/40 py-4 text-center font-mono text-lg tracking-widest text-[#f3d99a]">
        {formatKey(key)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost flex items-center gap-2 text-sm" onClick={() => copy("code", formatKey(key))}>
          {copied === "code" ? <Check size={16} /> : <Copy size={16} />} {tr("Копировать код")}
        </button>
        <button
          className="btn-ghost flex items-center gap-2 text-sm"
          onClick={() => copy("link", `${window.location.origin}/#sync=${key}`)}
        >
          {copied === "link" ? <Check size={16} /> : <Link2 size={16} />} {tr("Ссылка для устройства")}
        </button>
      </div>
      <div className="mt-4">
        <RotateCode code={key} busy={busy} setBusy={setBusy} changed={next => {
          setKey(next);
          setCopied("");
          setInput("");
          setError("");
        }} />
      </div>
      <LegacyFiles />
      <div className="mt-6 border-t border-white/10 pt-5">
        <label className="mb-2 block text-sm text-white/65">{tr("Подключить другую библиотеку")}</label>
        <div className="flex gap-2">
          <input
            className="field font-mono"
            placeholder="XXXX-XXXX-XXXX-XXXX"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && connect()}
          />
          <button className="btn-gold" onClick={connect}>
            {tr("Войти")}
          </button>
        </div>
        <p className="mt-2 text-xs text-white/40">{tr("Код и ссылка дают доступ к пометкам и прогрессу. Храните их в тайне. Восстановить утраченный код нельзя.")}</p>
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
      </div>
      </fieldset>
    </Modal>
  );
}
