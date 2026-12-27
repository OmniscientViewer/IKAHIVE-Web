"use client";

export function useText() {
  return (source: string, value?: string | number): string =>
    value === undefined ? source : source.replace("{n}", () => String(value));
}

export function LocalText({ text }: { text: string }) {
  return <>{text}</>;
}
