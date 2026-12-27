import type { MomentsLocale, MomentsTheme } from "./moments-types";

export const THEME_KEY = "ikahive-moments-theme";
export const LOCALE_KEY = "ikahive-moments-locale";
export const THEME_ATTR = "data-moments-theme";
export const LOCALE_ATTR = "data-moments-locale";

export function isTheme(value: unknown): value is MomentsTheme {
  return value === "light" || value === "dark";
}

export function resolveTheme(stored: unknown, prefersDark: boolean): MomentsTheme {
  if (isTheme(stored)) return stored;
  return prefersDark ? "dark" : "light";
}

export function nextTheme(theme: MomentsTheme): MomentsTheme {
  return theme === "dark" ? "light" : "dark";
}

export function resolveLocale(stored: unknown): MomentsLocale {
  return stored === "en" ? "en" : "ko";
}

export function nextLocale(locale: MomentsLocale): MomentsLocale {
  return locale === "ko" ? "en" : "ko";
}
