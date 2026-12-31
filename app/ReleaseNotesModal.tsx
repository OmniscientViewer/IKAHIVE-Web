"use client";

import { useText } from "./language";

import { useEffect } from "react";
import { ROADMAP_LABELS, sectionsForPlatform, type ReleaseNotesData, type ReleasePlatform } from "./release-notes-model";
import { useBodyScrollLock } from "./scroll-lock";

function formatUpdatedAt(value: string | null, fallback: string | null): string {
  const raw = value || fallback;
  if (!raw) return "업데이트 대기";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw.replaceAll("-", ".");
  return new Intl.DateTimeFormat("ko", {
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
  platform = "pc",
}: {
  open: boolean;
  onClose: () => void;
  notes: ReleaseNotesData;
  archiveCount: number;
  lastUpdated: string | null;
  platform?: Exclude<ReleasePlatform, "common" | "android">;
}) {
  const ui = useText();
  useBodyScrollLock(open);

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

  const releases = [...notes.releases].sort((left, right) => right.period.localeCompare(left.period) || right.version.localeCompare(left.version, undefined, { numeric: true }));
  const latest = releases[0];
  const latestLabel = latest?.period || latest?.version || "v1.0";
  const total = archiveCount || notes.status.archive_count;
  const updatedAt = ui(formatUpdatedAt(notes.status.updated_at, lastUpdated));

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button type="button" aria-label={ui("개발자 노트 닫기")} className="absolute inset-0 bg-black/55" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="glass-panel relative z-10 flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full border border-sky-200/30 bg-sky-300/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-sky-100">
              DEV NOTES {latestLabel}
            </span>
            <h2 id="release-notes-title" className="mt-2 text-[15px] leading-6 font-semibold tracking-tight text-[var(--text)] sm:text-[17px]">
              {ui("개발자 노트")}
            </h2>
          </div>
          <button
            type="button"
            aria-label={ui("닫기")}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[15px] text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text)]"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 text-[13px] leading-7 break-keep text-[var(--text-muted)] sm:px-5">
          <section className="border-b border-white/10 py-4">
            <p className="rounded-xl border border-sky-200/20 bg-sky-300/8 px-3 py-2 text-[12px] leading-7 text-sky-50">
              {ui("{n}편 · 마지막 자동 업데이트", total.toLocaleString("ko"))} {updatedAt} · {notes.status.auto_sync}
            </p>
          </section>
          <section className="border-b border-white/10 py-4">
            {releases.map((release) => (
              <article key={`${release.version}-${release.period}-${release.title}`} className="mt-6 first:mt-0">
                <h3 className="text-[13px] font-semibold text-[var(--text)]">📅 {ui(release.title || release.period)}</h3>
                {release.pending ? (
                  <span className="mt-1 inline-flex items-center rounded-full border border-amber-200/40 bg-amber-300/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-amber-100">
                    {ui("출시 예정")}
                  </span>
                ) : null}
                {sectionsForPlatform(release.sections, platform).map((section) => (
                  <div key={`${release.version}-${section.heading || "items"}`} className="mt-2">
                    {section.heading ? (
                      <p className="text-[13px] font-semibold leading-7 text-[var(--text)]">{ui(section.heading)}</p>
                    ) : null}
                    <ul className={`${section.heading ? "mt-1 pl-3" : ""} space-y-1`}>
                      {section.items.map((item) => (
                        <li key={`${section.heading}-${item.label}-${item.text}`} className="flex items-start gap-2 leading-7">
                          <span aria-hidden="true" className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-sky-200/80" />
                          <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                            {item.label ? (
                              <>
                                <b className="font-semibold text-[var(--text)]">{item.label}</b>
                                <span aria-hidden="true"> — </span>
                              </>
                            ) : null}
                            {ui(item.text)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </article>
            ))}
          </section>
          {notes.roadmap.length ? (
            <section className="border-b border-white/10 py-4">
              <h3 className="text-[13px] font-semibold text-[var(--text)]">{ui("향후 해결 과제")}</h3>
              {notes.roadmap.map((task) => (
                <div key={`${task.title}-${task.status}`} className="mt-3">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{ui(task.title)}</span>
                    <span className="inline-flex shrink-0 items-center rounded-full border border-sky-200/30 bg-sky-300/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-sky-100">
                      {ui(ROADMAP_LABELS[task.status])}
                    </span>
                  </p>
                  <ul className="mt-1 space-y-1 pl-3">
                    {task.items.map((item) => (
                      <li key={item} className="flex items-start gap-2 leading-7">
                        <span aria-hidden="true" className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-sky-200/80" />
                        <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{ui(item)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ) : null}
          <section className="py-4">
            {<p className="text-[12px] leading-7 text-slate-300">{notes.disclaimer_ko}</p>}
            <p className="mt-2 text-[12px] leading-7 text-slate-300">{notes.disclaimer}</p>
          </section>
        </div>
      </section>
    </div>
  );
}
