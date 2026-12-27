"use client";

import { useEffect, useRef } from "react";
import { useBodyScrollLock } from "../scroll-lock";
import { CheckIcon, CloseIcon, SourceIcon } from "./MomentsIcons";
import { formatNumber, t } from "./moments-i18n";
import type { MomentsLocale, MomentsMeta, MomentsSourceId } from "./moments-types";

interface PolicyProps {
  meta: MomentsMeta;
  locale: MomentsLocale;
  onClose: () => void;
}

export function MomentsPolicy({ meta, locale, onClose }: PolicyProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useBodyScrollLock(true);
  useEffect(() => {
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="moments-modal" role="dialog" aria-modal="true" aria-labelledby="moments-policy-title">
      <div className="moments-modal-panel">
        <div className="moments-modal-head">
          <div>
            <p className="moments-eyebrow">{t(locale, "brand.title")}</p>
            <h2 id="moments-policy-title">{t(locale, "policy.title")}</h2>
          </div>
          <button ref={closeRef} type="button" className="moments-icon-btn" onClick={onClose} aria-label={t(locale, "policy.close")}>
            <CloseIcon />
          </button>
        </div>

        <p className={`moments-mode-banner${meta.dataMode === "preview" ? " is-preview" : ""}`}>
          <strong>{t(locale, "policy.mode")}:</strong> {t(locale, meta.dataMode === "preview" ? "policy.preview" : "policy.live")}
        </p>
        <p className="moments-policy-body">{t(locale, "policy.body")}</p>

        <dl className="moments-policy-stats">
          <div><dt>{t(locale, "policy.verified")}</dt><dd>{formatNumber(meta.stats.posts, locale)}</dd></div>
          <div><dt>{t(locale, "hero.photos")}</dt><dd>{formatNumber(meta.stats.photos, locale)}</dd></div>
          <div><dt>{t(locale, "policy.pending")}</dt><dd>{formatNumber(meta.pendingGrants, locale)}</dd></div>
          <div><dt>{t(locale, "policy.rejected")}</dt><dd>{formatNumber(meta.rejected.length, locale)}</dd></div>
          <div><dt>{t(locale, "policy.duplicates")}</dt><dd>{formatNumber(meta.duplicates, locale)}</dd></div>
          <div><dt>{t(locale, "policy.merged")}</dt><dd>{formatNumber(meta.merged, locale)}</dd></div>
        </dl>

        <section className="moments-policy-section">
          <h3>{t(locale, "policy.sources")}</h3>
          <div className="moments-policy-sources">
            {meta.sources.map((source) => (
              <article key={source.id} className="moments-policy-source">
                <header style={{ ["--source-accent" as string]: source.accent }}>
                  <span className="moments-policy-source-icon"><SourceIcon source={source.id as MomentsSourceId} /></span>
                  <span>{source.label}</span>
                </header>
                <ul>
                  {source.accounts.map((account) => (
                    <li key={`${source.id}-${account.account}`}>
                      <a href={account.url} target="_blank" rel="noreferrer noopener">@{account.account}</a>
                      <span>{account.group}</span>
                      <span className={`moments-handle${account.handleVerified ? " is-verified" : ""}`}>
                        {account.handleVerified ? <CheckIcon /> : null}
                        {t(locale, account.handleVerified ? "policy.confirmed" : "policy.unconfirmed")}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="moments-policy-section">
          <h3>{t(locale, "policy.grants")}</h3>
          <div className="moments-policy-table" role="table" aria-label={t(locale, "policy.grants")}>
            <div className="moments-policy-row moments-policy-row--head" role="row">
              <span role="columnheader">{t(locale, "policy.account")}</span>
              <span role="columnheader">{t(locale, "policy.basis")}</span>
              <span role="columnheader">{t(locale, "policy.grantStatus")}</span>
            </div>
            {meta.policy.map((grant) => (
              <div className="moments-policy-row" role="row" key={grant.id} data-status={grant.status}>
                <span role="cell">
                  <strong>{grant.account}</strong>
                  <em>{t(locale, `source.${grant.source}` as "source.instagram")} · {grant.groups.join(", ")}</em>
                </span>
                <span role="cell">{grant.basis}</span>
                <span role="cell" className={`moments-grant-status is-${grant.status}`}>{grant.status}</span>
              </div>
            ))}
          </div>
          <p className="moments-policy-note">
            {t(locale, "policy.version")}: <code>{meta.snapshotVersion}</code>
          </p>
        </section>
      </div>
    </div>
  );
}
