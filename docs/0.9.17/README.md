# 0.9.17 — Mobile Web Shorts viewer

Captured with `tests/chrome-cdp.mjs` at 390×844 and 360×640; the embed shows YouTube's own
"Video unavailable" state because the sandbox has no network, which does not affect layout.

| Measurement | before | after |
|---|---|---|
| Player frame | 265×471 at top 219 | 374×665 at top 119 |
| Frame fills the stage | no (fixed 265px) | yes (9:16 inside `[min(100cqw, 100cqh*9/16)]`) |
| Close affordance | 52×44 pill labelled `✕ 닫기` | 44×44 button, 18px X icon, `aria-label="닫기"` |
| Action rail | own 44px column beside the video | floats over the video's right edge with a scrim |
| Native player fullscreen (`fs=0`) | enabled | suppressed, so the embedded player is the only player |
| Mini-player enlargement in Shorts | available | disabled (one playback surface only) |

Screenshots: `shorts-web-before-390x844.png`, `shorts-web-after-390x844.png`,
`shorts-web-after-clean-390x844.png`, `shorts-web-after-clean-360x640.png`.

The official YouTube controls, the `playsinline` embed, long-form mobile playback and every
existing data pipeline are unchanged.
