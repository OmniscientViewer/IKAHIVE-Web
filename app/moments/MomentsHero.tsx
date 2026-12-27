"use client";

import { t, formatNumber } from "./moments-i18n";
import { GROUP_META, membersOf } from "./moments-members";
import type { MomentsCatalog, MomentsGroup, MomentsLocale, MomentsPost } from "./moments-types";

interface HeroProps {
  catalog: MomentsCatalog;
  activeGroup: MomentsGroup | "all";
  locale: MomentsLocale;
  onSelect: (group: MomentsGroup | "all") => void;
}

function latestFor(posts: MomentsPost[], group: MomentsGroup): MomentsPost[] {
  return posts.filter((post) => post.group === group).slice(0, 3);
}

export function MomentsHero({ catalog, activeGroup, locale, onSelect }: HeroProps) {
  const groups: MomentsGroup[] = ["IVE", "KiiiKiii"];
  return (
    <section className={`moments-hero moments-hero--${activeGroup === "all" ? "split" : "focused"}`} aria-label={t(locale, "a11y.hero")} data-active-group={activeGroup}>
      {groups.map((group) => {
        const meta = GROUP_META[group];
        const posts = latestFor(catalog.posts, group);
        const stats = catalog.stats.groups[group];
        const active = activeGroup === group;
        return (
          <button
            key={group}
            type="button"
            className={`moments-hero-pane moments-hero-pane--${group.toLowerCase()}`}
            data-group={group}
            data-expanded={active ? "true" : "false"}
            aria-pressed={active}
            aria-label={`${meta.label} — ${active ? t(locale, "hero.collapse") : t(locale, "hero.expand")}`}
            onClick={() => onSelect(active ? "all" : group)}
            style={{ ["--group-accent" as string]: meta.accent, ["--group-deep" as string]: meta.deep, ["--group-glow" as string]: meta.glow }}
          >
            <span className="moments-hero-veil" aria-hidden="true" />
            {posts.length ? (
              <span className="moments-hero-collage" aria-hidden="true">
                {posts.map((post, index) => (
                  <img
                    key={post.id}
                    src={post.media[0]?.thumb?.path ?? post.media[0]?.original.path}
                    alt=""
                    width={post.media[0]?.thumb?.width ?? 360}
                    height={post.media[0]?.thumb?.height ?? 450}
                    style={{ ["--stack" as string]: String(index) }}
                  />
                ))}
              </span>
            ) : null}
            <span className="moments-hero-copy">
              <span className="moments-hero-kicker">
                {formatNumber(stats, locale)} {t(locale, "hero.posts")}
                <span className="moments-hero-dot" aria-hidden="true">·</span>
                {formatNumber(
                  catalog.posts.filter((post) => post.group === group).reduce((total, post) => total + post.media.length, 0),
                  locale,
                )}{" "}
                {t(locale, "hero.photos")}
              </span>
              <span className="moments-hero-title">{meta.label}</span>
              <span className="moments-hero-tagline">{meta.tagline[locale]}</span>
              <span className="moments-hero-members">
                {membersOf(group).map((member) => (
                  <span key={member.name} className="moments-hero-member" style={{ ["--member-color" as string]: member.color }}>
                    <span className="moments-hero-member-dot" aria-hidden="true" />
                    {locale === "en" ? member.english : member.name}
                  </span>
                ))}
              </span>
              <span className="moments-hero-action">
                {t(locale, "hero.enter")}
                <span aria-hidden="true">→</span>
              </span>
            </span>
            <span className="moments-hero-index" aria-hidden="true">{group === "IVE" ? "01" : "02"}</span>
          </button>
        );
      })}
    </section>
  );
}
