import { LanguagePicker, LocalText } from "../language";
import type { Metadata } from "next";
import { loadAppRelease } from "./app-release";
import { DownloadBackLink } from "./DownloadBackLink";

export const metadata: Metadata = {
  title: "IKAHIVE 앱 다운로드",
  description: "IKAHIVE Android 앱의 공식 다운로드 페이지입니다.",
};

function formatSize(bytes: number | null): string {
  if (!bytes) return "-";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export default function DownloadPage() {
  const release = loadAppRelease();
  return (
    <main className="download-page mx-auto flex min-h-screen w-full max-w-[720px] flex-col gap-4 px-4 py-6 text-[var(--text)]">
      <div className="flex items-center justify-between"><DownloadBackLink /><LanguagePicker /></div>

      <header className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- the icon route streams a generated PNG, so next/image adds no value */}
        <img
          src="/brand-icon?size=64&v=2"
          alt=""
          width={56}
          height={56}
          className="h-14 w-14 rounded-[14px] border border-white/10"
        />
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold tracking-tight"><LocalText text="IKAHIVE 앱 다운로드" /></h1>
          <p className="mt-0.5 text-[12px] text-slate-400">IVE · KiiiKiii Archiving for Android</p>
        </div>
      </header>

      <section className="download-card">
        <h2><LocalText text="운영 앱" /></h2>
        <dl className="download-spec">
          <div>
            <dt><LocalText text="버전" /></dt>
            <dd>{release.approved ? release.version : <LocalText text="준비 중" />}</dd>
          </div>
          <div>
            <dt><LocalText text="업데이트" /></dt>
            <dd>{release.approved && release.releasedAt ? `${release.releasedAt} (KST)` : "-"}</dd>
          </div>
          <div>
            <dt><LocalText text="파일 크기" /></dt>
            <dd>{formatSize(release.sizeBytes)}</dd>
          </div>
        </dl>

        {release.approved ? (
          <>
            <a className="download-cta" href={release.url ?? "#"} rel="noopener noreferrer">
              <LocalText text="APK 다운로드" />
            </a>
            <p className="download-hash">
              SHA-256 <code>{release.sha256}</code>
            </p>
            {release.highlights.length > 0 ? (
              <ul className="download-highlights">
                {release.highlights.map((item) => (
                  <li key={item}><LocalText text={item} /></li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <>
            <span className="download-cta is-pending" aria-disabled="true" role="button" tabIndex={-1}>
              <LocalText text="준비 중" />
            </span>
            <p className="download-note">{release.noteKo}</p>
          </>
        )}
      </section>

      <section className="download-card">
        <h2><LocalText text="설치 안내" /></h2>
        <ol className="download-steps">
          <li><LocalText text="Android 기기에서 이 페이지를 엽니다." /></li>
          <li><LocalText text="다운로드한 APK를 실행하고 설치를 허용합니다." /></li>
          <li><LocalText text="기존 IKAHIVE 앱이 설치되어 있으면 데이터와 설정이 그대로 유지됩니다." /></li>
        </ol>
        <p className="download-note">
          <LocalText text="다운로드는 자동으로 시작되지 않습니다. 아래 다운로드 버튼을 누를 때만 내려받습니다." />
        </p>
      </section>
    </main>
  );
}
