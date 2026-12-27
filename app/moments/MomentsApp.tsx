"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readStoredText, writeStoredText } from "../browser-storage";
import { useBodyScrollLock } from "../scroll-lock";
import { MomentsHero } from "./MomentsHero";
import { ArrowLeftIcon, CloseIcon, MenuIcon, PolicyIcon, SearchIcon, SlidersIcon, SunIcon, MoonIcon, SourceIcon } from "./MomentsIcons";
import { MomentsPolicy } from "./MomentsPolicy";
import { MomentsPostCard } from "./MomentsPostCard";
import { MomentsViewer } from "./MomentsViewer";
import { DEFAULT_FILTERS, filterPosts, SOURCE_IDS } from "./moments-catalog";
import { formatDate, formatNumber, t } from "./moments-i18n";
import { GROUP_META, GROUP_ORDER, memberColor, memberGroup, memberName, membersOf } from "./moments-members";
import { activeQueryChips, parseQuery, searchPosts } from "./moments-search";
import { LOCALE_ATTR, LOCALE_KEY, nextLocale, nextTheme, resolveLocale, resolveTheme, THEME_ATTR, THEME_KEY } from "./moments-theme";
import type { MomentsCatalog, MomentsGroup, MomentsLocale, MomentsMeta, MomentsPost, MomentsSourceId, MomentsTheme } from "./moments-types";

interface MomentsAppProps {
  catalog: MomentsCatalog;
  meta: MomentsMeta;
  initialGroup: MomentsGroup | null;
}

const SOURCE_LABEL = (source: MomentsSourceId) => `source.${source}` as const;

