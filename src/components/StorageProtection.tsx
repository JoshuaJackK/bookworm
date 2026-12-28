"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, ShieldAlert, X } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import { formatBytes, storageId } from "@/lib/client/storage";

const day = 86400000;

export function useBackupReminder() {
  const [state, setState] = useState({ key: "", last: 0, due: false });
  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const key = "bookworm.backup." + await storageId();
        const last = Number(localStorage.getItem(key)) || 0;
        const later = Number(localStorage.getItem(key + ".later")) || 0;
        if (active) setState({ key, last, due: Date.now() >= Math.max(last + 30 * day, later) });
      } catch { /* Backup remains available without date tracking. */ }
    };
    void check();
    const timer = setInterval(check, 3600000);
    window.addEventListener("storage", check);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("storage", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  function update(exported: boolean) {
    const last = exported ? Date.now() : state.last;
    setState({ ...state, last, due: false });
    if (!state.key) return;
    try {
      if (exported) {
        localStorage.setItem(state.key, String(last));
        localStorage.removeItem(state.key + ".later");
      } else localStorage.setItem(state.key + ".later", String(Date.now() + 7 * day));
    } catch { /* Keep the date for this session. */ }
  }
  return { ...state, exported: () => update(true), later: () => update(false) };
}

export function BackupReminder({ open, later }: { open: () => void; later: () => void }) {
  const { tr } = useLanguage();
  return <div className="backup-reminder glass flex items-center gap-1 rounded-2xl px-2 text-xs text-[#f3d99a]">
    <button className="flex cursor-pointer items-center gap-2 py-2 pl-1" onClick={open}>
      <ShieldAlert size={16} />{tr("Пора создать резервную копию")}
    </button>
    <button className="cursor-pointer rounded-full p-2 hover:bg-white/10" onClick={later}
      title={tr("Напомнить через неделю")} aria-label={tr("Напомнить через неделю")}><X size={15} /></button>
  </div>;
}

export function StorageProtection({ last }: { last: number }) {
  const { tr, language } = useLanguage();
  const [estimate, setEstimate] = useState<StorageEstimate>();
  const [mode, setMode] = useState<"checking" | "available" | "denied" | "enabled" | "unsupported">("checking");
  const check = useCallback(async () => {
    const storage = navigator.storage;
    try { setEstimate(await storage?.estimate?.()); } catch { setEstimate(undefined); }
    try {
      setMode(await storage?.persisted?.() ? "enabled" : typeof storage?.persist === "function" ? "available" : "unsupported");
    } catch { setMode("unsupported"); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(check, 0);
    window.addEventListener("focus", check);
    return () => { clearTimeout(timer); window.removeEventListener("focus", check); };
  }, [check]);
  async function request() {
    setMode("checking");
    try { setMode(await navigator.storage.persist() ? "enabled" : "denied"); }
    catch { setMode("denied"); }
  }
  const { usage, quota } = estimate ?? {};
  const enabled = mode === "enabled";
  const Icon = enabled ? ShieldCheck : ShieldAlert;
  return <section className="mb-3 space-y-1.5 rounded-2xl border border-[#e5ca91]/20 bg-black/20 p-3 text-xs leading-[1.4] text-white/80">
    <div className="flex items-center gap-2 text-sm font-medium text-[#ebd4a1]">
      <Icon size={17}/>{tr("Хранилище браузера")}
    </div>
    {quota != null && quota > 0 && usage != null ? <div>
      <div className="flex flex-wrap justify-between gap-x-3 tabular-nums">
        <span>{tr("Занято {0}", formatBytes(usage, language))}</span>
        <span>{tr("Доступно ≈ {0}", formatBytes(Math.max(0, quota - usage), language))}</span>
      </div>
      <progress className="mt-1 block h-1.5 w-full overflow-hidden rounded-full accent-[#ebca88]"
        aria-label={tr("Хранилище браузера")} value={Math.min(usage, quota)} max={quota} />
      {usage >= quota * .9 && <p role="alert" className="mt-1 text-orange-200">{tr("Мало места. Сохраните архив на другом устройстве.")}</p>}
    </div> : <p>{tr("Браузер не сообщил объём доступного места.")}</p>}
    <p>{enabled ? tr("Постоянное хранение включено. Очистка данных сайта вручную удалит локальные книги и правки.") :
      tr("Браузер может удалить локальные книги и правки при нехватке места. Постоянное хранение снижает риск, но не защищает от ручной очистки.")}</p>
    <div aria-live="polite">
      {mode === "unsupported" && tr("Постоянное хранение недоступно в этом браузере.")}
      {mode === "denied" && <p className="text-orange-200">{tr("Браузер не разрешил постоянное хранение.")}</p>}
      {(mode === "available" || mode === "denied") && <button type="button" className="cursor-pointer text-[#ebd4a1] underline underline-offset-4"
        onClick={request}>{tr("Запросить постоянное хранение")}</button>}
    </div>
    <p className="border-t border-white/10 pt-2">{tr("Последняя копия на этом устройстве")}
      <strong className="block text-[#ebd4a1]">{last ? new Date(last).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" }) : tr("Копий пока нет")}</strong>
    </p>
  </section>;
}
