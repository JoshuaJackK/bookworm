"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { rotateSyncCode, rotationStatus } from "@/lib/client/rotation";
import { isStatic } from "@/lib/client/api";

export function RotateCode({ code, busy, setBusy, changed }: {
  code: string; busy: boolean; setBusy: (value: boolean) => void; changed: (next: string) => void;
}) {
  const { tr } = useLanguage();
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<Awaited<ReturnType<typeof rotationStatus>>>();
  useEffect(() => {
    let active = true;
    void rotationStatus(code).then(value => { if (active) setState(value); }).catch(() => {});
    return () => { active = false; };
  }, [code]);

  async function rotate() {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus(tr("Сохраняем данные чтения…"));
    try {
      const next = await rotateSyncCode(code, (n, count) => setStatus(tr("Перенос данных чтения: {0} из {1}", n, count)));
      changed(next);
      setState(undefined);
      setConfirm(false);
      setStatus(tr("Код и ссылка заменены. Сохраните новый код и подключите остальные устройства заново."));
    } catch (e) {
      setStatus("");
      const message = (e as Error).message;
      setError(/^[А-Я]/.test(message) ? tr(message) :
        tr("Смена кода не завершена. Проверьте подключение и повторите попытку в этом браузере."));
    } finally { setBusy(false); }
  }

  if (state === "retired") return <p role="alert" className="text-amber-200">{tr("Код отозван. Подключитесь с новым кодом.")}</p>;
  return <div className="space-y-2 border-t border-white/10 pt-3 text-sm">
    {state === "pending" && !busy && <p className="text-amber-200">
      {tr("Смена кода была прервана. Повторите её в этом браузере, чтобы завершить перенос.")}
    </p>}
    {confirm ? <>
      <p>{tr("Старые код и ссылка перестанут работать. Пометки, история и прогресс сохранятся. Сначала синхронизируйте правки на всех устройствах.")}</p>
      {isStatic && <p className="text-white/65">{tr("Не закрывайте вкладку во время переноса. Файлы из прежней облачной библиотеки будут скачаны на это устройство.")}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className="btn-gold disabled:opacity-60" onClick={rotate}>
          {tr("Подтвердить смену")}
        </button>
        <button disabled={busy} className="btn-ghost" onClick={() => { setConfirm(false); setError(""); }}>
          {tr(error || state === "pending" ? "Закрыть" : "Отмена")}
        </button>
      </div>
    </> : <button disabled={busy} className="flex cursor-pointer items-center gap-2 underline underline-offset-4"
      onClick={() => { setConfirm(true); setStatus(""); }}>
      <RefreshCw size={15} />{tr("Сменить код и ссылку")}
    </button>}
    {status && <p role="status" className="text-[#f3d99a]">{status}</p>}
    {error && <p role="alert" className="text-red-200">{error}</p>}
  </div>;
}
