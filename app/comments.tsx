"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";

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

type CommentStore = Record<string, VideoComment[]>;
type AnonStore = Record<string, number>;

function readJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota / private mode */
  }
}

function currentSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const next = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return "local-session";
  }
}

function commentsFor(videoId: string): VideoComment[] {
  const store = readJson<CommentStore>(localStorage, COMMENTS_KEY, {});
  return Array.isArray(store[videoId]) ? store[videoId] : [];
}

function persistComments(videoId: string, comments: VideoComment[]) {
  const store = readJson<CommentStore>(localStorage, COMMENTS_KEY, {});
  store[videoId] = comments;
  writeJson(localStorage, COMMENTS_KEY, store);
}

function anonForSession(videoId: string, comments: VideoComment[], sessionId: string): number {
  const assigned = readJson<AnonStore>(sessionStorage, ANON_KEY, {});
  if (assigned[videoId]) return assigned[videoId];
  const owned = comments.find((comment) => comment.sessionId === sessionId);
  if (owned) {
    assigned[videoId] = owned.anon;
    writeJson(sessionStorage, ANON_KEY, assigned);
    return owned.anon;
  }
  const next = comments.reduce((max, comment) => Math.max(max, comment.anon), 0) + 1;
  assigned[videoId] = next;
  writeJson(sessionStorage, ANON_KEY, assigned);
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
        id: crypto.randomUUID(),
        text,
        anon: anonForSession(videoId, current, session),
        sessionId: session,
        createdAt: Date.now(),
      },
    ];
    persistComments(videoId, next);
    setComments(next);
    setSessionId(session);
    return true;
  }

  function removeComment(id: string) {
    if (!videoId) return;
    const session = sessionId || currentSessionId();
    const next = commentsFor(videoId).filter((comment) => !(comment.id === id && comment.sessionId === session));
    persistComments(videoId, next);
    setComments(next);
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
  return (
    <button
      type="button"
      aria-label="댓글"
      aria-pressed={open}
      title="댓글"
      onClick={onClick}
      className={`player-fav-btn comment-rail-btn ${open ? "is-active" : ""}`}
    >
      <CommentMark className={iconClassName} />
      {count > 0 ? <span className="comment-count-badge">{count > 99 ? "99+" : count}</span> : null}
      <span className="fav-star-tip">댓글</span>
    </button>
  );
}

function CommentComposer({
  onSubmit,
}: {
  onSubmit: (text: string) => boolean;
}) {
  const [draft, setDraft] = useState("");

  function submit() {
    if (!onSubmit(draft)) return;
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
    <form className="comment-composer" onSubmit={onFormSubmit}>
      <input
        type="text"
        value={draft}
        maxLength={MAX_COMMENT_LENGTH}
        placeholder="댓글 입력"
        aria-label="댓글 입력"
        onChange={(event) => setDraft(event.target.value.slice(0, MAX_COMMENT_LENGTH))}
        onKeyDown={onKeyDown}
      />
      <button type="submit" disabled={!draft.trim()}>
        등록
      </button>
    </form>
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
  if (comments.length === 0) {
    return <p className="comment-empty">아직 댓글이 없습니다.</p>;
  }
  return (
    <ul className="comment-list">
      {comments.map((comment) => {
        const mine = Boolean(sessionId) && comment.sessionId === sessionId;
        return (
          <li key={comment.id} className="comment-item">
            <p>
              <span className="comment-anon">익명{comment.anon}</span>
              <span className="comment-text">{comment.text}</span>
            </p>
            {mine ? (
              <button type="button" aria-label="내 댓글 삭제" title="삭제" onClick={() => onRemove(comment.id)}>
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
  return (
    <section className={`comment-glass regular-comment-section ${className}`} aria-label="댓글">
      <p className="comment-heading">댓글 {comments.length}개</p>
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
  return (
    <aside className="comment-glass shorts-comment-drawer" aria-label="쇼츠 댓글">
      <div className="comment-drawer-head">
        <p>댓글 {comments.length}개</p>
        <button type="button" aria-label="댓글 닫기" title="닫기" onClick={onClose}>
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
  return (
    <aside className="comment-glass mobile-shorts-comment-panel" aria-label="쇼츠 댓글">
      <div className="comment-drawer-head">
        <p>댓글 {comments.length}개</p>
        <button type="button" aria-label="댓글 닫기" title="닫기" onClick={onClose}>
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
