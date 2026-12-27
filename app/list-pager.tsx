"use client";

import { useText } from "./language";

import { useState } from "react";
import { safePage } from "./pc-premium";

export const VIDEO_PAGE_SIZE = 30;
export const SHORTS_PAGE_SIZE = 24;

export function pageSizeFor(section: string) {
  return section === "shorts" ? SHORTS_PAGE_SIZE : VIDEO_PAGE_SIZE;
}

export function pageCountFor(total: number, pageSize: number) {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function pageSlice<T>(items: T[], page: number, pageSize: number) {
  const start = (Math.max(1, page) - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function pagerItems(current: number, total: number): Array<number | "gap"> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const items: Array<number | "gap"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("gap");
  for (let page = start; page <= end; page += 1) items.push(page);
  if (end < total - 1) items.push("gap");
  items.push(total);
  return items;
}

export function ListPager({
  page,
  pageCount,
  onPage,
  pcQuickJump = false,
}: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  pcQuickJump?: boolean;
}) {
  const ui = useText();
  const [jump,setJump]=useState("");
  if (pageCount <= 1) return null;
  const items = pagerItems(page, pageCount);
  return (
    <nav className="list-pager" aria-label={ui("페이지")}>
      <button type="button" aria-label={ui("이전 페이지")} disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ‹
      </button>
      {items.map((item, index) =>
        item === "gap" ? (
          <span key={`gap-${index}`} className="list-pager-gap">
            ...
          </span>
        ) : (
          <button
            key={item}
            type="button"
            aria-label={ui("{n}페이지", item)}
            aria-current={item === page ? "page" : undefined}
            className={item === page ? "is-active" : ""}
            onClick={() => onPage(item)}
          >
            {item}
          </button>
        ),
      )}
      <button type="button" aria-label={ui("다음 페이지")} disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
        ›
      </button>
      {pcQuickJump && <form className="flex items-center gap-1" onSubmit={e=>{e.preventDefault();const n=safePage(jump,pageCount);if(n!==null){onPage(n);setJump("");}}}><input className="w-16 rounded-md bg-[#181D30] px-2 py-1 text-white" type="number" min={1} max={pageCount} step={1} aria-label={ui("이동할 페이지")} placeholder={String(page)} value={jump} onChange={e=>setJump(e.target.value)}/><button type="submit" disabled={safePage(jump,pageCount)===null}>{ui("이동")}</button></form>}
    </nav>
  );
}
