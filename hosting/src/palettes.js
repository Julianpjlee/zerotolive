// 配色：一組配色只寫幾個「種子」顏色，其餘（次要的字、線、卡片、按鈕）用算的，
// 而且算的時候就保證對比夠（WCAG：內文 4.5 以上），所以新增配色不用一個一個手調。
//
// 一個網站有五種「底」（surface），每一區用其中一種；區塊的樣式只用下面這一組變數，不管自己在哪一種底上：
//   --bg 底色　--ink 字　--muted 次要的字　--line 線　--mark 強調色的字　--btn／--on-btn 按鈕
//   --card／--on-card／--card-muted／--card-mark／--card-line 浮在底上的卡片
// 五種底：bg（一般）、band（換一個色調的那一區）、inv（反過來：淺色配色是深的，深色配色是紙白）、
// accent（整塊強調色）、scrim（壓在照片上的那一層，永遠是深的）。
//
// 加一個配色：在 SEEDS 加一列（名稱不可以重複，也不要改舊的名稱——存起來的內容用名稱指它）：
//   label 給客戶看的名稱、kind（light 淺色／dark 深色／sat 鮮豔）、bg／ink 底與字、accent／onAccent 強調色與它上面的字、
//   band／bandInk、inv／invInk；mark（選填）：強調色當字用時太淡，就指定另一個顏色。
//   brand／on 是分頁小圖示與 theme-color 用的兩個顏色。
// 然後跑 tests/look.test.js：每一種底的每一組字／底都會算對比。

