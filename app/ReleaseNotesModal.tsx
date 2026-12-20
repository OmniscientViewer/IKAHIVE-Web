"use client";

import { useEffect } from "react";
import type { ReleaseNotesData } from "./release-notes";

function formatUpdatedAt(value: string | null, fallback: string | null): string {
  const raw = value || fallback;
  if (!raw) return "업데이트 대기";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw.replaceAll("-", ".");
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function ReleaseNotesModal({
  open,
  onClose,
  notes,
  archiveCount,
  lastUpdated,
}: {
  open: boolean;
  onClose: () => void;
  notes: ReleaseNotesData;
  archiveCount: number;
  lastUpdated: string | null;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const latest = notes.releases[0];
  const total = archiveCount || notes.status.archive_count;
  const updatedAt = formatUpdatedAt(notes.status.updated_at, lastUpdated);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button type="button" aria-label="개발자 노트 닫기" className="absolute inset-0 bg-black/55" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="glass-panel relative z-10 flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full border border-sky-200/30 bg-sky-300/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-sky-100">
              RELEASE NOTES {latest?.version ?? "v1.0"}
            </span>
            <h2 id="release-notes-title" className="mt-2 text-[15px] leading-6 font-semibold tracking-tight text-[var(--text)] sm:text-[17px]">
              개발자 노트
            </h2>
          </div>
          <button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[15px] text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text)]"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 text-[13px] leading-7 break-keep text-[var(--text-muted)] sm:px-5">
          <section className="border-b border-white/10 py-4">
            <p className="rounded-xl border border-sky-200/20 bg-sky-300/8 px-3 py-2 text-[12px] leading-7 text-sky-50">
              총 {total.toLocaleString("ko-KR")}편 · 마지막 자동 업데이트 {updatedAt} · {notes.status.auto_sync}
            </p>
          </section>
          <section className="border-b border-white/10 py-4">
            {notes.releases.map((release) => (
              <article key={`${release.version}-${release.period}-${release.title}`} className="mt-5 first:mt-0">
                {release !== latest ? (
                  <h3 className="mb-2 text-[13px] font-semibold text-[var(--text)]">
                    {release.version} · {release.title}
                  </h3>
                ) : null}
                {release.sections.map((section) => (
                  <section key={`${release.version}-${section.heading}`} className="mt-4 first:mt-0">
                    <h3 className="text-[12px] font-semibold tracking-[0.08em] text-sky-100">{section.heading}</h3>
                    <ul className="mt-3 space-y-3">
                      {section.items.map((item) => (
                        <li key={`${section.heading}-${item.label}-${item.text}`} className="flex items-start gap-3">
                          <strong className="w-[10.75rem] shrink-0 text-right text-[12px] leading-7 font-semibold text-[var(--text)]">
                            {item.label}
                          </strong>
                          <span className="min-w-0 flex-1 leading-7">{item.text}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </article>
            ))}
          </section>
          <section className="py-4">
            <p className="text-[12px] leading-7 text-slate-300">{notes.disclaimer_ko}</p>
            <p className="mt-2 text-[12px] leading-7 text-slate-300">{notes.disclaimer}</p>
          </section>
        </div>
      </section>
    </div>
  );
}
