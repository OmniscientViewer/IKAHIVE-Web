"use client";

import { useEffect, useState } from "react";
import { localTitle, needsTranslation, translateRemainder } from "./content-locales.mjs";
import { useLanguage } from "./language";
import type { Language } from "./messages";

type Session = { translate(text: string): Promise<string> };
type Pair = { sourceLanguage: "ko"; targetLanguage: "en" | "ja" };
type TranslatorAPI = {
  availability(pair: Pair): Promise<string>;
  create(pair: Pair): Promise<Session>;
};

const sessions = new Map<Language, Promise<Session>>();
const cache = new Map<string, Promise<string>>();
const modelReady = "ikahive:translator-ready";

function api() {
  return (window as Window & { Translator?: TranslatorAPI }).Translator;
}

function start(pair: Pair) {
  const current = sessions.get(pair.targetLanguage);
  if (current) return current;
  const pending = api()!.create(pair).catch(error => {
    sessions.delete(pair.targetLanguage);
    throw error;
  });
  sessions.set(pair.targetLanguage, pending);
  return pending;
}

// Only the explicit download button can start a language pack download.
export function TranslationPack() {
  const language = useLanguage();
  const [state, setState] = useState("");
  useEffect(() => {
    setState("");
    if (language === "ko" || !api()) return;
    let active = true;
    api()!.availability({sourceLanguage: "ko", targetLanguage: language})
      .then(value => { if (active && value === "downloadable") setState(language); })
      .catch(() => {});
    return () => { active = false; };
  }, [language]);
  if (language === "ko" || !state.endsWith(language)) return null;
  const busy = state.startsWith("loading");
  return <button type="button" className="text-xs underline text-sky-300" disabled={busy}
    onClick={async () => {
      setState("loading-" + language);
      try {
        await start({sourceLanguage: "ko", targetLanguage: language});
        window.dispatchEvent(new Event(modelReady));
        setState("");
      } catch { setState("retry-" + language); }
    }}>
    {busy ? "…" : language === "ja" ? "タイトル翻訳用の言語パックをダウンロード" : "Download language pack for titles"}
  </button>;
}

function translate(session: Session, language: Language, source: string) {
  const id = language + ":" + source;
  const saved = cache.get(id);
  if (saved) return saved;
  const task = session.translate(source).catch(error => { cache.delete(id); throw error; });
  if (cache.size >= 800) cache.delete(cache.keys().next().value!);
  cache.set(id, task);
  return task;
}

export function LocalizedTitle({ source, section, hashtag = false }: { source: string; section?: string; hashtag?: boolean }) {
  const language = useLanguage();
  const label = hashtag ? source : localTitle(source, language, section === "youtube" || section === "berriz");
  const [result, setResult] = useState<{label:string; language:Language; text:string}>();
  useEffect(() => {
    const service = api();
    if (language === "ko" || !service || !needsTranslation(label)) return;
    const pair: Pair = {sourceLanguage: "ko", targetLanguage: language};
    let active = true;
    async function run() {
      try {
        if (await service!.availability(pair) !== "available" || !active) return;
        const session = await start(pair);
        const text = await translateRemainder(label, (part: string) =>
          active ? translate(session, language, part) : Promise.resolve(part));
        if (active) setResult({label, language, text});
      } catch { /* Dictionary output remains usable offline. */ }
    }
    void run();
    window.addEventListener(modelReady, run);
    return () => { active = false; window.removeEventListener(modelReady, run); };
  }, [label, language]);
  const text = result && result.label === label && result.language === language ? result.text : label;
  return <span title={text === source ? undefined : source}>{hashtag && text !== source ? text.replace(/[\s#]+/g, "") : text}</span>;
}