const SEEDS = {
  // 淺色
  washi: { label: "紙白配朱紅", kind: "light", bg: "#f5f1e8", ink: "#23201b", accent: "#b3261e", onAccent: "#fbf7ee", band: "#e9e2d2", bandInk: "#23201b", inv: "#2a2520", invInk: "#f5f1e8", card: "#fbf8f1", brand: "#b3261e", on: "#fbf7ee" },
  aizome: { label: "藍染", kind: "light", bg: "#eef0f0", ink: "#14263d", accent: "#a8322a", onAccent: "#f6f1ea", band: "#dde3e8", bandInk: "#14263d", inv: "#1b2f4b", invInk: "#eef1f3", card: "#f9fafa", brand: "#1b2f4b", on: "#f1f3f4" },
  matcha: { label: "抹茶", kind: "light", bg: "#f2f2e4", ink: "#262f1d", accent: "#a4401c", onAccent: "#f8f3e6", band: "#e2e5cc", bandInk: "#262f1d", inv: "#33422a", invInk: "#eff1df", card: "#fafaf0", brand: "#3a4a2a", on: "#f3f4e6" },
  sage: { label: "鼠尾草綠", kind: "light", bg: "#f6f5ef", ink: "#2c372d", accent: "#4f6a4c", onAccent: "#f6f5ef", band: "#dfe5d6", bandInk: "#2c372d", inv: "#2f3d30", invInk: "#f1f3ea", card: "#fdfdf9", brand: "#5d7358", on: "#f6f5ef" },
  mist: { label: "霧藍", kind: "light", bg: "#f3f5f7", ink: "#22303a", accent: "#3c6582", onAccent: "#f3f5f7", band: "#d8e3ea", bandInk: "#22303a", inv: "#24353f", invInk: "#eef3f6", card: "#ffffff", brand: "#446a85", on: "#f3f5f7" },
  lilac: { label: "淡紫", kind: "light", bg: "#f6f3f7", ink: "#32263a", accent: "#765490", onAccent: "#f9f5fb", band: "#e3d9ea", bandInk: "#32263a", inv: "#3a2b45", invInk: "#f4eef7", card: "#fffdff", brand: "#7a5a93", on: "#f6f3f7" },
  klein: { label: "白底配寶藍", kind: "light", bg: "#ffffff", ink: "#0a0a0a", accent: "#1437ff", onAccent: "#ffffff", band: "#f0f0f2", bandInk: "#0a0a0a", inv: "#0a0a0a", invInk: "#ffffff", card: "#f6f6f8", brand: "#1437ff", on: "#ffffff" },
  vermilion: { label: "米白配朱紅", kind: "light", bg: "#f7f5f0", ink: "#121110", accent: "#e8371d", onAccent: "#fffaf3", band: "#ebe8e0", bandInk: "#121110", inv: "#161514", invInk: "#f7f5f0", card: "#fffefb", brand: "#e8371d", on: "#f7f5f0" },
  signal: { label: "黑配警示黃", kind: "light", bg: "#ecebe4", ink: "#111111", accent: "#ffd400", onAccent: "#111111", mark: "#111111", band: "#f7f6f1", bandInk: "#111111", inv: "#111111", invInk: "#f7f6f1", card: "#f7f6f1", brand: "#111111", on: "#ffd400" },
  brick: { label: "磚橘", kind: "light", bg: "#eae3da", ink: "#2a1612", accent: "#ff7a4d", onAccent: "#2a1612", band: "#f8f3ec", bandInk: "#2a1612", inv: "#2a1612", invInk: "#f8f3ec", card: "#f8f3ec", brand: "#2a1612", on: "#ff7a4d" },
  kraft: { label: "牛皮紙配墨綠", kind: "light", bg: "#e4d6bc", ink: "#231d15", accent: "#1c4a3a", onAccent: "#f3ead8", band: "#d8c7a7", bandInk: "#231d15", inv: "#1c4a3a", invInk: "#f3ead8", card: "#efe4cf", brand: "#1c4a3a", on: "#f3ead8" },
  sakura: { label: "櫻花粉", kind: "light", bg: "#fbf1f0", ink: "#3a1f28", accent: "#c8415f", onAccent: "#fff7f6", band: "#f6dcdf", bandInk: "#3a1f28", inv: "#57293a", invInk: "#fbf1f0", card: "#fffaf9", brand: "#c8415f", on: "#fff7f6" },
  // 深色
  ember: { label: "炭黑配琥珀", kind: "dark", bg: "#14110e", ink: "#f3eadb", accent: "#f0a737", onAccent: "#1a1208", band: "#1f1a15", bandInk: "#f3eadb", inv: "#f3eadb", invInk: "#1a1510", card: "#262019", brand: "#14110e", on: "#f0a737" },
  wine: { label: "酒紅", kind: "dark", bg: "#1f0d14", ink: "#f7e8e3", accent: "#f4a08c", onAccent: "#2a0d12", band: "#2b131d", bandInk: "#f7e8e3", inv: "#f7e8e3", invInk: "#2a0f17", card: "#351a25", brand: "#2a0f17", on: "#f4a08c" },
  pine: { label: "墨綠", kind: "dark", bg: "#0e1c18", ink: "#e9efe6", accent: "#e6c86e", onAccent: "#16200f", band: "#152820", bandInk: "#e9efe6", inv: "#eaeede", invInk: "#10201a", card: "#1c3229", brand: "#0e1c18", on: "#e6c86e" },
  noir: { label: "黑底", kind: "dark", bg: "#0c0c0c", ink: "#f4f3ef", accent: "#ff5a36", onAccent: "#0c0c0c", band: "#1a1a19", bandInk: "#f4f3ef", inv: "#f4f3ef", invInk: "#0c0c0c", card: "#232322", brand: "#0c0c0c", on: "#ff5a36" },
  midnight: { label: "深夜藍", kind: "dark", bg: "#131a2a", ink: "#efe7d6", accent: "#e0b04a", onAccent: "#1b1d24", band: "#1a2338", bandInk: "#efe7d6", inv: "#f4efe3", invInk: "#1b1d24", card: "#232e47", brand: "#131a2a", on: "#e0b04a" },
  moss: { label: "深苔綠", kind: "dark", bg: "#1a231e", ink: "#ece8d9", accent: "#e3a27c", onAccent: "#1c211d", band: "#222d27", bandInk: "#ece8d9", inv: "#f3efe2", invInk: "#1c211d", card: "#2b3831", brand: "#1a231e", on: "#e3a27c" },
  bordeaux: { label: "酒紅牆", kind: "dark", bg: "#2a1418", ink: "#f3e7dc", accent: "#e7c27a", onAccent: "#27171a", band: "#351a1f", bandInk: "#f3e7dc", inv: "#f5eee2", invInk: "#27171a", card: "#412228", brand: "#2a1418", on: "#e7c27a" },
  // 鮮豔
  tomato: { label: "番茄紅", kind: "sat", bg: "#fff3dc", ink: "#241a12", accent: "#e2412b", onAccent: "#fff3dc", band: "#ffc83d", bandInk: "#241a12", inv: "#2346d6", invInk: "#fff3dc", card: "#fffaf0", brand: "#e2412b", on: "#fff3dc" },
  lemon: { label: "檸檬黃", kind: "sat", bg: "#fffaf0", ink: "#1b1a3a", accent: "#ffd23f", onAccent: "#1b1a3a", mark: "#2a3bd9", band: "#bfe7d2", bandInk: "#1b1a3a", inv: "#2a3bd9", invInk: "#fffaf0", card: "#ffffff", brand: "#ffd23f", on: "#1b1a3a" },
  mint: { label: "薄荷綠", kind: "sat", bg: "#fff6e4", ink: "#20241f", accent: "#12805f", onAccent: "#fff6e4", band: "#ffb9c8", bandInk: "#2b1420", inv: "#2b1420", invInk: "#fff6e4", card: "#fffbf2", brand: "#12805f", on: "#fff6e4" },
  blueprint: { label: "藍圖", kind: "sat", bg: "#0d2f73", ink: "#f1f5ff", accent: "#ffd84a", onAccent: "#0b204e", band: "#123c8c", bandInk: "#f1f5ff", inv: "#f1f5ff", invInk: "#0b204e", card: "#1a48a3", brand: "#123c8c", on: "#ffd84a" },
  cobalt: { label: "鈷藍配橘", kind: "sat", bg: "#2440d8", ink: "#fdf6e3", accent: "#ff8a4c", onAccent: "#1a1208", band: "#1c34b8", bandInk: "#fdf6e3", inv: "#fdf6e3", invInk: "#16226e", card: "#3350e6", brand: "#2440d8", on: "#fdf6e3" },
  mango: { label: "芒果黃", kind: "sat", bg: "#ffb627", ink: "#231a05", accent: "#231a05", onAccent: "#ffb627", band: "#ffd071", bandInk: "#231a05", inv: "#231a05", invInk: "#ffc44d", card: "#ffcb5c", brand: "#ffb627", on: "#231a05" },
};

