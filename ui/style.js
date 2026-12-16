export default `
  :host { all: initial; color-scheme: light; }
  * { box-sizing: border-box; }
  /* The error symbol on the top corner of a wrong box */
  .mark { position: absolute; z-index: 1; width: 22px; height: 22px; padding: 0; border: 2px solid #fff; border-radius: 50%;
          background: #cf222e; color: #fff; cursor: pointer; text-align: center; box-shadow: 0 1px 4px rgba(0,0,0,.35);
          font: 800 14px/18px system-ui, sans-serif; }
  .mark.ok { background: #1a7f37; }
  .mark:focus-visible { outline: 2px solid #1668dc; outline-offset: 2px; }
  /* The explanation, next to the box the mouse is on */
  .tip { position: absolute; z-index: 2; padding: 12px 14px; background: #fff; color: #14263d; border: 1px solid #dbe6f1;
         border-top: 3px solid #d92d3a; border-radius: 12px; box-shadow: 0 1px 2px rgba(20,38,61,.08), 0 12px 32px rgba(20,38,61,.18);
         font: calc(14px * var(--s, 1))/1.45 system-ui, -apple-system, "Segoe UI", "Nirmala UI", Roboto, sans-serif; }
  .tip.file { border-top-color: #1668dc; }
  .tip.closed { display: none; }
  .head { display: flex; gap: 8px; align-items: flex-start; margin-bottom: 6px; }
  .ttl { font-weight: 700; }
  .ttl { display: block; } .headline { color: #c02531; font-size: .93em; } .headline i { position: absolute; opacity: 0; } /* the colon is for screen readers */
  .close { margin-left: auto; border: 0; background: none; color: inherit; cursor: pointer; line-height: 1; padding: 3px; border-radius: 6px; } .close:hover { background: #eef4fa; }
  .ico { flex: none; vertical-align: -3px; }
  .line { margin: 0 0 8px; }
  .line.main { display: flex; gap: 8px; } .line .ico { margin-top: 2px; color: #1668dc; }
  .line.main { background: #e4effd; border-radius: 8px; padding: 8px 10px; font-weight: 500; }
  .line.action { font-weight: 600; }
  .example { margin: 4px 0 6px; color: #5a6b80; }
  .example code { background: #eef4fa; color: #14263d; padding: 1px 5px; border-radius: 4px; font-family: ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }
  .btn { border: 0; border-radius: 6px; padding: 7px 11px; margin: 2px 0 4px; cursor: pointer; background: #1668dc; color: #fff;
         font: 600 calc(13px * var(--s, 1)) system-ui, "Nirmala UI", sans-serif; }
  .btn:disabled { opacity: .6; cursor: progress; }
  .speak { border: 1px solid #d0d7de; background: transparent; color: inherit; border-radius: 8px; padding: 5px 10px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
           font: 600 calc(13px * var(--s, 1)) system-ui, "Nirmala UI", sans-serif; }
  .morebtn { border: 0; background: none; padding: 4px 8px; cursor: pointer; color: #1668dc;
             font: 600 calc(13px * var(--s, 1)) system-ui, "Nirmala UI", sans-serif; }
  .status { font-size: 12px; color: #1a7f37; } .status.err { color: #cf222e; }
  .foot { font-size: 11px; color: #bc4c00; margin-top: 4px; }
  ul { margin: 4px 0; padding-left: 18px; } .summary { margin: 4px 0; }
  /* Live counter while typing: "Mobile number: 6 of 10 numbers" */
  .hint { position: absolute; z-index: 1; width: max-content; max-width: 320px; box-sizing: border-box; padding: 2px 10px; border-radius: 12px; background: #fffdf5; color: #1f2328;
          border: 1px solid #e3b341; font: 600 calc(13px * var(--s, 1))/1.5 system-ui, "Nirmala UI", sans-serif; pointer-events: none; }
  .hint.ok { background: #dafbe1; border-color: #1a7f37; color: #0b4a1f; }
  :host([data-contrast]) .tip, :host([data-contrast]) .hint { background: #fff; color: #000; border: 2px solid #000; border-left-width: 6px; }
  :host([data-contrast]) .line.main { background: #ffe08a; color: #000; }
  :host([data-contrast]) .headline, :host([data-contrast]) .example, :host([data-contrast]) .example code { color: #000; background: none; }
  :host([data-contrast]) .morebtn { color: #0000ee; }
`;
