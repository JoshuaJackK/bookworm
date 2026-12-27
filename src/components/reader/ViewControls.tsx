"use client";

import { Eye, EyeOff, Maximize, Minimize } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/lib/client/i18n";

function subscribe(notify: () => void) {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
}

export function FullscreenButton() {
  const { tr } = useLanguage();
  const active = useSyncExternalStore(subscribe, () => !!document.fullscreenElement, () => false);
  const [error, setError] = useState(false);
  const label = active ? tr("Выйти из полноэкранного режима") : tr("Во весь экран");
  async function toggle() {
    try {
      if (active) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setError(true);
      window.setTimeout(() => setError(false), 3200);
    }
  }
  if (!document.fullscreenEnabled) return null;
  return <>
    <button className="icon-btn" onClick={toggle} aria-label={label} title={label}>
      {active ? <Minimize size={18} /> : <Maximize size={18} />}
    </button>
    {error && <span role="alert" className="glass absolute right-2 top-14 z-50 w-max rounded-xl p-3 text-sm">
      {tr("Полноэкранный режим недоступен")}
    </span>}
  </>;
}

export function PanelsButton({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  const { tr } = useLanguage();
  const label = visible ? tr("Скрыть панели (I)") : tr("Показать панели (I)");
  return <button className={visible ? "icon-btn" : "icon-btn glass absolute right-3 top-3 z-20 opacity-60 hover:opacity-100 focus:opacity-100"}
    title={label} aria-label={label} onClick={onToggle}>
    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
  </button>;
}