export function MomentsApp({ catalog, meta, initialGroup }: MomentsAppProps) {
  const [locale, setLocale] = useState<MomentsLocale>("ko");
  const [theme, setTheme] = useState<MomentsTheme>("dark");
  const [group, setGroup] = useState<MomentsGroup | "all">(initialGroup ?? "all");
  const [member, setMember] = useState<string | null>(null);
  const [source, setSource] = useState<MomentsSourceId | "all">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [viewer, setViewer] = useState<{ postId: string; index: number } | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  useBodyScrollLock(menuOpen);

  useEffect(() => {
    const storedTheme = readStoredText("localStorage", THEME_KEY);
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? true;
    setTheme(resolveTheme(storedTheme.ok ? storedTheme.value : null, prefersDark));
    const storedLocale = readStoredText("localStorage", LOCALE_KEY);
    setLocale(resolveLocale(storedLocale.ok ? storedLocale.value : null));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-moments-ready", "1");
    return () => document.documentElement.removeAttribute("data-moments-ready");
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute(THEME_ATTR, theme);
    document.documentElement.setAttribute(LOCALE_ATTR, locale);
    writeStoredText("localStorage", THEME_KEY, theme);
    writeStoredText("localStorage", LOCALE_KEY, locale);
  }, [theme, locale]);

  const readUrl = useCallback(() => {
    if (typeof window === "undefined") return;
    const path = window.location.pathname.replace(/\/+$/, "");
    const nextGroup: MomentsGroup | "all" =
      path.endsWith("/IVE") ? "IVE" : path.endsWith("/KiiiKiii") ? "KiiiKiii" : path === "/moments" ? "all" : initialGroup ?? "all";
    const params = new URLSearchParams(window.location.search);
    const nextMember = params.get("member");
    const nextSource = params.get("source");
    setGroup(nextGroup);
    setMember(nextMember && memberGroup(nextMember) ? nextMember : null);
    setSource(SOURCE_IDS.find((id) => id === nextSource) ?? "all");
    setQuery(params.get("q") ?? "");
  }, [initialGroup]);

  useEffect(() => {
    readUrl();
    window.addEventListener("popstate", readUrl);
    return () => window.removeEventListener("popstate", readUrl);
  }, [readUrl]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const path = group === "all" ? "/moments" : `/moments/${group}`;
    const params = new URLSearchParams();
    if (member) params.set("member", member);
    if (source !== "all") params.set("source", source);
    if (query.trim()) params.set("q", query.trim());
    const next = `${path}${params.toString() ? `?${params}` : ""}`;
    if (`${window.location.pathname}${window.location.search}` !== next) {
      window.history.replaceState({ moments: true }, "", next);
    }
  }, [group, member, source, query]);

  const selectGroup = useCallback((next: MomentsGroup | "all") => {
    setGroup(next);
    setMember((current) => (current && next !== "all" && memberGroup(current) !== next ? null : current));
  }, []);

  const selectMember = useCallback((name: string | null) => {
    setMember((current) => (current === name ? null : name));
    if (name && name !== member) {
      const owner = memberGroup(name);
      if (owner) setGroup(owner);
    }
  }, [member]);

  function toggleTheme() {
    setTheme((current) => nextTheme(current));
  }

  function toggleLocale() {
    setLocale((current) => nextLocale(current));
  }

  const visible = useMemo(() => {
    const base = filterPosts(catalog.posts, {
      ...DEFAULT_FILTERS,
      group: group === "all" ? "all" : group,
      member: member,
      source: source,
      sort: sort,
    });
    if (!query.trim()) return base;
    return searchPosts(base, query);
  }, [catalog.posts, group, member, source, sort, query]);

  const parsedQuery = useMemo(() => parseQuery(query), [query]);
  const activePost = viewer ? catalog.posts.find((post) => post.id === viewer.postId) ?? null : null;

  function openViewer(post: MomentsPost, index: number) {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setViewer({ postId: post.id, index });
  }

  function closeViewer() {
    setViewer(null);
    window.setTimeout(() => openerRef.current?.focus?.(), 0);
  }

  function resetFilters() {
    setGroup(initialGroup ?? "all");
    setMember(null);
    setSource("all");
    setQuery("");
    setSort("newest");
  }

  const memberCount = (name: string) => meta.stats.members.find((entry) => entry.name === name)?.posts ?? 0;
  const groupCount = (id: MomentsGroup) => meta.stats.groups[id] ?? 0;

  return (
    <div className="moments-root" lang={locale} data-theme={theme} data-data-mode={meta.dataMode}>
      <div className="moments-noise" aria-hidden="true" />
      <header className="moments-header">
        <div className="moments-header-inner">
          <Link className="moments-back" href="/" aria-label={t(locale, "nav.back")}>
            <ArrowLeftIcon />
            <span>IKAHIVE</span>
          </Link>
          <div className="moments-brand">
            <p className="moments-eyebrow">{t(locale, "brand.subtitle")}</p>
            <h1>
              IKAHIVE <span>MOMENTS</span>
            </h1>
            <p className="moments-brand-note">
              {t(locale, "badge.preview")} <span aria-hidden="true">·</span> {formatNumber(meta.stats.photos, locale)} {t(locale, "hero.photos")}
            </p>
          </div>
          <div className="moments-header-tools">
            <span className={`moments-badge${meta.dataMode === "preview" ? " is-preview" : " is-live"}`}>
              {t(locale, meta.dataMode === "preview" ? "badge.preview" : "badge.live")}
            </span>
            <button type="button" className="moments-icon-btn" onClick={toggleTheme} aria-label={t(locale, theme === "dark" ? "theme.toLight" : "theme.toDark")} title={t(locale, theme === "dark" ? "theme.toLight" : "theme.toDark")}>
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
            <button type="button" className="moments-locale-btn" onClick={toggleLocale} aria-label={t(locale, "locale.switch")}>
              {t(locale, "locale.switch")}
            </button>
            <button type="button" className="moments-icon-btn moments-policy-btn" onClick={() => setPolicyOpen(true)} aria-label={t(locale, "nav.policy")} title={t(locale, "nav.policy")}>
              <PolicyIcon />
            </button>
            <button type="button" className="moments-icon-btn moments-menu-btn" onClick={() => setMenuOpen(true)} aria-label={t(locale, "menu.title")} title={t(locale, "menu.title")}>
              <MenuIcon />
            </button>
          </div>
        </div>
        <nav className="moments-nav" aria-label={t(locale, "nav.group")}>
          <Link href="/moments" className={group === "all" ? "is-active" : ""} aria-current={group === "all" ? "page" : undefined}>
            {t(locale, "nav.all")} <em>{formatNumber(meta.stats.posts, locale)}</em>
          </Link>
          {GROUP_ORDER.map((id) => (
            <Link key={id} href={`/moments/${id}`} className={group === id ? "is-active" : ""} aria-current={group === id ? "page" : undefined} style={{ ["--group-accent" as string]: GROUP_META[id].accent }}>
              {id} <em>{formatNumber(groupCount(id), locale)}</em>
            </Link>
          ))}
          <span className="moments-nav-spacer" />
          <span className="moments-nav-meta">
            {t(locale, "date.updated")} {meta.stats.latest ? formatDate(meta.stats.latest.slice(0, 10), locale) : "—"}
          </span>
        </nav>
      </header>

      <div className={`moments-strip${meta.dataMode === "preview" ? " is-preview" : ""}`}>
        <span className="moments-strip-dot" aria-hidden="true" />
        <p>{t(locale, meta.dataMode === "preview" ? "policy.preview" : "policy.live")}</p>
        <button type="button" onClick={() => setPolicyOpen(true)}>{t(locale, "nav.policy")} →</button>
        <code>{meta.snapshotVersion.slice(0, 10)}</code>
      </div>

      <main className="moments-main">
        <MomentsHero catalog={catalog} activeGroup={group} locale={locale} onSelect={selectGroup} />

        <section className="moments-toolbar" aria-label={t(locale, "search.label")}>
          <div className="moments-searchrow">
            <label className="moments-search">
              <SearchIcon />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder=""
                aria-label={t(locale, "search.label")}
                autoComplete="off"
                spellCheck={false}
              />
              {query ? (
                <button type="button" className="moments-search-clear" onClick={() => setQuery("")} aria-label={t(locale, "search.clear")}>
                  <CloseIcon />
                </button>
              ) : null}
            </label>
            <button type="button" className="moments-filter-toggle" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-controls="moments-filters">
              <SlidersIcon />
              {t(locale, filtersOpen ? "filter.close" : "filter.open")}
            </button>
            <p className="moments-count" aria-live="polite">
              <strong>{formatNumber(visible.length, locale)}</strong> {t(locale, "filter.count")}
              <span aria-hidden="true">/ {formatNumber(meta.stats.posts, locale)}</span>
            </p>
          </div>
          <p className="moments-hint">{t(locale, "search.hint")} · {t(locale, "search.operators")}</p>

          {activeQueryChips(parsedQuery).length ? (
            <div className="moments-querychips">
              {activeQueryChips(parsedQuery).map((chip) => (
                <span key={`${chip.field}-${chip.label}`}>
                  {chip.field}:{chip.label}
                </span>
              ))}
            </div>
          ) : null}

          <div className={`moments-filters${filtersOpen ? " is-open" : ""}`} id="moments-filters">
            <div className="moments-filter-row" role="group" aria-label={t(locale, "nav.group")}>
              <span className="moments-filter-label">{t(locale, "nav.group")}</span>
              <button type="button" className={`moments-chip${group === "all" ? " is-active" : ""}`} aria-pressed={group === "all"} onClick={() => selectGroup("all")}>
                {t(locale, "filter.all")}
              </button>
              {GROUP_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`moments-chip${group === id ? " is-active" : ""}`}
                  aria-pressed={group === id}
                  onClick={() => selectGroup(id)}
                  style={{ ["--chip-accent" as string]: GROUP_META[id].accent }}
                >
                  {id}
                  <em>{formatNumber(groupCount(id), locale)}</em>
                </button>
              ))}
            </div>

            {GROUP_ORDER.filter((id) => group === "all" || group === id).map((id) => (
              <div className="moments-filter-row" role="group" aria-label={`${id} ${t(locale, "nav.members")}`} key={`members-${id}`}>
                <span className="moments-filter-label">{group === "all" ? id : t(locale, "nav.members")}</span>
                <button type="button" className={`moments-chip${member === null ? " is-active" : ""}`} aria-pressed={member === null} onClick={() => selectMember(null)}>
                  {t(locale, "filter.all")}
                </button>
                {membersOf(id).map((entry) => (
                  <button
                    key={entry.name}
                    type="button"
                    className={`moments-chip moments-chip--member${member === entry.name ? " is-active" : ""}`}
                    aria-pressed={member === entry.name}
                    onClick={() => selectMember(entry.name)}
                    style={{ ["--chip-accent" as string]: memberColor(entry.name) }}
                  >
                    <span className="moments-chip-dot" aria-hidden="true" />
                    {memberName(entry.name, locale)}
                    <em>{formatNumber(memberCount(entry.name), locale)}</em>
                  </button>
                ))}
              </div>
            ))}

            <div className="moments-filter-row" role="group" aria-label={t(locale, "nav.sources")}>
              <span className="moments-filter-label">{t(locale, "nav.sources")}</span>
              <button type="button" className={`moments-chip${source === "all" ? " is-active" : ""}`} aria-pressed={source === "all"} onClick={() => setSource("all")}>
                {t(locale, "filter.all")}
              </button>
              {SOURCE_IDS.map((id) => (
                <button key={id} type="button" className={`moments-chip moments-chip--source${source === id ? " is-active" : ""}`} aria-pressed={source === id} onClick={() => setSource(id)}>
                  <span className="moments-chip-icon"><SourceIcon source={id} /></span>
                  {t(locale, SOURCE_LABEL(id))}
                  <em>{formatNumber(meta.stats.sources[id] ?? 0, locale)}</em>
                </button>
              ))}
              <span className="moments-filter-divider" aria-hidden="true" />
              <span className="moments-filter-label">{t(locale, "sort.label")}</span>
              <button type="button" className={`moments-chip${sort === "newest" ? " is-active" : ""}`} aria-pressed={sort === "newest"} onClick={() => setSort("newest")}>
                {t(locale, "filter.newest")}
              </button>
              <button type="button" className={`moments-chip${sort === "oldest" ? " is-active" : ""}`} aria-pressed={sort === "oldest"} onClick={() => setSort("oldest")}>
                {t(locale, "filter.oldest")}
              </button>
              <button type="button" className="moments-chip moments-chip--reset" onClick={resetFilters}>
                {t(locale, "filter.reset")}
              </button>
            </div>
          </div>
        </section>

        <section className="moments-grid-wrap" aria-label={t(locale, "a11y.grid")}>
          {visible.length ? (
            <div className="moments-grid" role="list">
              {visible.map((post, index) => (
                <MomentsPostCard key={post.id} post={post} locale={locale} onOpen={openViewer} index={index} />
              ))}
            </div>
          ) : (
            <div className="moments-empty">
              <p className="moments-empty-title">{t(locale, "empty.title")}</p>
              <p>{t(locale, "empty.body")}</p>
              <button type="button" className="moments-pill-link" onClick={resetFilters}>{t(locale, "filter.reset")}</button>
            </div>
          )}
        </section>
      </main>

      <footer className="moments-footer">
        <p>{t(locale, "footer.note")}</p>
        <div>
          <Link href="/">{t(locale, "footer.videos")}</Link>
          <button type="button" onClick={() => setPolicyOpen(true)}>{t(locale, "footer.policy")}</button>
        </div>
      </footer>

      {activePost && viewer ? <MomentsViewer post={activePost} startIndex={viewer.index} locale={locale} onClose={closeViewer} /> : null}
      {policyOpen ? <MomentsPolicy meta={meta} locale={locale} onClose={() => setPolicyOpen(false)} /> : null}
      {menuOpen ? (
        <div className="moments-modal moments-modal--drawer" role="dialog" aria-modal="true" aria-label={t(locale, "menu.title")}>
          <div className="moments-drawer-panel">
            <div className="moments-modal-head">
              <h2>{t(locale, "menu.title")}</h2>
              <button type="button" className="moments-icon-btn" onClick={() => setMenuOpen(false)} aria-label={t(locale, "menu.close")}>
                <CloseIcon />
              </button>
            </div>
            <nav className="moments-drawer-nav" aria-label={t(locale, "nav.group")}>
              <Link href="/moments" onClick={() => setMenuOpen(false)}>{t(locale, "nav.all")}</Link>
              {GROUP_ORDER.map((id) => (
                <Link key={id} href={`/moments/${id}`} onClick={() => setMenuOpen(false)}>{id}</Link>
              ))}
            </nav>
            <div className="moments-drawer-row">
              <span>{t(locale, "menu.theme")}</span>
              <button type="button" className="moments-pill-link" onClick={toggleTheme}>{theme === "dark" ? t(locale, "theme.toLight") : t(locale, "theme.toDark")}</button>
            </div>
            <div className="moments-drawer-row">
              <span>{t(locale, "menu.language")}</span>
              <button type="button" className="moments-pill-link" onClick={toggleLocale}>{t(locale, "locale.switch")}</button>
            </div>
            <div className="moments-drawer-row">
              <span>{t(locale, "menu.policy")}</span>
              <button type="button" className="moments-pill-link" onClick={() => { setMenuOpen(false); setPolicyOpen(true); }}>{t(locale, "nav.policy")}</button>
            </div>
            <Link className="moments-pill-link moments-drawer-videos" href="/">{t(locale, "menu.videos")}</Link>
            <p className="moments-drawer-note">{t(locale, "footer.note")}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
