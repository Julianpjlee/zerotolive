// 自己畫的線條圖示。內容只能用名稱從這裡選，不能帶自己的圖。
const PATHS = {
  cup: `<path d="M16 26h28v12a12 12 0 0 1-12 12h-4a12 12 0 0 1-12-12z"/><path d="M44 30h4a6 6 0 0 1 0 12h-4"/><path d="M24 11c-3 4 3 5 0 9M34 11c-3 4 3 5 0 9"/><path d="M12 55h36"/>`,
  bun: `<path d="M12 38a20 17 0 0 1 40 0z"/><path d="M10 38h44v5a7 7 0 0 1-7 7H17a7 7 0 0 1-7-7z"/><path d="M25 29l3-5M36 29l3-5"/>`,
  swirl: `<circle cx="32" cy="32" r="21"/><path d="M32 32a4 4 0 1 1 4 4 8 8 0 1 1-8-8 12 12 0 1 1 12 12"/>`,
  bowl: `<path d="M10 30h44a22 22 0 0 1-44 0z"/><path d="M22 55h20"/><path d="M26 11c-3 4 3 6 0 10M38 11c-3 4 3 6 0 10"/>`,
  leaf: `<path d="M14 50c0-22 14-36 36-36 0 22-14 36-36 36z"/><path d="M14 50l22-22"/>`,
  sparkle: `<path d="M26 9l4 15 15 4-15 4-4 15-4-15-15-4 15-4z"/><path d="M48 38l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>`,
  calendar: `<rect x="10" y="14" width="44" height="40" rx="6"/><path d="M10 26h44M22 8v10M42 8v10"/><path d="M23 40l6 6 12-12"/>`,
  box: `<path d="M8 22l24-10 24 10v24L32 56 8 46z"/><path d="M8 22l24 10 24-10M32 32v24"/>`,
  snow: `<path d="M32 8v48M11 20l42 24M53 20L11 44"/><path d="M26 13l6 6 6-6M26 51l6-6 6 6"/>`,
  home: `<path d="M9 30L32 11l23 19"/><path d="M16 25v28h32V25"/><path d="M27 53V38h10v15"/>`,
  book: `<path d="M32 18c-6-5-14-6-22-4v34c8-2 16-1 22 4 6-5 14-6 22-4V14c-8-2-16-1-22 4z"/><path d="M32 18v34"/>`,
  pencil: `<path d="M44 10l10 10-30 30-13 3 3-13z"/><path d="M38 16l10 10"/>`,
  gift: `<rect x="10" y="26" width="44" height="28" rx="4"/><path d="M8 18h48v8H8zM32 18v36"/><path d="M32 18c-4-10-16-8-12-2 2 3 8 2 12 2zm0 0c4-10 16-8 12-2-2 3-8 2-12 2z"/>`,
  camera: `<rect x="8" y="20" width="48" height="32" rx="6"/><circle cx="32" cy="36" r="9"/><path d="M22 20l4-8h12l4 8"/>`,
  tool: `<path d="M40 10a12 12 0 0 0-11 17L10 46l8 8 19-19a12 12 0 0 0 17-11l-8 6-6-2-2-6z"/>`,
  star: `<path d="M32 9l7 14.5 16 2-12 11 3 15.5-14-8-14 8 3-15.5-12-11 16-2z"/>`,
};

export const ICONS = Object.keys(PATHS);

export const icon = (name) =>
  Object.hasOwn(PATHS, name)
    ? `<svg class="icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`
    : "";
