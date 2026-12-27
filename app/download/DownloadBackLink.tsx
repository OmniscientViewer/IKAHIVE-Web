"use client";

import { useText } from "../language";

import { useRouter } from "next/navigation";

export function DownloadBackLink() {
  const ui = useText();
  const router = useRouter();
  return (
    <button
      type="button"
      className="download-back"
      onClick={() => {
        if (typeof window !== "undefined" && window.history.length > 1) {
          router.back();
          return;
        }
        router.push("/");
      }}
      aria-label={ui("이전 화면으로 돌아가기")}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m14.5 5-7 7 7 7" />
      </svg>
      {ui("돌아가기")}
    </button>
  );
}
