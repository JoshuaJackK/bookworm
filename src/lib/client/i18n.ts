"use client";

import { useSyncExternalStore } from "react";
import english from "./english.json";

export type Language = "ru" | "en";
export const DEFAULT_LANGUAGE: Language = "en";
const preference = "bookworm.language";
const event = "bookworm:language";
let fallback: Language | undefined;

function current(): Language {
  if (typeof window === "undefined") return DEFAULT_LANGUAGE;
  if (fallback) return fallback;
  try { return localStorage.getItem(preference) === "ru" ? "ru" : DEFAULT_LANGUAGE; }
  catch { return DEFAULT_LANGUAGE; }
}
export function setLanguage(language: Language) {
  try { localStorage.setItem(preference, language); fallback = undefined; }
  catch { fallback = language; }
  window.dispatchEvent(new Event(event));
}
function subscribe(listener: () => void) {
  window.addEventListener(event, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", listener);
  };
}
const dictionary: Record<string,string> = english;
function translator(language: Language) {
  return (text: string, ...values: (string | number)[]) => {
    const template = language === "en" && Object.hasOwn(dictionary, text) ? dictionary[text] : text;
    if (!values.length) return template;
    if (language === "en" && text === "{0} стр." && values[0] === 1) return "1 page";
    return template.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)]));
  };
}
const translators = { en: translator("en"), ru: translator("ru") };
export const translate = (text: string, ...args: (string | number)[]) => translators[current()](text, ...args);
export function useLanguage() {
  const language = useSyncExternalStore(subscribe, current, () => DEFAULT_LANGUAGE);
  return { language, tr: translators[language] };
}
