"use client";

import { useEffect, useSyncExternalStore } from "react";
import { isLanguage, preferredLanguage, translations, type Language } from "./messages";

const key = "ikahive.ui.language.v1";
const listeners = new Set<() => void>();
let manual: Language | undefined;

function readLanguage(): Language {
  if (manual) return manual;
  try {
    const saved = localStorage.getItem(key);
    if (saved === "ja") {
      localStorage.setItem(key, "ko");
      return "ko";
    }
    if (isLanguage(saved)) return saved;
  } catch { /* Storage may be blocked. The session still works. */ }
  return preferredLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

function notify() {
  listeners.forEach(update => update());
}

function externalChange(event: Event) {
  if (event instanceof StorageEvent) {
    if (event.key !== key && event.key !== null) return;
    manual = undefined;
  }
  notify();
}

function subscribe(update: () => void) {
  listeners.add(update);
  if (listeners.size === 1) {
    window.addEventListener("storage", externalChange);
    window.addEventListener("languagechange", externalChange);
  }
  return () => {
    listeners.delete(update);
    if (!listeners.size) {
      window.removeEventListener("storage", externalChange);
      window.removeEventListener("languagechange", externalChange);
    }
  };
}

function choose(language: string) {
  if (!isLanguage(language)) return;
  manual = language;
  try { localStorage.setItem(key, language); } catch { /* session only */ }
  notify();
}

const serverLanguage = (): Language => "ko";
export function useLanguage() {
  return useSyncExternalStore(subscribe, readLanguage, serverLanguage);
}

export function useText() {
  return translations[useLanguage()];
}

export function LocalText({ text }: { text: string }) {
  const ui = useText();
  return <>{ui(text)}</>;
}

export function LanguagePicker() {
  const language = useLanguage();
  const label = translations[language]("언어");
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return (
    <label className="ikh-language" title={label}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18M5 6.5Q12 10 19 6.5M5 17.5Q12 14 19 17.5" />
      </svg>
      <select aria-label={label} value={language} onChange={event => choose(event.currentTarget.value)}>
        <option lang="ko" value="ko">한국어</option>
        <option lang="en" value="en">English</option>
      </select>
    </label>
  );
}