// ---------- 顏色的計算 ----------
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hex = (parts) => `#${parts.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, "0")).join("")}`;
// a 佔 amount、b 佔其餘。
export const mix = (a, b, amount) => hex(rgb(a).map((value, index) => value * amount + rgb(b)[index] * (1 - amount)));
export const luminance = (color) => {
  const [r, g, b] = rgb(color).map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// 把 color 往 toward（通常是那個底上的字色）推，推到和 on 的對比至少 ratio；還不夠就往黑或白推。
function ensure(color, on, ratio, toward) {
  // 往哪邊推：toward 比底深就往黑，比底淺就往白（看的是字本來在底的哪一邊，不是底本身深不深）。
  const end = luminance(toward) <= luminance(on) ? "#000000" : "#ffffff";
  for (const target of [toward, end, end === "#000000" ? "#ffffff" : "#000000"]) {
    for (let step = 0; step <= 20; step += 1) {
      const candidate = mix(target, color, step / 20);
      if (contrast(candidate, on) >= ratio) return candidate;
    }
  }
  return end;
}

// 一種底的整組變數。card：浮在這個底上的卡片的顏色。
function surface({ bg, ink, accent, onAccent, mark, card, cardInk }) {
  const text = ensure(ink, bg, 4.6, ink);
  const onCard = ensure(cardInk ?? ink, card, 4.6, cardInk ?? ink);
  // 強調色和底分得開就拿來當按鈕，不然按鈕用字的顏色。
  const loud = contrast(accent, bg) >= 1.8;
  return {
    bg,
    ink: text,
    muted: ensure(mix(text, bg, 0.62), bg, 4.6, text),
    line: mix(text, bg, 0.2),
    mark: ensure(mark ?? accent, bg, 4.6, text),
    btn: loud ? accent : text,
    "on-btn": loud ? ensure(onAccent, accent, 4.6, onAccent) : bg,
    card,
    "on-card": onCard,
    "card-muted": ensure(mix(onCard, card, 0.62), card, 4.6, onCard),
    "card-mark": ensure(mark ?? accent, card, 4.6, onCard),
    "card-line": mix(onCard, card, 0.2),
  };
}

// 強調色要當底（按鈕、整塊強調色的那一區），上面的字要看得清楚：不夠的話把強調色自己調深（或調淺）一點點，字的顏色不變。
function fill(accent, onAccent) {
  const end = luminance(onAccent) > luminance(accent) ? "#000000" : "#ffffff";
  for (let step = 0; step <= 16; step += 1) {
    const candidate = mix(end, accent, step / 40);
    if (contrast(onAccent, candidate) >= 4.6) return candidate;
  }
  return accent;
}

function build(seed) {
  const { bg, ink, onAccent, band, bandInk, inv, invInk } = seed;
  const accent = fill(seed.accent, onAccent);
  const mark = seed.mark ?? seed.accent;
  const dark = luminance(bg) < 0.2;
  // 壓在照片上的那一層永遠是深的：深色配色用自己的底，其他用最深的那個顏色。
  const pool = [bg, inv, ink, invInk];
  const scrim = dark ? bg : pool.reduce((a, b) => (luminance(a) <= luminance(b) ? a : b));
  const scrimInk = pool.reduce((a, b) => (luminance(a) >= luminance(b) ? a : b));
  return {
    label: seed.label,
    kind: seed.kind,
    brand: seed.brand,
    on: seed.on,
    surfaces: {
      bg: surface({ bg, ink, accent, onAccent, mark, card: seed.card }),
      band: surface({ bg: band, ink: bandInk, accent, onAccent, mark, card: luminance(band) < 0.2 ? seed.card : bg, cardInk: luminance(band) < 0.2 ? ink : ink }),
      inv: surface({ bg: inv, ink: invInk, accent, onAccent, card: bg, cardInk: ink }),
      accent: surface({ bg: accent, ink: onAccent, accent: onAccent, onAccent: accent, card: bg, cardInk: ink }),
      scrim: surface({ bg: scrim, ink: scrimInk, accent, onAccent, card: bg, cardInk: ink }),
    },
  };
}

export const PALETTES = Object.fromEntries(Object.entries(SEEDS).map(([name, seed]) => [name, build(seed)]));
export const PALETTE_IDS = Object.keys(PALETTES);
export const SURFACES = ["bg", "band", "inv", "accent", "scrim"];
export const THEME = Object.fromEntries(Object.entries(PALETTES).map(([name, { brand, on }]) => [name, { brand, on }]));
export const KIND_LABELS = { light: "淺色", dark: "深色", sat: "鮮豔" };

// 一個配色的 CSS：原始的顏色放在 .site 上（--<底>-<名稱>），每一種底的 class（.sf-<底>）再把它們接到區塊用的那一組變數。
export function paletteCss(name) {
  const { surfaces } = PALETTES[name];
  const raw = SURFACES.flatMap((id) => Object.entries(surfaces[id]).map(([key, value]) => `--${id}-${key}:${value}`)).join(";");
  return `.site{${raw}}`;
}
const KEYS = ["bg", "ink", "muted", "line", "mark", "btn", "on-btn", "card", "on-card", "card-muted", "card-mark", "card-line"];
export const SURFACE_CSS = `${SURFACES.map((id) => `${id === "bg" ? ".site,.sf-bg" : `.sf-${id}`}{${KEYS.map((key) => `--${key}:var(--${id}-${key})`).join(";")};background-color:var(--bg);color:var(--ink)}`).join("\n")}
.on-card{--bg:var(--card);--ink:var(--on-card);--muted:var(--card-muted);--mark:var(--card-mark);--line:var(--card-line);background-color:var(--bg);color:var(--ink)}
`;
