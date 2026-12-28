"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Settings, localSettings, sanitize, saveLocalSettings } from "./settings";

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(notify: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

/** Настройки хранятся локально. */
export function useSettings(id: string) {
  const key = "bookworm.preferences." + id;
  const [overrides, setOverrides] = useState<Partial<Settings>>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "{}"); }
    catch { return {}; }
  });
  const [defaults, setSettings] = useState<Settings>(localSettings);
  const update = useCallback((patch: Partial<Settings>) => {
    const { sound, audioEnabled, mix, toolSound, haptics, ambience, volume, ...reading } = patch;
    if (Object.keys(reading).length) {
      const next = { ...overrides, ...reading };
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Session only */ }
      setOverrides(next);
    }
    const global = Object.fromEntries(Object.entries({ sound, audioEnabled, mix, toolSound, haptics, ambience, volume })
      .filter(([, value]) => value !== undefined));
    if (!Object.keys(global).length) return;
    setSettings((prev) => {
      const next = { ...prev, ...global };
      saveLocalSettings(next);
      return next;
    });
  }, [key, overrides]);

  const reducedMotion = useSyncExternalStore(subscribeMotion, () => window.matchMedia(motionQuery).matches, () => false);
  const settings = useMemo(() => {
    const result = sanitize({ ...defaults, ...overrides });
    result.reducedMotion ??= reducedMotion;
    return result;
  }, [defaults, overrides, reducedMotion]);
  return [settings, update] as const;
}
