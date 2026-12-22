"use client";

import { useRef, useState } from "react";
import { applyImport, exportTransfer, prepareImport, type ImportPlan } from "../data-transfer";

function reason(error: unknown) {
  return error instanceof Error ? error.message : "데이터에 접근할 수 없습니다.";
}

export default function DataTransferPage() {
  const [code, setCode] = useState("");
  const [incoming, setIncoming] = useState("");
  const [message, setMessage] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const exportArea = useRef<HTMLTextAreaElement>(null);

  function exportData() {
    try {
      setCode(exportTransfer(window.localStorage));
      setMessage("전송 코드가 생성되었습니다. 복사하여 새 앱에 붙여넣으세요.");
    } catch (error) {
      setMessage("내보내지 못했습니다. " + reason(error));
    }
  }
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage("복사되었습니다. 본인 기기에서만 사용하세요.");
    } catch {
      exportArea.current?.focus();
      exportArea.current?.select();
      setMessage("자동 복사를 지원하지 않습니다. 선택한 코드를 길게 눌러 직접 복사하세요.");
    }
  }
  function previewImport() {
    try {
      setPlan(prepareImport(window.localStorage, incoming));
      setMessage("추가할 항목을 확인한 뒤 가져오기를 눌러주세요.");
    } catch (error) {
      setPlan(null);
      setMessage("검토에 실패했습니다. " + reason(error));
    }
  }
  function confirmImport() {
    if (!plan) return;
    try {
      applyImport(window.localStorage, incoming, plan);
      setIncoming("");
      setPlan(null);
      setMessage("가져오기가 완료되었습니다. 홈에서 기록을 확인하세요. 기존 앱은 삭제하지 않아도 됩니다.");
    } catch (error) {
      setPlan(null);
      setMessage("가져오기를 완료하지 못했습니다. " + reason(error));
    }
  }
  const fieldStyle = "min-h-28 w-full rounded-lg border border-white/20 bg-[#101321] p-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-sky-300";
  const buttonStyle = "rounded-lg border border-white/20 px-4 py-3 text-sm font-semibold text-slate-100 disabled:opacity-40";

  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-[#11131f] px-4 py-6 text-slate-100 sm:px-6" style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}>
      <a href="/" className="inline-block py-2 text-sm text-sky-300">‹ 이카이브 홈</a>
      <h1 className="mb-2 mt-4 text-2xl font-bold">내 기록 이전</h1>
      <p className="mb-6 text-sm leading-relaxed text-slate-300">기존 이카이브 앱에서 기록을 내보낸 뒤 새 앱에 가져오세요. 코드에는 좋아요, 나중에 볼 영상, 최근 기록과 재생 위치만 포함됩니다. 로그인 정보·쿠키·댓글은 포함하지 않으며 서버로 전송하지 않습니다.</p>

      <section className="mb-4 rounded-2xl border border-white/10 bg-[#191c2b] p-4" aria-labelledby="export-title">
        <h2 id="export-title" className="mb-2 text-lg font-semibold">기존 앱에서 내보내기</h2>
        <p className="mb-4 text-sm text-slate-300">기존 앱을 그대로 열고 전송 코드를 생성하세요. 기록은 변경하지 않습니다.</p>
        <button type="button" className={buttonStyle} onClick={exportData}>전송 코드 생성</button>
        {code ? (
          <div className="mt-3 space-y-3">
            <label className="block text-sm" htmlFor="export-code">내보낸 전송 코드</label>
            <textarea id="export-code" className={fieldStyle} ref={exportArea} readOnly value={code} spellCheck={false} />
            <button type="button" className={buttonStyle} onClick={copyCode}>전송 코드 복사</button>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-white/10 bg-[#191c2b] p-4" aria-labelledby="import-title">
        <h2 id="import-title" className="mb-2 text-lg font-semibold">새 앱으로 가져오기</h2>
        <p className="mb-4 text-sm text-slate-300">기존 기록은 유지합니다. 최근 기록은 최대 50개로 제한되며 중복된 재생 위치는 현재 앱의 기록을 우선합니다.</p>
        <label htmlFor="import-code" className="mb-2 block text-sm">전송 코드 붙여넣기</label>
        <textarea id="import-code" className={fieldStyle} value={incoming} maxLength={1_000_000} onChange={(event) => { setIncoming(event.target.value); setPlan(null); }} spellCheck={false} autoComplete="off" autoCapitalize="none" />
        <div className="mt-3">
          <button type="button" className={buttonStyle} disabled={!incoming.trim()} onClick={previewImport}>가져올 기록 검토</button>
        </div>
        {plan ? (
          <div className="mt-4 rounded-xl bg-[#101321] p-4">
            <h3 className="mb-3 text-sm font-semibold">추가될 기록</h3>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt>좋아요</dt><dd className="text-right">{plan.counts.favorites}개</dd>
              <dt>나중에 볼 영상</dt><dd className="text-right">{plan.counts.watchLater}개</dd>
              <dt>최근 기록</dt><dd className="text-right">{plan.counts.recent}개</dd>
              <dt>재생 위치</dt><dd className="text-right">{plan.counts.progress}개</dd>
            </dl>
            {plan.skippedRecent > 0 ? <p className="mt-3 text-xs text-amber-200">최근 기록 한도로 인해 {plan.skippedRecent}개는 추가하지 않습니다. 기존 기록은 보존합니다.</p> : null}
            <button type="button" className="mt-4 w-full rounded-lg bg-sky-300 px-4 py-3 text-sm font-bold text-[#11131f]" onClick={confirmImport}>확인하고 가져오기</button>
          </div>
        ) : null}
      </section>
      {message ? <p role="status" className="mt-4 rounded-lg border border-white/15 bg-[#191c2b] p-3 text-sm leading-relaxed">{message}</p> : null}
      <p className="mt-5 text-xs leading-relaxed text-slate-400">전송 코드에는 개인 시청 기록이 있으므로 타인에게 공유하지 마세요. 가져온 뒤 기존 앱의 기록과 비교하기 전까지 기존 앱을 삭제하지 마세요.</p>
    </main>
  );
}
