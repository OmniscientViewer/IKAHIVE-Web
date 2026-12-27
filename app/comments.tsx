"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { isStoredRecord, newLocalId, readStoredJson, readStoredText, writeStoredJson, writeStoredText } from "./browser-storage";
import { useText } from "./language";

const COMMENTS_KEY = "archive-comments";
const SESSION_KEY = "archive-comment-session";
const ANON_KEY = "archive-comment-anon";
const MAX_COMMENT_LENGTH = 300;

export type VideoComment = {
  id: string;
  text: string;
  anon: number;
  sessionId: string;
  createdAt: number;
};

let memorySessionId = "";

function currentSessionId(): string {
  const stored = readStoredText("sessionStorage", SESSION_KEY);
  if (stored.ok && stored.value) {
    memorySessionId = stored.value;
    return stored.value;
  }
  if (!memorySessionId) memorySessionId = newLocalId();
  writeStoredText("sessionStorage", SESSION_KEY, memorySessionId);
  return memorySessionId;
}

function isVideoComment(value: unknown): value is VideoComment {
  return isStoredRecord(value) &&
    typeof value.id === "string" && typeof value.text === "string" &&
    typeof value.anon === "number" && Number.isSafeInteger(value.anon) && value.anon > 0 &&
    typeof value.sessionId === "string" &&
    typeof value.createdAt === "number" && Number.isFinite(value.createdAt);
}

function readCommentStore(): Record<string, unknown> | null {
  const result = readStoredJson("localStorage", COMMENTS_KEY);
  if (!result.ok) return null;
  if (result.value === undefined) return {};
  return isStoredRecord(result.value) ? result.value : null;
}

function commentsFor(videoId: string): VideoComment[] {
  const list = readCommentStore()?.[videoId];
  return Array.isArray(list) ? list.filter(isVideoComment) : [];
}

function persistComments(videoId: string, comments: VideoComment[]): boolean {
  const store = readCommentStore();
  if (!store) return false;
  const previous = store[videoId];
  // Never overwrite a damaged record simply because its readable subset is empty.
  if (previous !== undefined && (!Array.isArray(previous) || !previous.every(isVideoComment))) return false;
  return writeStoredJson("localStorage", COMMENTS_KEY, { ...store, [videoId]: comments });
}

function anonForSession(videoId: string, comments: VideoComment[], sessionId: string): number {
  const result = readStoredJson("sessionStorage", ANON_KEY);
  const assigned = result.ok && result.value === undefined ? {} :
    result.ok && isStoredRecord(result.value) ? result.value : null;
  const existing = assigned?.[videoId];
  if (typeof existing === "number" && Number.isSafeInteger(existing) && existing > 0) return existing;
  const owned = comments.find((comment) => comment.sessionId === sessionId);
  const next = owned?.anon ?? comments.reduce((max, comment) => Math.max(max, comment.anon), 0) + 1;
  if (assigned && existing === undefined) writeStoredJson("sessionStorage", ANON_KEY, { ...assigned, [videoId]: next });
  return next;
}

export function useVideoComments(videoId: string | null) {
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [sessionId, setSessionId] = useState("");

  useEffect(() => {
    setSessionId(currentSessionId());
    setComments(videoId ? commentsFor(videoId) : []);
  }, [videoId]);

  function addComment(raw: string) {
    if (!videoId) return false;
    const text = raw.trim().slice(0, MAX_COMMENT_LENGTH);
    if (!text) return false;
    const session = sessionId || currentSessionId();
    const current = commentsFor(videoId);
    const next: VideoComment[] = [
      ...current,
      {
        id: newLocalId(),
        text,
        anon: anonForSession(videoId, current, session),
        sessionId: session,
        createdAt: Date.now(),
      },
    ];
    if (!persistComments(videoId, next)) return false;
    setComments(next);
    setSessionId(session);
    return true;
  }

  function removeComment(id: string) {
    if (!videoId) return;
    const session = sessionId || currentSessionId();
    const next = commentsFor(videoId).filter((comment) => !(comment.id === id && comment.sessionId === session));
    if (persistComments(videoId, next)) setComments(next);
  }

  return { comments, sessionId, addComment, removeComment };
}

