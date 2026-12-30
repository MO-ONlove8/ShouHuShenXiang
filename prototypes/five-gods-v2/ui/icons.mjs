// PROTOTYPE - NOT FOR PRODUCTION
// Original code-authored vector marks. They are presentation only.
const paths = {
  wind: '<path d="M5 9h12c5 0 5-6 1-6-2 0-3 1-3 3M3 13h17c5 0 5 7 0 7-2 0-3-1-3-3M7 17h5"/>',
  thunder: '<path d="m14 2-9 12h7l-2 8 10-13h-7z"/>',
  water: '<path d="M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13Z"/><path d="M8 15c0 2 1 3 3 3"/>',
  fire: '<path d="M13 2c2 6-3 7-1 10 1-2 3-3 4-4 5 5 5 14-4 14S2 13 7 8c-1 4 1 5 2 5-2-5 2-7 4-11Z"/>',
  ice: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 3 4-3M8 20l4-3 4 3M3 11l5-1-1-5M21 13l-5 1 1 5M3 13l5 1-1 5M21 11l-5-1 1-5"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  settings: '<path d="m9 3-1 3-3 1-2 4 2 3v3l4 3 3-1 3 1 4-3v-3l2-3-2-4-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="m12 6 4 6-4 6-4-6Z"/>',
  summon: '<path d="M4 20h16M6 17V6l6-4 6 4v11M9 17V9l3-2 3 2v8M12 10v5M9.5 12.5h5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  unlock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.6-1.8"/>',
  check: '<path d="m5 12 5 5L20 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  refresh: '<path d="M20 8a9 9 0 1 0 0 8M20 3v6h-6"/>',
  double: '<rect x="3" y="3" width="12" height="16" rx="2"/><path d="M18 6h3v15H9v-1M7 9h4M9 7v4"/>',
  star: '<path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1Z"/>',
  team: '<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/><path d="m4 4 2 2m12 12 2 2M20 4l-2 2M6 18l-2 2"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  shield: '<path d="m12 2 9 4v7c0 5-6 8-9 10-3-2-9-5-9-10V6Z"/><path d="m7 12 3 3 7-7"/>',
};
export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name] ?? paths.star}</svg>`;
}
export function godPortrait(god) {
  const crowns={wind:'m12 15-5-8 13 4 6-8 6 8 13-4-5 8Z',thunder:'m13 14 1-9 10 3 6-7-1 8 10-3 1 8Z',water:'M14 15C16 10 23 8 26 1c3 7 10 9 12 14Z',fire:'M13 15 18 4l3 7 6-10 4 9 6-5 2 10Z',ice:'m13 15 3-11 5 8 5-11 5 11 5-8 3 11Z'};
  return `<svg class="god-portrait" viewBox="0 0 52 56" aria-hidden="true" focusable="false"><path class="portrait-shadow" d="M6 51 12 43h28l6 8-20 4Z"/><path class="portrait-body" d="m15 29 11-6 11 6 5 20H10Z"/><path class="portrait-trim" d="m21 31 5 5 5-5-5 15Z"/><path class="portrait-head" d="m16 12 10-7 10 7 2 13-12 8-12-8Z"/><path class="portrait-crown" d="${crowns[god]??crowns.wind}"/><path class="portrait-face" d="M19 21h4m6 0h4M24 26h4"/><g class="portrait-symbol" transform="translate(19 34) scale(.58)">${paths[god] ?? paths.star}</g></svg>`;
}
export function statueArtwork() {
  return '<svg class="statue-art" viewBox="0 0 120 124" aria-hidden="true" focusable="false"><ellipse class="statue-shadow" cx="60" cy="110" rx="46" ry="8"/><path class="statue-base" d="m27 96-12 12 11 9h68l11-9-12-12Z"/><path class="statue-body" d="m38 57 22-10 22 10 10 43H28Z"/><path class="statue-trim" d="m60 67 11 13-11 15-11-15Z"/><path class="statue-head" d="m41 22 19-9 19 9 8 23-13 17H46L33 45Z"/><path class="statue-crown" d="m42 23 5-17h26l5 17Z"/><path class="statue-face" d="M44 40h10m12 0h10M57 48h6"/></svg>';
}
