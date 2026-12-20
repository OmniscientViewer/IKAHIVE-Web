"use client";

import { useEffect, useState } from "react";
import { applySiteTheme, readStoredTheme, type SiteTheme } from "./theme";

export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<SiteTheme>("light");

  useEffect(() => {
    setTheme(readStoredTheme());
  }, []);

  function choose(next: SiteTheme) {
    setTheme(next);
    applySiteTheme(next);
  }

  return (
    <div
      className={`theme-switch ${compact ? "is-compact" : ""}`}
      role="group"
      aria-label="테마 전환"
    >
      <button
        type="button"
        aria-pressed={theme === "light"}
        className={theme === "light" ? "is-active" : ""}
        onClick={() => choose("light")}
      >
        ☀️ 라이트
      </button>
      <button
        type="button"
        aria-pressed={theme === "dark"}
        className={theme === "dark" ? "is-active" : ""}
        onClick={() => choose("dark")}
      >
        🌙 밤하늘
      </button>
    </div>
  );
}