export function CommentMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path
        d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H11l-4 3.5V15H7.5A2.5 2.5 0 0 1 5 12.5v-6Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShortsCommentButton({
  count,
  open,
  onClick,
  iconClassName = "h-[17px] w-[17px]",
}: {
  count: number;
  open: boolean;
  onClick: () => void;
  iconClassName?: string;
}) {
  const ui = useText();
  return (
    <button
      type="button"
      aria-label={ui("댓글")}
      aria-pressed={open}
      title={ui("댓글")}
      onClick={onClick}
      className={`player-fav-btn comment-rail-btn ${open ? "is-active" : ""}`}
    >
      <CommentMark className={iconClassName} />
      {count > 0 ? <span className="comment-count-badge">{count > 99 ? "99+" : count}</span> : null}
      <span className="fav-star-tip">{ui("댓글")}</span>
    </button>
  );
}

function CommentComposer({
  onSubmit,
}: {
  onSubmit: (text: string) => boolean;
}) {
  const ui = useText();
  const [draft, setDraft] = useState("");
  const [saveError, setSaveError] = useState(false);

  function submit() {
    if (!draft.trim()) return;
    if (!onSubmit(draft)) {
      setSaveError(true);
      return;
    }
    setSaveError(false);
    setDraft("");
  }

  function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <>
    <form className="comment-composer" onSubmit={onFormSubmit}>
      <input
        type="text"
        value={draft}
        maxLength={MAX_COMMENT_LENGTH}
        placeholder={ui("댓글 입력")}
        aria-label={ui("댓글 입력")}
        onChange={(event) => setDraft(event.target.value.slice(0, MAX_COMMENT_LENGTH))}
        onKeyDown={onKeyDown}
      />
      <button type="submit" disabled={!draft.trim()}>
        {ui("등록")}
      </button>
    </form>
    {saveError ? <p role="status" className="text-xs text-slate-400">{ui("이 기기에 댓글을 저장할 수 없습니다.")}</p> : null}
    </>
  );
}

function CommentList({
  comments,
  sessionId,
  onRemove,
}: {
  comments: VideoComment[];
  sessionId: string;
  onRemove: (id: string) => void;
}) {
  const ui = useText();
  if (comments.length === 0) {
    return <p className="comment-empty">{ui("아직 댓글이 없습니다.")}</p>;
  }
  return (
    <ul className="comment-list">
      {comments.map((comment) => {
        const mine = Boolean(sessionId) && comment.sessionId === sessionId;
        return (
          <li key={comment.id} className="comment-item">
            <p>
              <span className="comment-anon">{ui("익명")}{comment.anon}</span>
              <span className="comment-text">{comment.text}</span>
            </p>
            {mine ? (
              <button type="button" aria-label={ui("내 댓글 삭제")} title={ui("삭제")} onClick={() => onRemove(comment.id)}>
                ✕
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function RegularCommentSection({
  comments,
  sessionId,
  onAdd,
  onRemove,
  className = "",
}: {
  comments: VideoComment[];
  sessionId: string;
  onAdd: (text: string) => boolean;
  onRemove: (id: string) => void;
  className?: string;
}) {
  const ui = useText();
  return (
    <section className={`comment-glass regular-comment-section ${className}`} aria-label={ui("댓글")}>
      <p className="comment-heading">{ui("댓글 {n}개", comments.length)}</p>
      <CommentComposer onSubmit={onAdd} />
      <CommentList comments={comments} sessionId={sessionId} onRemove={onRemove} />
    </section>
  );
}

export function ShortsCommentDrawer({
  comments,
  sessionId,
  onAdd,
  onRemove,
  onClose,
}: {
  comments: VideoComment[];
  sessionId: string;
  onAdd: (text: string) => boolean;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const ui = useText();
  return (
    <aside className="comment-glass shorts-comment-drawer" aria-label={ui("쇼츠 댓글")}>
      <div className="comment-drawer-head">
        <p>{ui("댓글 {n}개", comments.length)}</p>
        <button type="button" aria-label={ui("댓글 닫기")} title={ui("닫기")} onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="comment-drawer-body">
        <CommentList comments={comments} sessionId={sessionId} onRemove={onRemove} />
      </div>
      <CommentComposer onSubmit={onAdd} />
    </aside>
  );
}

export function MobileShortsCommentPanel({
  comments,
  sessionId,
  onAdd,
  onRemove,
  onClose,
}: {
  comments: VideoComment[];
  sessionId: string;
  onAdd: (text: string) => boolean;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const ui = useText();
  return (
    <aside className="comment-glass mobile-shorts-comment-panel" aria-label={ui("쇼츠 댓글")}>
      <div className="comment-drawer-head">
        <p>{ui("댓글 {n}개", comments.length)}</p>
        <button type="button" aria-label={ui("댓글 닫기")} title={ui("닫기")} onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="comment-drawer-body">
        <CommentList comments={comments} sessionId={sessionId} onRemove={onRemove} />
      </div>
      <CommentComposer onSubmit={onAdd} />
    </aside>
  );
}
