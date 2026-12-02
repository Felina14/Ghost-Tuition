/** Styles for the setup screen. Tokens only: no colour, radius, font or shadow is written here (theme.md). */
export const SETUP_STYLE = `
.run-setup{max-width:960px;margin:0 auto;padding:var(--bones-space-4);color:var(--bones-text);font-family:var(--bones-font-body,system-ui,sans-serif);font-size:1rem;line-height:1.5}
.run-setup h1{font-family:var(--bones-font-display,system-ui,sans-serif);margin:0 0 var(--bones-space-2)}
.run-setup .bubble{background:var(--bones-surface);border:2px solid var(--bones-border-control);border-radius:var(--bones-radius-lg);box-shadow:var(--bones-shadow-soft);padding:var(--bones-space-3) var(--bones-space-4);font-size:1.25rem;margin:var(--bones-space-3) 0}
.run-setup .privacy{color:var(--bones-text-muted);margin:0}
.run-setup button{min-height:var(--bones-control-height);padding:0 var(--bones-space-4);border-radius:var(--bones-radius-pill);border:2px solid var(--bones-bone);background:transparent;color:var(--bones-bone);font:inherit;font-weight:700;cursor:pointer;margin:0 var(--bones-space-2) var(--bones-space-2) 0;transition:transform .12s}
.run-setup button:hover:not(:disabled){transform:translateY(-2px)}
@media (prefers-reduced-motion: reduce){.run-setup button{transition:none}}
.run-setup button:disabled{border-color:var(--bones-border-control);color:var(--bones-text-muted);cursor:not-allowed}
.run-setup .still-image-picker button:first-child{background:var(--bones-accent-warm);border-color:var(--bones-accent-warm);color:var(--bones-on-warm)}
.run-setup button:focus-visible,.run-setup .stage:focus-visible{outline:var(--bones-focus-width) solid var(--bones-focus-color);outline-offset:var(--bones-focus-offset)}
.run-setup .stage{position:relative;display:block;width:100%;max-width:720px;margin:0 auto var(--bones-space-3);border-radius:var(--bones-radius-lg);overflow:hidden;background:var(--bones-surface);box-shadow:var(--bones-shadow-soft);cursor:crosshair}
.run-setup .stage canvas{display:block;width:100%;height:auto}
.run-setup .stage[aria-disabled="true"]{cursor:default}
.run-setup .cross{display:none;position:absolute;width:40px;height:40px;margin:-20px 0 0 -20px;border:3px solid var(--bones-bone);border-radius:50%;box-shadow:0 0 0 3px var(--bones-bg);pointer-events:none}
.run-setup .cross::before,.run-setup .cross::after{content:"";position:absolute;background:var(--bones-bone);box-shadow:0 0 0 1px var(--bones-bg)}
.run-setup .cross::before{left:50%;top:-10px;bottom:-10px;width:2px;margin-left:-1px}
.run-setup .cross::after{top:50%;left:-10px;right:-10px;height:2px;margin-top:-1px}
.run-setup .cross span{position:absolute;left:44px;top:8px;background:var(--bones-surface);color:var(--bones-text);border-radius:var(--bones-radius-sm);padding:0 var(--bones-space-2);font-size:.875rem;white-space:nowrap}
.run-setup .stage:focus-visible .cross,.run-setup .stage.keyboard .cross{display:block}
.run-setup .tray{list-style:none;display:flex;flex-wrap:wrap;gap:var(--bones-space-3);padding:0;margin:var(--bones-space-3) 0}
.run-setup .tray li{background:var(--bones-surface);border-radius:var(--bones-radius-md);padding:var(--bones-space-3);box-shadow:var(--bones-shadow-soft);max-width:100%}
.run-setup .tray canvas{display:block;max-width:100%;height:96px;width:auto;margin-bottom:var(--bones-space-2);background-image:linear-gradient(45deg,var(--bones-border) 25%,transparent 25%,transparent 75%,var(--bones-border) 75%),linear-gradient(45deg,var(--bones-border) 25%,transparent 25%,transparent 75%,var(--bones-border) 75%);background-size:16px 16px;background-position:0 0,8px 8px;background-color:var(--bones-text-muted);border-radius:var(--bones-radius-sm)}
.run-setup .tray .tap-again{display:block;margin:var(--bones-space-2) 0 0}
.run-setup .tray li.redo{outline:3px dashed var(--bones-accent-warm);outline-offset:2px}
.run-setup .tools-panel{background:var(--bones-surface);border-radius:var(--bones-radius-md);padding:var(--bones-space-3);margin-top:var(--bones-space-2)}
.run-setup .scenes{list-style:none;display:flex;flex-wrap:wrap;gap:var(--bones-space-3);padding:0;margin:0 0 var(--bones-space-3)}
.run-setup .scenes li{flex:1 1 200px;max-width:300px}
.run-setup .scene-button{display:block;width:100%;height:auto;padding:var(--bones-space-2);border-radius:var(--bones-radius-md);background:var(--bones-surface);text-align:center;margin:0}
.run-setup .scene-button img{display:block;width:100%;height:auto;border-radius:var(--bones-radius-sm);margin-bottom:var(--bones-space-2)}
.run-setup .own-photo{display:flex;flex-direction:column;gap:var(--bones-space-2);padding:var(--bones-space-3);border:2px solid var(--bones-bone);border-radius:var(--bones-radius-md);background:var(--bones-surface)}
.run-setup .own-photo .own-title{font-family:var(--bones-font-display,system-ui,sans-serif);font-weight:700;font-size:1.25rem}
.run-setup .own-photo .still-image-picker button{display:block;width:100%;margin:0 0 var(--bones-space-2)}
.run-setup .scene-desc{display:block;color:var(--bones-text-muted);font-size:.875rem;margin-top:var(--bones-space-2)}
.run-setup h2{font-family:var(--bones-font-display,system-ui,sans-serif);font-size:1.25rem;margin:var(--bones-space-3) 0 var(--bones-space-2)}
.run-setup .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Fitted into the lesson's work area (SetupScreen.layout): no panel, nothing cut, nothing scrolls on a wide room. */
.run-setup.fit{box-sizing:border-box;height:var(--run-setup-h);max-width:none;margin:0;padding:0;display:flex;flex-direction:column;overflow:hidden}
.run-setup.fit h1{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.run-setup.fit .bubble{background:none;border:0;box-shadow:none;border-radius:0;padding:0;margin:0 0 var(--bones-space-2);font-size:1.125rem;line-height:1.5}
.run-setup.fit .choose h2{margin:0 0 var(--bones-space-2);font-size:1.125rem}
.run-setup.fit .scenes{flex-wrap:nowrap;align-items:stretch;margin:0}
.run-setup.fit .scenes li{flex:1 1 0;max-width:none;min-width:0}
.run-setup.fit .scene-button img{height:var(--run-thumb-h);object-fit:cover}
.run-setup.fit .tap-row{display:flex;gap:var(--bones-space-3);align-items:flex-start;flex:1 1 auto;min-height:0}
.run-setup.fit .stage{flex:0 0 auto;width:auto;max-width:var(--run-photo-w);margin:0}
.run-setup.fit .stage canvas{width:auto;max-width:var(--run-photo-w);max-height:var(--run-photo-h)}
.run-setup.fit .tray{flex:0 0 var(--run-tray-w);width:var(--run-tray-w);flex-direction:column;flex-wrap:nowrap;gap:var(--bones-space-2);margin:0}
.run-setup.fit .tray li{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:var(--bones-space-2);align-items:center;padding:var(--bones-space-2)}
.run-setup.fit .tray li canvas{grid-row:span 3;height:64px;margin:0}
.run-setup.fit .tray .tap-again{margin:var(--bones-space-1) 0 0}
.run-setup.fit .tray li > p{margin:0}
.run-setup.fit.compact{overflow-y:auto}
.run-setup.fit.compact .scenes{flex-wrap:wrap}
.run-setup.fit.compact .scenes li{flex:1 1 calc(50% - var(--bones-space-3))}
.run-setup.fit.compact .scene-desc{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.run-setup.fit.compact .tap-row{flex-direction:column}
.run-setup.fit.compact .tray{flex-direction:row;width:100%}
`;
