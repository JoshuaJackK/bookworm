"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadSettings, storeSettings } from "./api";
import { DEFAULT_SETTINGS, Settings, localSettings, sanitize, saveLocalSettings } from "./settings";

/** Настройки хранятся локально и синхронизируются с библиотекой на сервере. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);

  useEffect(() => {
    setSettings(localSettings());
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
    touched.current = true;
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveLocalSettings(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => storeSettings(next).catch(() => {}), 700);
      return next;
    });
  }, []);

  return [settings, update] as const;
}
