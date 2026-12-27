"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadSettings, storeSettings } from "./api";
import { Settings, localSettings, sanitize, saveLocalSettings } from "./settings";

/** Настройки хранятся локально и синхронизируются с библиотекой на сервере. */
export function useSettings(id: string) {
  const key = "bookworm.preferences." + id;
  const [overrides, setOverrides] = useState<Partial<Settings>>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "{}"); }
    catch { return {}; }
  });
  const [defaults, setSettings] = useState<Settings>(localSettings);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);

  useEffect(() => {
    loadSettings()
      .then((remote) => {
        if (remote && !touched.current) {
          const s = sanitize(remote);
          setSettings(s);
          saveLocalSettings(s);
        }
      })
      .catch(() => {});
  }, []);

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
    touched.current = true;
    setSettings((prev) => {
      const next = { ...prev, ...global };
      saveLocalSettings(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => storeSettings(next).catch(() => {}), 700);
      return next;
    });
  }, [key, overrides]);

  const settings = useMemo(() => sanitize({ ...defaults, ...overrides }), [defaults, overrides]);
  return [settings, update] as const;
}
