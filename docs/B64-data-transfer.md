# B64 data portability — staged, no production deployment

The supplied Build 59 APK has applicationId `kr.ikahive.androidtest`, while B64 uses `kr.ikahive.app`. Android's private storage is separated. The Build 59 source confirms WebView DOM storage, cookies and private SharedPreferences (`ikahive-app`, `last-url`, `data-saver`); backup is disabled and the source has no migration/export bridge. Do not uninstall, clear data, root the device, or bypass device protection.

The web main snapshot `62f39f270a3463fe4cb5c158cc16fdffebae7bda` stores the following in same-origin localStorage: `archive-favorites`, `archive-watch-later`, `archive-recent`, `archive-recent-at`, `archive-progress`. Comments are stored under a separate key and are intentionally excluded. Cookies, sessionStorage, comment IDs, native settings and credentials are not transferred.

This branch adds a user-triggered, local-only transfer page. It validates the five keys, previews the merge, preserves existing lists and playback positions, and checks the snapshot again on approval. No transfer request is sent to a server. The app's recent history limit is 50; extra incoming recent entries are counted and reported. Storage can fail; the implementation attempts rollback of successful writes and warns if rollback is incomplete. WebView crash/process termination is not a transactional storage guarantee.

For real use, after website QA and explicit deployment approval, open the existing Build 59 app, go to 좋아요 (or recent/watch later), choose 내 기록 이전 and copy the code. Open the verified official B64 app, visit the same page, paste and preview; confirm and compare counts. Preserve the old app and the transfer code in the meantime. Preview deployments at a different origin cannot read the existing production WebView storage. This is not automatic migration and is not a Play Protect fix.

Release blockers: origin check on real device, correct APK signing/developer verification, no security bypass, confirm transfer on B59 and B64 using the production origin only after explicit owner approval.
