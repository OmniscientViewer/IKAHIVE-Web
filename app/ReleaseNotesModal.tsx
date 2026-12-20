"use client";

import { useEffect } from "react";

export function ReleaseNotesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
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

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button type="button" aria-label="개발 노트 닫기" className="absolute inset-0 bg-black/55" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="glass-panel relative z-10 flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full border border-sky-200/30 bg-sky-300/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-sky-100">
              RELEASE NOTES v1.0
            </span>
            <h2 id="release-notes-title" className="mt-2 text-[15px] leading-6 font-semibold tracking-tight text-[var(--text)] sm:text-[17px]">
              IKAHIVE(아이카이브) 시스템 구축 및 최적화 개발 노트 (2026.12.19 – 2026.12.20)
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
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 text-[13px] leading-6 text-[var(--text-muted)] sm:px-5">
          <section>
            <h3 className="text-[12px] font-semibold tracking-[0.08em] text-sky-100">[Build Timeline · 구축 경과]</h3>
            <ul className="mt-2 space-y-2">
              <li>
                <strong className="font-semibold text-[var(--text)]">2026.12.19 AM ~ PM:</strong> IVE · KiiiKiii 공식 유튜브, 쇼츠, 유튜브·베리즈 라이브 및 커뮤니티 공지 초기 데이터 파이프라인 설계 및 약 4,600편 1차 아카이빙 완료.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text)]">2026.12.19 Night ~ 12.20 AM:</strong> 8대 엄격 카테고리 분류 엔진 및 11인 멤버 퍼스널 컬러 테마 연동, 24시간 무인 자동 감시(GitHub Actions) 가동, 정식 도메인(ikahive.kr) DNS·SSL 배포 완료.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text)]">2026.12.20 AM:</strong> 국내외 시상식·해외 월드투어·페스티벌·음악 예능 전수 확장(총 4,898편) 및 모바일 전용 앱 뷰 경량화·안정화 완료.
              </li>
            </ul>
          </section>
          <section className="mt-5">
            <h3 className="text-[12px] font-semibold tracking-[0.08em] text-sky-100">[Troubleshooting & Bug Fixes · 주요 오류 해결 내역]</h3>
            <ul className="mt-2 space-y-2">
              <li>
                <strong className="font-semibold text-[var(--text)]">(Data Integrity)</strong> 해외 서버 IP 환경에서 제목이 영어로 강제 번역 수집되던 이슈를 한국 유튜브 실제 게시 원제(ko-KR) 원형 동기화로 전수 복구.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text)]">(Format & Metadata)</strong> 재생 시간 기준 쇼츠 오분류를 유튜브 실제 업로드 포맷(/shorts/) 기준으로 재정립하고, 누락 썸네일 3단계 폴백(maxres → sd → hq) 및 메타 표기 순서(&apos;● 카테고리 · 멤버 · 채널명 · 날짜&apos;) 일괄 통일.
              </li>
              <li>
                <strong className="font-semibold text-[var(--text)]">(Mobile & Navigation)</strong> 모바일 가로 회전·전체화면 시 PC 뷰로 전환되던 뷰포트 판별 오류를 터치 기기 감지(pointer: coarse)로 고정하고, 이중 iframe 제거 및 preconnect 적용으로 모바일 재생 지연·렉 해소. 브라우저 뒤로 가기(직전 목록 복귀) 및 로고 클릭(기본 도메인 초기화) 내비게이션 구현.
              </li>
            </ul>
          </section>
          <section className="mt-5 border-t border-[var(--border)] pt-4">
            <h3 className="text-[12px] font-semibold tracking-[0.08em] text-sky-100">[Disclaimer · 하단 영문 고지]</h3>
            <p className="mt-2 text-[12px] leading-5 text-slate-300">
              IKAHIVE is a Non-Profit Fan Page created solely for archiving and celebrating the official activities of IVE and KiiiKiii. All copyrights and media rights belong to their respective agencies, broadcasters, and official creators.
            </p>
          </section>
        </div>
      </section>
    </div>
  );
}
