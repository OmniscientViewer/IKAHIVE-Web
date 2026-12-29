"use client";

import { useText } from "./language";

import type { SectionTab } from "./archive-types";

const TABS: Array<{ id: SectionTab; label: string; from: string; to: string }> = [
  { id: "contents", label: "Contents", from: "#38BDF8", to: "#818CF8" },
  { id: "fan", label: "Fan Contents", from: "#A78BFA", to: "#F472B6" },
  { id: "shorts", label: "Shorts", from: "#FB7185", to: "#F472B6" },
  { id: "youtube", label: "Youtube Live", from: "#F43F5E", to: "#FB923C" },
  { id: "berriz", label: "Berriz Live", from: "#C084FC", to: "#60A5FA" },
  { id: "awards", label: "Chart & Awards", from: "#FBBF24", to: "#F59E0B" },
];

function DockIcon({ id, from, to }: { id: SectionTab; from: string; to: string }) {
  const gid = `dock-${id}`;
  return (
    <svg viewBox="0 0 24 24" className="oneui-dock-icon h-6 w-6" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      {id === "contents" ? (
        <path d="M5 6.5h14v11H5zM8 10h8M8 13.5h5" fill="none" stroke={`url(#${gid})`} strokeWidth="1.8" strokeLinecap="round" />
      ) : null}
      {id === "fan" ? (
        <path d="M12 19.2 6.9 14a3.3 3.3 0 0 1 4.7-4.7l.4.4.4-.4A3.3 3.3 0 0 1 17.1 14L12 19.2Z" fill={`url(#${gid})`} />
      ) : null}
      {id === "shorts" ? (
        <path d="M9 5.5h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Zm2.2 4.2 4 2.3-4 2.3V9.7Z" fill={`url(#${gid})`} />
      ) : null}
      {id === "youtube" ? (
        <path d="M4.5 8.2A2.7 2.7 0 0 1 7.2 5.5h9.6a2.7 2.7 0 0 1 2.7 2.7v7.6a2.7 2.7 0 0 1-2.7 2.7H7.2A2.7 2.7 0 0 1 4.5 15.8V8.2Zm6 1.6 5 2.7-5 2.7V9.8Z" fill={`url(#${gid})`} />
      ) : null}
      {id === "berriz" ? (
        <path d="M12 4.8a7.2 7.2 0 1 1 0 14.4 7.2 7.2 0 0 1 0-14.4Zm-1.2 4.3v5.8l5-2.9-5-2.9Z" fill={`url(#${gid})`} />
      ) : null}
      {id === "awards" ? (
        <path d="M8 5.5h8v2.2a4 4 0 0 1-3.1 3.9V14h2.2v1.6H8.9V14H11v-2.4A4 4 0 0 1 8 7.7V5.5Zm-2.4.8h1.6v1.4A2.6 2.6 0 0 1 5.6 6.3Zm12.8 0a2.6 2.6 0 0 1-1.6 1.4V6.3h1.6ZM9.2 18.2h5.6V20H9.2v-1.8Z" fill={`url(#${gid})`} />
      ) : null}
    </svg>
  );
}

export function OneUiDock({
  section,
  onSection,
  compact = false,
}: {
  section: SectionTab;
  onSection: (section: SectionTab) => void;
  compact?: boolean;
}) {
  const ui = useText();
  return (
    <div className={`oneui-dock ${compact ? "is-compact" : ""}`} role="tablist" aria-label={ui("상위 메뉴")}>
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={section === tab.id}
          aria-label={ui(tab.label)}
          title={ui(tab.label)}
          onClick={() => onSection(tab.id)}
          data-tab={tab.id}
          className={`oneui-tab ${section === tab.id ? "is-active" : ""}`}
        >
          <DockIcon id={tab.id} from={tab.from} to={tab.to} />
          <span className="oneui-tab-label">{ui(tab.label)}</span>
        </button>
      ))}
    </div>
  );
}
