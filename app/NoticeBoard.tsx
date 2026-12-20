"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDate, noticeTitle, type NoticePost } from "./gallery";

type NoticeScope = "all" | "IVE" | "KiiiKiii";
type NoticeLink = { kind: "melon" | "spotify" | "youtube"; href: string };

function noticeStamp(notice: NoticePost) {
  return notice.published_at || notice.date || "";
}

export function sortNotices(notices: NoticePost[]) {
  return [...notices].sort((a, b) => noticeStamp(b).localeCompare(noticeStamp(a)) || b.post_id.localeCompare(a.post_id));
}

function noticeLinks(notice: NoticePost): NoticeLink[] {
  const found = new Map<string, NoticeLink>();
  const add = (href: string) => {
    const clean = href.replace(/[),.;]+$/, "");
    if (found.has(clean)) return;
    if (/melon\.com/i.test(clean)) found.set(clean, { kind: "melon", href: clean });
    else if (/spotify\.com/i.test(clean)) found.set(clean, { kind: "spotify", href: clean });
    else if (/(?:youtube\.com|youtu\.be)/i.test(clean)) found.set(clean, { kind: "youtube", href: clean });
  };
  if (notice.url) add(notice.url);
  for (const match of notice.text.match(/https?:\/\/[^\s]+/g) ?? []) add(match);
  return [...found.values()];
}

function MelonMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.1" fill="none" stroke="#00CD3C" strokeWidth="3.1" />
      <circle cx="12" cy="12" r="2.35" fill="#00CD3C" />
    </svg>
  );
}

function SpotifyMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#1ED760" />
      <path
        fill="none"
        stroke="#11131F"
        strokeWidth="1.8"
        strokeLinecap="round"
        d="M6.3 9.15c3.9-1.25 8.45-.85 11.55.85M6.75 12.2c3.25-1.05 7.2-.7 9.95.85M7.25 15.15c2.65-.85 5.8-.55 8.15.75"
      />
    </svg>
  );
}

function YoutubeMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#FF0000"
        d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.54 3.5 12 3.5 12 3.5s-7.54 0-9.38.56A3.02 3.02 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14C4.46 20.5 12 20.5 12 20.5s7.54 0 9.38-.56a3.02 3.02 0 0 0 2.12-2.14A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8Z"
      />
      <path fill="#fff" d="M9.75 15.52V8.48L15.82 12 9.75 15.52Z" />
    </svg>
  );
}

function NoticeIconLinks({ notice }: { notice: NoticePost }) {
  const links = noticeLinks(notice);
  if (links.length === 0) return null;
  return (
    <div className="notice-board-links">
      {links.map((link) => (
        <a
          key={link.href}
          className={`hub-brand is-${link.kind}`}
          href={link.href}
          target="_blank"
          rel="noreferrer"
          aria-label={link.kind === "melon" ? "Melon" : link.kind === "spotify" ? "Spotify" : "YouTube"}
          title={link.kind === "melon" ? "Melon" : link.kind === "spotify" ? "Spotify" : "YouTube"}
        >
          {link.kind === "melon" ? <MelonMark /> : link.kind === "spotify" ? <SpotifyMark /> : <YoutubeMark />}
        </a>
      ))}
    </div>
  );
}

export function NoticeStrip({ notices, compact = false }: { notices: NoticePost[]; compact?: boolean }) {
  const sorted = useMemo(() => sortNotices(notices), [notices]);
  const latest = sorted[0] ?? null;
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<NoticeScope>("all");
  const [selected, setSelected] = useState<NoticePost | null>(null);
  const visible = sorted.filter((notice) => scope === "all" || notice.group === scope);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (selected) setSelected(null);
      else setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, selected]);

  function openBoard() {
    setSelected(null);
    setScope("all");
    setOpen(true);
  }

  return (
    <>
      <div className={`notice-strip ${compact ? "is-compact" : ""}`}>
        <div className="notice-strip-bar">
          <button type="button" className="notice-strip-main" onClick={openBoard} aria-label="공식 공지사항 열기">
            <span className="notice-strip-badge">NOTICE</span>
            <span className="notice-strip-title">{latest ? noticeTitle(latest) : "등록된 공식 공지가 없습니다."}</span>
          </button>
          <button type="button" className="notice-strip-more" onClick={openBoard}>
            전체보기 ›
          </button>
        </div>
      </div>
      {open ? (
        <div className="notice-board-overlay" role="presentation" onClick={() => setOpen(false)}>
          <section
            className="notice-board"
            role="dialog"
            aria-modal="true"
            aria-label="공식 공지사항"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="notice-board-head">
              <h2>공지사항</h2>
              <button type="button" className="notice-board-close" onClick={() => setOpen(false)} aria-label="공지사항 닫기">
                ✕
              </button>
            </header>
            {selected ? (
              <article className="notice-board-detail">
                <button type="button" className="notice-board-back" onClick={() => setSelected(null)}>
                  ← 목록으로
                </button>
                <div className="notice-board-meta">
                  <span className={`notice-board-group is-${selected.group === "KiiiKiii" ? "kiki" : "ive"}`}>
                    {selected.group === "KiiiKiii" ? "KiiiKiii" : "IVE"}
                  </span>
                  <time>{formatDate(selected.date)}</time>
                </div>
                <h3>{noticeTitle(selected)}</h3>
                <p>{selected.text}</p>
                <NoticeIconLinks notice={selected} />
              </article>
            ) : (
              <>
                <div className="notice-board-tabs" role="tablist" aria-label="공지 분류">
                  {(["all", "IVE", "KiiiKiii"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={scope === item}
                      className={scope === item ? "is-active" : ""}
                      onClick={() => setScope(item)}
                    >
                      {item === "all" ? "전체" : item}
                    </button>
                  ))}
                </div>
                <ul className="notice-board-list">
                  {visible.map((notice) => (
                    <li key={notice.post_id}>
                      <button type="button" onClick={() => setSelected(notice)}>
                        <span className={`notice-board-group is-${notice.group === "KiiiKiii" ? "kiki" : "ive"}`}>
                          {notice.group === "KiiiKiii" ? "KiiiKiii" : "IVE"}
                        </span>
                        <strong>{noticeTitle(notice)}</strong>
                        <time>{formatDate(notice.date)}</time>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}
