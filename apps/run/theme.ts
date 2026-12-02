// The Photo Run theme (theme.md; photo-run Req 5.1). Decoration only, scoped to this App's work area. Every value is a shared token (--bones-*):
// it overrides no colour, radius, font or shadow, so the dark background, the bone-white characters and the amber `--bones-accent-warm` accent
// come from the Skeleton. The decoration is static (no animation), so nothing changes under prefers-reduced-motion.

/** The theme as CSS text. The work view puts it in a `<style>` inside its own element, so it reaches nothing outside Photo Run. */
export const RUN_THEME_CSS = `
.run-work{color:var(--bones-text);font-family:var(--bones-font-body,system-ui,sans-serif)}
.run-work h1,.run-work h2,.run-work button,.run-work .run-demo-label{font-family:var(--bones-font-display,system-ui,sans-serif)}
.run-work .playfield{border:2px solid var(--bones-border-control)}
.run-work .run-demo-label{color:var(--bones-bone);text-align:center}
.run-work .run-header{position:relative;isolation:isolate}
.run-work .run-header::after{content:'';position:absolute;z-index:-1;inset-block:0;inset-inline-end:var(--bones-space-3);width:var(--bones-space-5);background:radial-gradient(circle at 50% 60%,var(--bones-accent-warm) 0 22%,transparent 26%);opacity:.35;pointer-events:none}
`;

/** The accent this App uses: the Skeleton's amber, unchanged. Named so tests can check no other accent is set. */
export const RUN_ACCENT_TOKEN = '--bones-accent-warm';

/**
 * The colours of the Photo Run scene, as decoration tokens (photo-run-polish Req 6). The Skeleton has no token for them: the ground, the
 * road, the shadow and the outline of the heads-up text. Values are starting values to judge by eye. The scene reads each one through
 * runToken, and the bone-white text on every one of them is at least 4.5:1 (a test computes it).
 */
export const RUN_TOKENS = {
  '--run-ground-far': '#101a3a',
  '--run-ground-near': '#0f2a22',
  '--run-road-far': '#2a1f55',
  '--run-road-near': '#4a3a8a',
  '--run-shadow': '#000000',
  '--run-hud-outline': '#0d0b1e',
} as const;

export type RunTokenName = keyof typeof RUN_TOKENS;

/** The tokens as one CSS rule scoped to the Photo Run work area. Kept apart from RUN_THEME_CSS, which holds no colour of its own. */
export const RUN_TOKENS_CSS = `.run-work{${Object.entries(RUN_TOKENS).map(([k, v]) => `${k}:${v}`).join(';')}}`;

/** A run token's value: the computed value where the page sets it, otherwise the starting value above (the dev page has no work area around it). */
export function runToken(read: (name: string) => string, name: RunTokenName): string {
  const v = read(name).trim();
  return v.length > 0 ? v : RUN_TOKENS[name];
}
