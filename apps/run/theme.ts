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
