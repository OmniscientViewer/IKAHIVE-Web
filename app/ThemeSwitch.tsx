"use client";

import { useEffect, useState } from "react";
import { applySiteTheme, readStoredTheme, type SiteTheme } from "./theme";

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" className="theme-switch-icon" aria-hidden="true">
      <circle cx="12" cy="12" r="4" fill="currentColor" />
      <path
        d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="theme-switch-icon" aria-hidden="true">
      <path
        d="M15.2 3.4A8.4 8.4 0 1 0 20.6 14 6.6 6.6 0 0 1 15.2 3.4Z"
        fill="currentColor"
      />
    </svg>
  );
}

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
    <div className={`theme-switch ${compact ? "is-compact" : ""}`} role="group" aria-label="테마 전환">
      <button
        type="button"
        aria-label="라이트"
        aria-pressed={theme === "light"}
        className={theme === "light" ? "is-active is-light" : "is-light"}
        onClick={() => choose("light")}
      >
        <SunIcon />
      </button>
      <button
        type="button"
        aria-label="밤하늘"
        aria-pressed={theme === "dark"}
        className={theme === "dark" ? "is-active is-dark" : "is-dark"}
        onClick={() => choose("dark")}
      >
        <MoonIcon />
      </button>
    </div>
  );
}
