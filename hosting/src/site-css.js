// 每個配色的品牌色，給 <meta name="theme-color"> 與分頁小圖示用。要和下面 CSS 裡的 --brand、--on-brand 一樣。
export const THEME = {
  forest: { brand: "#1f4733", on: "#f6f3e8" },
  terracotta: { brand: "#8a3b22", on: "#fff4ea" },
  navy: { brand: "#13325b", on: "#f3f7fd" },
  teal: { brand: "#0f4a47", on: "#f1fbf9" },
  ink: { brand: "#171512", on: "#f6f3ee" },
  plum: { brand: "#3a2147", on: "#f9f2f8" },
};

// 客戶網站的樣式。配色只能從下面的清單選；版面由版型決定。
// 基本的歸零樣式用 :where(.site)，權重是 0，後面單一 class 的 margin、padding 才蓋得過去。
export const SITE_CSS = `
.p-forest{--bg:#faf7ef;--surface:#fffdf8;--band:#eef0e2;--ink:#1f3329;--muted:#57675c;--line:#dde2cf;--brand:#1f4733;--on-brand:#f6f3e8;--accent:#84560b;--t1:#f3e2b8;--t2:#f1cdc0;--t3:#dde6c2}
.p-terracotta{--bg:#fbf5ee;--surface:#fffaf5;--band:#f6e8dc;--ink:#3a231a;--muted:#6f5448;--line:#ead9cb;--brand:#8a3b22;--on-brand:#fff4ea;--accent:#9a4a16;--t1:#f5d9b8;--t2:#efc4b3;--t3:#e9dec2}
.p-navy{--bg:#f7f9fc;--surface:#ffffff;--band:#edf2f9;--ink:#10233f;--muted:#4d5d75;--line:#d9e2ee;--brand:#13325b;--on-brand:#f3f7fd;--accent:#1d55c4;--t1:#dce8fb;--t2:#cfe3f0;--t3:#e4e2f8}
.p-teal{--bg:#f5faf9;--surface:#ffffff;--band:#e6f3f1;--ink:#0f2f2e;--muted:#476361;--line:#d3e5e2;--brand:#0f4a47;--on-brand:#f1fbf9;--accent:#096b61;--t1:#cfece7;--t2:#d9eedb;--t3:#dbe9f5}
.p-ink{--bg:#f6f3ee;--surface:#fffdfa;--band:#ece7df;--ink:#171512;--muted:#5f5951;--line:#d9d2c6;--brand:#171512;--on-brand:#f6f3ee;--accent:#b53d18;--t1:#f3c9b8;--t2:#e9dfc6;--t3:#cfdad6}
.p-plum{--bg:#f7f3f6;--surface:#ffffff;--band:#eee6ed;--ink:#251a2b;--muted:#625569;--line:#dfd3e0;--brand:#3a2147;--on-brand:#f9f2f8;--accent:#952c60;--t1:#ecc9dc;--t2:#ddd2ee;--t3:#f0dccb}

*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0}
.site{--serif:"Noto Serif TC","Songti TC","Source Han Serif TC","PMingLiU",serif;--sans:system-ui,-apple-system,"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif;--head:var(--serif);--pad:6.5rem;--ring:var(--accent);
  font-family:var(--sans);color:var(--ink);background:var(--bg);line-height:1.8;font-size:1rem;-webkit-font-smoothing:antialiased;overflow-x:clip;display:flex;flex-direction:column;min-height:100vh}
.site main{flex:1 0 auto;display:flex;flex-direction:column}
.hero.solo{flex:1 0 auto;display:grid;align-items:center}
:where(.site) :is(h1,h2,h3,p,ol,ul,dl,dd,figure){margin:0;padding:0}
:where(.site) :is(ol,ul){list-style:none}
:where(.site) a{color:inherit}
:where(.site) p{text-wrap:pretty}
:where(.site) :is(h1,h2,h3,p,li,dd,.brand-name){overflow-wrap:anywhere}
:where(.site) :is(h1,h2,h3){font-family:var(--head);font-weight:700;line-height:1.3;letter-spacing:.01em;text-wrap:balance}
:where(.site) h2{font-size:clamp(1.75rem,3.4vw,2.375rem)}
:where(.site) h3{font-size:1.25rem}
:where(.site) section{scroll-margin-top:4.5rem}
.site a:focus-visible{outline:3px solid var(--ring);outline-offset:3px;border-radius:.25rem}
.wrap{width:100%;max-width:70rem;margin:0 auto;padding:0 1.5rem}
.eyebrow{font-size:.8125rem;font-weight:700;letter-spacing:.12em;color:var(--accent)}
.lead,.text{color:var(--muted)}
.note{font-size:.8125rem;letter-spacing:.04em;color:var(--muted)}
.heading{max-width:38rem;display:grid;gap:.625rem;margin-bottom:3rem}
.icon{display:block;width:100%;height:100%}

.top{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.25rem;min-height:4rem}
.brand{display:flex;align-items:center;gap:.625rem;min-width:0;font-family:var(--head);font-weight:700;font-size:1.125rem;letter-spacing:.06em;text-decoration:none}
.brand-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mark{flex:none;display:grid;place-items:center;width:2rem;height:2rem;border-radius:50%;background:var(--brand);color:var(--on-brand);font-size:.9375rem;letter-spacing:0;line-height:1}
.top nav{flex:none;display:flex;align-items:center;gap:1.75rem;font-size:.9375rem}
.top nav a{text-decoration:none;color:var(--muted);padding:.5rem 0;white-space:nowrap}
.top nav a:hover{color:var(--ink)}
.top nav a.key{color:var(--ink);font-weight:600}

.hero{position:relative;background:var(--band);overflow:hidden}
.hero .wrap{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);align-items:center;gap:3rem;padding-top:5.5rem;padding-bottom:6rem}
.hero.solo .wrap{grid-template-columns:minmax(0,1fr)}
.hero-text{display:grid;gap:1.375rem;justify-items:start}
.hero h1{font-size:clamp(2.25rem,5.4vw,4rem);line-height:1.22;text-wrap:wrap}
.hero h1 span{display:block}
.hero .lead{font-size:1.125rem;max-width:30rem}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.75rem}
.button{display:inline-flex;align-items:center;gap:.25rem;padding:.8125rem 1.5rem;border-radius:.625rem;background:var(--brand);color:var(--on-brand);font-weight:600;font-size:.9375rem;text-decoration:none;border:1px solid var(--brand);transition:transform .15s}
.button:hover{transform:translateY(-1px)}
.button.ghost{background:var(--surface);color:var(--ink);border-color:var(--line)}

.features,.items{padding:var(--pad) 0}
.feature-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.feature-list.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.feature-list.count-1{grid-template-columns:minmax(0,1fr)}
.feature-list li{display:grid;gap:.75rem;align-content:start}
.feature-list p{color:var(--muted);font-size:.9375rem;margin-top:.375rem}
.number{font-family:var(--head);font-weight:700;font-size:1.75rem;line-height:1;color:var(--accent)}
.tags{display:flex;flex-wrap:wrap;gap:.375rem;margin-top:.625rem}
.tags li{font-size:.75rem;padding:.125rem .625rem;border:1px solid var(--line);border-radius:999px;color:var(--muted);background:var(--surface)}
.item-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3rem 2.5rem}
.item-list.count-2,.item-list.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.item-list.count-1{grid-template-columns:minmax(0,1fr)}

.story{padding:var(--pad) 0}
.story .wrap{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:4rem;align-items:center}
.story.plain .wrap{grid-template-columns:minmax(0,1fr)}
.quote{position:relative;overflow:hidden;border-radius:1.75rem;background:var(--brand);color:var(--on-brand);padding:3.5rem 3rem;display:flex;align-items:center;min-height:19rem}
.quote p{position:relative;z-index:1;font-family:var(--head);font-weight:700;font-size:clamp(1.5rem,2.6vw,2rem);line-height:1.75;letter-spacing:.06em}
.quote span{display:block}
.story-text{display:grid;gap:1rem;max-width:36rem}
.prose{display:grid;gap:1rem;color:var(--muted)}

.contact{padding:var(--pad) 0;background:var(--band)}
.contact-box{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:2.5rem 5rem;align-items:start}
.contact-text{display:grid;gap:.75rem;justify-items:start}
.contact-text p{color:var(--muted)}
.info{display:grid;border-top:2px solid var(--ink)}
.info div{display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:1rem;align-items:baseline;padding:1.125rem 0;border-bottom:1px solid color-mix(in srgb,var(--ink) 16%,transparent)}
.info dt{font-size:.8125rem;letter-spacing:.06em;color:var(--muted)}
.info dd{font-weight:600;font-size:1.125rem;overflow-wrap:anywhere}
.info a{text-decoration-color:var(--accent);text-decoration-thickness:2px;text-underline-offset:.25em}

.bottom{background:var(--brand);color:var(--on-brand);padding:3rem 0 2rem;--line:color-mix(in srgb,var(--on-brand) 18%,transparent);--muted:color-mix(in srgb,var(--on-brand) 72%,transparent);--ring:var(--on-brand)}
.bottom-grid{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1.25rem 2.5rem}
.bottom .mark{background:var(--on-brand);color:var(--brand)}
.bottom nav{display:flex;flex-wrap:wrap;gap:.5rem 1.75rem;font-size:.9375rem}
.bottom nav a{text-decoration:none;color:var(--muted)}
.bottom nav a:hover{color:var(--on-brand)}
.bottom .credit{margin-top:2.25rem;padding-top:1.5rem;border-top:1px solid var(--line);font-size:.8125rem;color:var(--muted)}

/* 照片：外框決定長寬比，圖片絕對定位填滿，載入前後版面不會跳動。示意照片角落固定有「示意圖」（服務業在右上，其餘右下）。 */
.photo{position:relative;display:block;width:100%;overflow:hidden;background:var(--t1);border-radius:1rem;isolation:isolate}
.photo img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover;object-position:50% 35%;font-size:.75rem;color:var(--muted)}
.stock-tag{position:absolute;right:.625rem;bottom:.625rem;z-index:1;padding:.125rem .5625rem;border-radius:999px;background:rgba(18,18,18,.66);border:1px solid rgba(255,255,255,.55);color:#fff;font-family:var(--sans);font-size:.75rem;font-weight:600;line-height:1.6;letter-spacing:.12em;white-space:nowrap}
.hero-photo{position:relative;width:100%}
.story.has-photo .wrap{grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr)}
.story-photo .photo{aspect-ratio:4/5}
.story-main{display:flex;flex-direction:column;gap:1.75rem;min-width:0}
.shot{aspect-ratio:3/2}
.shot.blank{position:relative;isolation:isolate;display:grid;place-items:center;width:100%;border-radius:1rem;background-color:var(--t1);color:var(--brand);font-weight:800;font-size:2rem;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--brand) 9%,transparent)}
.shot.blank::before{content:"";position:absolute;z-index:-1;top:50%;left:50%;width:7.5rem;height:7.5rem;margin:-3.75rem 0 0 -3.75rem;border-radius:50%;background:color-mix(in srgb,var(--surface) 60%,transparent);box-shadow:0 0 0 1rem color-mix(in srgb,var(--surface) 24%,transparent)}
.row:nth-child(3n+2) .shot.blank{background-color:var(--t2)}
.row:nth-child(3n) .shot.blank{background-color:var(--t3)}
.shot.blank .icon{width:3.75rem;height:3.75rem}
.item-list.has-photos .row{justify-items:stretch}
.t-service .item-list.has-photos.count-1,.t-portfolio .item-list.has-photos.count-1{max-width:34rem}
.gallery{padding:var(--pad) 0}
.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}
.shots li{display:grid;min-width:0}
.shots .photo{aspect-ratio:4/3}
.shots.count-1{grid-template-columns:minmax(0,1fr)}
.shots.count-1 .photo{aspect-ratio:16/9}
.shots.count-2,.shots.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.shots.count-5{grid-template-columns:repeat(4,minmax(0,1fr))}
.shots:is(.count-3,.count-5) li:first-child{grid-column:span 2;grid-row:span 2}
.shots:is(.count-3,.count-5) li:first-child .photo{aspect-ratio:auto}

/* 餐飲：拱門招牌、扇貝邊、粗線分欄、拱形品項、整條品牌色的故事 */
.t-food .hero::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1.5rem;background:radial-gradient(1.5rem 1.5rem at 50% 100%,var(--bg) 98%,transparent) 0 0/3rem 100%}
.t-food .hero .wrap{padding-top:5rem;padding-bottom:7.5rem}
.t-food .hero h1{font-size:clamp(2.5rem,6vw,4.5rem)}
.emblem{position:relative;justify-self:center;width:15rem;height:21rem}
.sun{position:absolute;top:-1.75rem;right:-3rem;width:9.5rem;height:9.5rem;border-radius:50%;background:var(--t1)}
.sun::after{content:"";position:absolute;left:-13.5rem;bottom:-12.5rem;width:6rem;height:6rem;border-radius:50%;background:var(--t2)}
.arch{position:absolute;inset:0;display:grid;place-items:center;border-radius:7.5rem 7.5rem 1.25rem 1.25rem;background:var(--brand);color:var(--on-brand);box-shadow:0 1.5rem 3rem -1.5rem color-mix(in srgb,var(--brand) 60%,transparent)}
.arch::before{content:"";position:absolute;inset:.75rem;border:1px solid color-mix(in srgb,var(--on-brand) 35%,transparent);border-radius:6.75rem 6.75rem .75rem .75rem}
.arch-name{writing-mode:vertical-rl;font-family:var(--serif);font-weight:700;font-size:2rem;letter-spacing:.35em;max-height:15rem;line-height:1.5;padding-top:1.5rem;overflow:hidden}
.name-long .arch-name{font-size:1.375rem;letter-spacing:.2em;max-height:15.5rem}
.name-initial .arch-name{writing-mode:horizontal-tb;font-size:6rem;font-weight:900;letter-spacing:0;line-height:1;padding-top:2rem}
.arch-initial{display:none;font-family:var(--serif);font-weight:900;line-height:1}
.t-food .features{padding-bottom:calc(var(--pad) - 1.5rem)}
.t-food .feature-list{gap:2.5rem}
.t-food .feature-list li{padding-top:1.5rem;border-top:4px solid var(--accent)}
.t-food .feature-list h3{font-size:1.75rem}
.t-food .feature-list p{font-size:1rem;margin-top:.5rem}
.t-food .items{background:var(--surface);border-top:1px solid var(--line)}
.t-food .items .heading{max-width:none;justify-items:center;text-align:center}
.t-food .item-list{gap:3rem 2rem;max-width:56rem;margin:0 auto}
.t-food .item-list.count-4{grid-template-columns:repeat(4,minmax(0,1fr));max-width:none}
.t-food .item-list.count-2{max-width:36rem}
.t-food .item-list.count-1{max-width:17rem}
.card{display:grid;gap:1.25rem;justify-items:center;align-content:start;text-align:center}
.tile{position:relative;display:grid;place-items:center;width:100%;max-width:15rem;aspect-ratio:5/6;border-radius:50% 50% 1rem 1rem/41.67% 41.67% 1rem 1rem;background:var(--t1);color:var(--brand);overflow:hidden}
.card:nth-child(3n+2) .tile{background:var(--t2)}
.card:nth-child(3n) .tile{background:var(--t3)}
.tile::before{content:"";position:absolute;width:58%;aspect-ratio:1;border-radius:50%;background:color-mix(in srgb,var(--surface) 62%,transparent)}
.tile .icon{position:relative;width:34%;height:auto;aspect-ratio:1}
.tile .initial{position:relative;font-family:var(--serif);font-weight:700;font-size:2.5rem;line-height:1}
.card-body{display:grid;gap:.375rem;justify-items:center}
.card-body h3{font-size:1.5rem}
.card-body .text{font-size:.9375rem;max-width:17rem}
.card-body .tags{justify-content:center}
.t-food .story{position:relative;overflow:hidden;background:var(--brand);color:var(--on-brand);--ring:var(--on-brand)}
.t-food .story::before,.t-food .story::after{content:"";position:absolute;width:44rem;height:44rem;border-radius:50%;background:repeating-radial-gradient(circle,transparent 0 2.25rem,color-mix(in srgb,var(--on-brand) 9%,transparent) 2.25rem 2.375rem)}
.t-food .story::before{left:-22rem;bottom:-22rem}
.t-food .story::after{right:-22rem;top:-22rem}
.t-food .story .wrap{position:relative;z-index:1}
.t-food .story .wrap{display:flex;flex-direction:column;align-items:center;gap:1.75rem;text-align:center}
.t-food .story-text{display:contents}
.t-food .story .eyebrow{display:none}
.t-food .story h2{order:-1;font-family:var(--sans);font-size:.8125rem;font-weight:700;letter-spacing:.24em;color:color-mix(in srgb,var(--on-brand) 78%,transparent)}
.t-food .story h2::after{content:"";display:block;width:2.5rem;height:2px;margin:1.25rem auto 0;background:color-mix(in srgb,var(--on-brand) 45%,transparent)}
.t-food .story.plain h2{font-family:var(--serif);font-size:clamp(1.75rem,3.4vw,2.375rem);letter-spacing:.01em;color:var(--on-brand)}
.t-food .quote{display:block;min-height:0;padding:0;border-radius:0;background:none;overflow:visible}
.t-food .quote p{font-size:clamp(2rem,5vw,3.5rem);line-height:1.5;letter-spacing:.08em}
.t-food .prose{max-width:34rem;font-size:1.125rem;color:color-mix(in srgb,var(--on-brand) 82%,transparent)}
.t-food .hero-photo{justify-self:center;max-width:23rem}
.t-food .hero-photo .photo{aspect-ratio:4/5;border-radius:50% 50% 1.25rem 1.25rem/40% 40% 1.25rem 1.25rem;box-shadow:0 1.5rem 3rem -1.5rem color-mix(in srgb,var(--brand) 60%,transparent)}
.t-food .hero-photo .sun{top:-2rem;right:-3.25rem;width:11rem;height:11rem}
.t-food .hero-photo .sun::after{left:-19.5rem;bottom:-17.5rem;width:7rem;height:7rem}
.tile.has-photo::before{content:none}
.tile .photo{position:absolute;inset:0;border-radius:0;background:none}
.t-food .item-list.has-photos .tile{max-width:17rem}
.t-food .gallery{border-top:1px solid var(--line)}
.t-food .gallery .heading{max-width:none;justify-items:center;text-align:center}
.t-food .story.has-photo .wrap{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:4.5rem;align-items:center;text-align:left}
.t-food .story-photo .photo{border-radius:50% 50% 1.25rem 1.25rem/40% 40% 1.25rem 1.25rem;background:color-mix(in srgb,var(--on-brand) 14%,transparent)}
.t-food .story-main{align-items:flex-start}
.t-food .story.has-photo h2::after{margin-left:0}
.t-food .story.has-photo .quote p{font-size:clamp(1.875rem,3.8vw,2.875rem)}
.t-food .contact h2{font-size:clamp(2rem,4.4vw,3rem)}

/* 服務業：黑體、第一個畫面就列出服務、圖示方格 */
.t-service{--head:var(--sans)}
.t-service h1,.t-service h2,.t-service h3{font-weight:800;letter-spacing:-.005em}
.t-service .brand{letter-spacing:.02em}
.t-service .mark{border-radius:.5rem}
.t-service .hero{background:linear-gradient(180deg,var(--surface),var(--band))}
.t-service .hero.solo::before,.t-service .hero.solo::after{content:"";position:absolute;border-radius:50%}
.t-service .hero.solo::before{top:-9rem;right:-7rem;width:26rem;height:26rem;background:var(--t1)}
.t-service .hero.solo::after{right:13rem;bottom:-4rem;width:10rem;height:10rem;background:var(--t3)}
.t-service .hero.solo .wrap{padding-top:7rem;padding-bottom:7.5rem}
.t-service .hero.solo .hero-text{max-width:40rem}
.t-service .hero.solo .lead{font-size:1.25rem;max-width:34rem;color:var(--ink)}
.panel{justify-self:end;width:100%;max-width:23rem;padding:1.75rem;border-radius:1.25rem;background:var(--brand);color:var(--on-brand);box-shadow:0 2rem 3.5rem -2rem color-mix(in srgb,var(--brand) 70%,transparent)}
.panel-title{font-size:.8125rem;font-weight:700;letter-spacing:.12em;opacity:.75;margin-bottom:.75rem}
.panel li{display:flex;align-items:center;gap:.875rem;padding:.9375rem 0;border-top:1px solid color-mix(in srgb,var(--on-brand) 18%,transparent);font-weight:700;font-size:1.0625rem}
.panel li:last-child{padding-bottom:0}
.panel .icon{flex:none;width:1.75rem;height:1.75rem;opacity:.9}
.t-service .items{background:var(--surface);border-top:1px solid var(--line)}
.row{display:grid;gap:1.25rem;align-content:start;justify-items:start}
.badge{display:grid;place-items:center;width:4.5rem;height:4.5rem;border-radius:1rem;background:var(--t1);color:var(--brand);font-weight:800;font-size:1.25rem}
.row:nth-child(3n+2) .badge{background-color:var(--t2)}
.row:nth-child(3n) .badge{background-color:var(--t3)}
.badge .icon{width:2.5rem;height:2.5rem}
.row-body{display:grid;gap:.5rem}
.row-body h3{font-size:1.5rem}
.t-service .row{padding:.25rem 0 .25rem 1.75rem;border-left:2px solid var(--line)}
.t-service .badge{width:5rem;height:5rem}
.t-service .row-body h3{font-size:1.625rem}
.t-service .features{background:var(--band)}
.t-service .feature-list{gap:1.5rem}
.t-service .feature-list li{padding:2rem;border-radius:1rem;background:var(--surface);border:1px solid var(--line)}
.t-service .number{font-size:1.125rem;font-weight:800}
.t-service .quote{border-radius:1.25rem;background:linear-gradient(140deg,var(--brand),color-mix(in srgb,var(--brand) 68%,var(--accent)))}
.t-service .quote p{font-weight:800;letter-spacing:.02em}
.hero-media{display:grid;justify-self:end;width:100%;max-width:30rem}
.hero-media .photo{aspect-ratio:4/3;border-radius:1.25rem}
.hero-media .stock-tag{top:.625rem;bottom:auto}
.hero-media .panel{position:relative;z-index:1;justify-self:stretch;width:auto;max-width:none;margin:-3rem 1.25rem 0;padding:1.125rem 1.5rem 1.25rem}
.hero-media .panel-title{margin-bottom:.625rem}
.hero-media .panel ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1.5rem}
.hero-media .panel li:last-child:nth-child(odd){grid-column:1/-1}
.hero-media .panel li,.hero-media .panel li:last-child{padding:.625rem 0;font-size:.9375rem;gap:.625rem}
.hero-media .panel .icon{width:1.375rem;height:1.375rem}
.t-service .item-list.has-photos .row{padding:0;border-left:0}
.t-service .gallery{border-top:1px solid var(--line)}
.t-service .story-photo .photo{aspect-ratio:1;border-radius:1.25rem}
.t-service .story-photo .stock-tag{top:.625rem;bottom:auto}
.t-service .story.has-photo .story-main{gap:1.25rem}
.t-service .story.has-photo .story-text{display:contents}
.t-service .story.has-photo .eyebrow{order:-2;margin-bottom:-.5rem}
.t-service .story.has-photo h2{order:-1}
.t-service .story.has-photo .prose{max-width:36rem}
.t-service .story.has-photo .quote{min-height:0;margin:.5rem 0;padding:.25rem 0 .25rem 1.5rem;border-radius:0;background:none;color:var(--ink);border-left:4px solid var(--accent)}
.t-service .story.has-photo .quote p{font-size:clamp(1.5rem,2.7vw,2.125rem);line-height:1.5}
.t-service .prose{font-size:1.125rem}
.t-service .button,.t-service .tags li{border-radius:.5rem}

/* 個人作品：大字、圓盤、大數字、大段自述 */
.t-portfolio .hero{background:var(--bg)}
.t-portfolio .hero .wrap{grid-template-columns:minmax(0,1fr);padding-top:7rem;padding-bottom:6rem}
.t-portfolio .hero h1{font-size:clamp(2.5rem,7.4vw,5.75rem);font-weight:900;line-height:1.16}
.t-portfolio .hero .eyebrow{max-width:55%}
.t-portfolio .hero .lead{font-size:1.25rem;max-width:32rem;padding-top:1.5rem;border-top:2px solid var(--ink);color:var(--ink)}
.disc{position:absolute;top:-5rem;right:-4rem;z-index:-1;display:grid;place-items:center;width:clamp(9.5rem,30vw,24rem);aspect-ratio:1;border-radius:50%;background:var(--accent)}
.disc span{font-family:var(--serif);font-weight:900;font-size:clamp(4.25rem,13.5vw,11rem);line-height:1;color:var(--on-brand);transform:translate(-10%,12%)}
.t-portfolio .items{border-top:1px solid var(--line)}
.t-portfolio .row{grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:1.5rem 1rem;padding-top:1.5rem;border-top:2px solid var(--ink)}
.t-portfolio .number{font-weight:900;font-size:3.5rem}
.t-portfolio .badge{width:3rem;height:3rem;border-radius:.375rem;color:var(--ink)}
.t-portfolio .badge .icon{width:1.75rem;height:1.75rem}
.t-portfolio .row-body{grid-column:1/-1}
.t-portfolio .row-body h3{font-size:1.875rem}
.pattern-1{background-image:repeating-linear-gradient(135deg,transparent 0 .5rem,color-mix(in srgb,var(--accent) 45%,transparent) .5rem .5625rem)}
.pattern-2{background-image:radial-gradient(circle,color-mix(in srgb,var(--ink) 45%,transparent) 0 .0625rem,transparent .09375rem);background-size:.5rem .5rem}
.pattern-3{background-image:repeating-radial-gradient(circle at 50% 120%,transparent 0 .5rem,color-mix(in srgb,var(--ink) 35%,transparent) .5rem .5625rem)}
.t-portfolio .hero.has-photo .wrap{grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr);gap:4rem;padding-top:5.5rem;padding-bottom:6rem}
.t-portfolio .hero.has-photo h1{font-size:clamp(2.5rem,6vw,4.75rem)}
.t-portfolio .hero.has-photo .eyebrow{max-width:none}
.t-portfolio .photo,.t-portfolio .shot.blank{border-radius:0}
.t-portfolio .hero-photo{padding:0 1rem 1rem 0}
.t-portfolio .hero-photo .photo{aspect-ratio:4/5;box-shadow:1rem 1rem 0 var(--accent)}
.t-portfolio .gallery{border-top:1px solid var(--line);padding-bottom:calc(var(--pad) + .5rem)}
.t-portfolio .gallery .heading{margin-bottom:2.25rem}
.t-portfolio .shots{gap:1.25rem}
.t-portfolio .shots .photo{background:var(--band)}
.t-portfolio .shots .photo img{inset:.75rem;width:calc(100% - 1.5rem);height:calc(100% - 1.5rem);object-fit:contain;object-position:50% 50%}
.t-portfolio .shots.count-1{max-width:48rem}
.t-portfolio .shots.count-1 .photo{aspect-ratio:4/3}
.t-portfolio .shots.count-2 .photo{aspect-ratio:1}
.t-portfolio .shots.count-6 .photo{aspect-ratio:1}
.t-portfolio .item-list.has-photos .row{padding-top:0;border-top:0;align-items:baseline;grid-template-columns:auto minmax(0,1fr);gap:1.25rem 1rem}
.t-portfolio .has-photos .shot{grid-column:1/-1;aspect-ratio:4/3}
.t-portfolio .has-photos .shot.blank{background-color:var(--band);color:var(--ink)}
.t-portfolio .has-photos .number{font-size:1.5rem}
.t-portfolio .has-photos .row-body{grid-column:2}
.t-portfolio .story.has-photo .wrap{grid-template-columns:minmax(0,1.35fr) minmax(0,.65fr);gap:4.5rem}
.t-portfolio .story-photo{order:1}
.t-portfolio .story{background:var(--band)}
.t-portfolio .story-text{max-width:48rem;gap:1.5rem}
.t-portfolio .story h2{font-family:var(--sans);font-size:.8125rem;font-weight:700;letter-spacing:.12em;color:var(--accent)}
.t-portfolio .prose p:first-child{font-family:var(--serif);font-weight:700;font-size:clamp(1.375rem,3vw,2.125rem);line-height:1.7;color:var(--ink)}
.t-portfolio .features{background:var(--bg)}
.t-portfolio .feature-list{gap:2.5rem}
.t-portfolio .feature-list li{padding:1.75rem 0 0;border-top:2px solid var(--ink)}
.t-portfolio .number{font-weight:900}
.t-portfolio .feature-list .number{font-size:2.5rem}
.t-portfolio .contact{background:var(--brand);color:var(--on-brand);--ink:var(--on-brand);--muted:color-mix(in srgb,var(--on-brand) 72%,transparent);--ring:var(--on-brand)}
.t-portfolio .contact h2{font-size:clamp(2rem,4.6vw,3.25rem);font-weight:900}
.t-portfolio .contact .button{background:var(--accent);border-color:var(--accent);color:#fff}
.t-portfolio .button,.t-portfolio .tags li{border-radius:999px}
.t-portfolio .bottom{background:var(--bg);color:var(--ink);--line:#d9d2c6;--muted:#5f5951;--ring:var(--accent)}
.t-portfolio .bottom .mark{background:var(--ink);color:var(--bg)}
.t-portfolio .bottom nav a:hover{color:var(--ink)}

@media (min-width:36rem){
  /* 餐飲五項：最後一列兩項置中，不靠左留一個空位。 */
  .t-food .item-list.count-5{grid-template-columns:repeat(6,minmax(0,1fr))}
  .t-food .item-list.count-5 .card{grid-column:span 2}
  .t-food .item-list.count-5 .card:nth-child(4){grid-column:2/span 2}
}
/* 平板與手機共用：選單收成一顆、第一個畫面與故事改成上下排、區塊間距縮小。 */
@media (max-width:56rem){
  .site{--pad:4rem}
  .heading{margin-bottom:2rem}
  .top nav a:not(.key){display:none}
  .top nav a.key{padding:.3125rem .875rem;border:1px solid var(--ink);border-radius:999px;font-size:.875rem}
  .hero .wrap{grid-template-columns:minmax(0,1fr);padding-top:3.25rem;padding-bottom:3.5rem;gap:2.25rem}
  .hero .lead{font-size:1.0625rem}
  .t-food .hero .wrap{padding-top:2.75rem;padding-bottom:4.75rem;gap:1.75rem}
  .emblem{order:-1;justify-self:start;width:4.5rem;height:6rem}
  .sun{top:-.5rem;right:-2.75rem;width:3.25rem;height:3.25rem}
  .sun::after{left:auto;right:-1.75rem;bottom:-2.75rem;width:1.5rem;height:1.5rem}
  .arch{border-radius:2.25rem 2.25rem .5rem .5rem;box-shadow:none}
  .arch::before{inset:.3125rem;border-radius:1.9375rem 1.9375rem .25rem .25rem}
  .arch-name{display:none}
  .arch-initial{display:block;font-size:2.25rem;padding-top:.75rem}
  .panel{justify-self:stretch;max-width:none}
  .t-service .hero.solo .wrap{padding-top:4rem;padding-bottom:4.5rem}
  .t-service .hero.solo::before{top:-5rem;right:-5rem;width:13rem;height:13rem}
  .t-service .hero.solo::after{right:1.5rem;bottom:-3rem;width:6rem;height:6rem}
  .t-service .hero.solo .lead{font-size:1.125rem}
  .t-portfolio .hero .wrap{padding-top:4.5rem;padding-bottom:3.5rem}
  .disc{top:-2.5rem;right:-2.5rem}
  .story .wrap{grid-template-columns:minmax(0,1fr);gap:2rem}
  .quote{min-height:0;padding:2.25rem 1.75rem;border-radius:1.25rem}
  .t-food .story::before,.t-food .story::after{width:24rem;height:24rem}
  .t-food .story::before{left:-12rem;bottom:-12rem}
  .t-food .story::after{right:-12rem;top:-12rem}
  .t-food .story .wrap{gap:1.5rem}
  .story-main{gap:1.5rem}
  .contact-box{grid-template-columns:minmax(0,1fr);gap:2rem}
  .info div{grid-template-columns:6.5rem minmax(0,1fr)}
  .info dd{font-size:1.0625rem}
  .bottom{padding:2.5rem 0 1.75rem}
  .bottom .credit{margin-top:1.75rem}
  /* 只有幾項有照片時：沒有照片的那幾項不放整片色塊，退回小圖示加文字的一列，自己佔滿一列。 */
  .has-photos .row.no-photo{grid-column:1/-1}
  .t-service .item-list.has-photos .row.no-photo{grid-template-columns:3.5rem minmax(0,1fr);align-items:center;gap:1rem;padding:1.125rem 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
  .t-service .item-list.has-photos .row.no-photo + .row.no-photo{border-top:0;margin-top:-2.25rem}
  .has-photos .row.no-photo .shot.blank{aspect-ratio:auto;box-shadow:none}
  .has-photos .row.no-photo .shot.blank::before{content:none}
  .t-service .row.no-photo .shot.blank{width:3.5rem;height:3.5rem;border-radius:.75rem;font-size:1.125rem}
  .t-service .row.no-photo .shot.blank .icon{width:2rem;height:2rem}
  .t-service .row.no-photo .row-body h3{font-size:1.25rem}
  .t-portfolio .item-list.has-photos .row.no-photo{grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:.75rem;padding:1.125rem 0;border-top:2px solid var(--ink);border-bottom:2px solid var(--ink)}
  .t-portfolio .item-list.has-photos .row.no-photo + .row.no-photo{border-top:0;margin-top:-2.25rem}
  .t-portfolio .has-photos .row.no-photo > *{grid-row:1}
  .t-portfolio .has-photos .row.no-photo .number{grid-column:1;font-size:1.75rem}
  .t-portfolio .has-photos .row.no-photo .row-body{grid-column:2}
  .t-portfolio .has-photos .row.no-photo .row-body h3{font-size:1.5rem}
  .t-portfolio .has-photos .row.no-photo .shot.blank{grid-column:3;width:2.5rem;height:2.5rem;background-color:var(--t1)}
  .t-portfolio .has-photos .row.no-photo:nth-child(3n+2) .shot.blank{background-color:var(--t2)}
  .t-portfolio .has-photos .row.no-photo:nth-child(3n) .shot.blank{background-color:var(--t3)}
  .t-portfolio .row.no-photo .shot.blank .icon{width:1.5rem;height:1.5rem}
  .t-service .item-list.has-photos,.t-portfolio .item-list.has-photos{grid-template-columns:repeat(2,minmax(0,1fr));gap:2.25rem 1.25rem}
  .t-service .item-list.has-photos.count-1,.t-portfolio .item-list.has-photos.count-1{grid-template-columns:minmax(0,1fr)}
  .has-photos .row.solo{grid-column:1/-1}
}
/* 平板：照片不放大到整個畫面寬，第一個畫面與故事維持左右兩欄，清單排兩到三欄。 */
@media (min-width:36rem) and (max-width:56rem){
  .hero.has-photo .wrap{grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:2rem}
  .hero.has-photo h1,.t-food .hero.has-photo h1{font-size:clamp(2rem,5.2vw,2.75rem)}
  .t-food .hero-photo .sun{top:-1.5rem;right:-2.5rem;width:7.5rem;height:7.5rem}
  .t-food .hero-photo .sun::after{display:none}
  .hero-media .panel{margin:-2rem .75rem 0;padding:1rem 1.125rem 1.125rem}
  .hero-media .panel ul{grid-template-columns:minmax(0,1fr)}
  .t-portfolio .hero.has-photo .wrap{grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);gap:2.5rem;padding-top:4rem;padding-bottom:4rem}
  .t-portfolio .hero.has-photo h1{font-size:clamp(2.25rem,5.6vw,3rem)}
  .t-portfolio .hero-photo{padding:0 .75rem .75rem 0}
  .t-portfolio .hero-photo .photo{box-shadow:.75rem .75rem 0 var(--accent)}
  .story.has-photo .wrap,.t-food .story.has-photo .wrap,.t-portfolio .story.has-photo .wrap{gap:2.5rem}
  .feature-list.count-3{grid-template-columns:repeat(2,minmax(0,1fr))}
  .feature-list.count-3 li:last-child{grid-column:1/-1}
  .t-food .feature-list{gap:2rem}
  .t-food .feature-list h3{font-size:1.5rem}
  .t-service .feature-list{gap:1rem}
  .t-service .feature-list li{padding:1.5rem}
  .t-portfolio .feature-list{gap:2rem}
  .t-food .item-list{gap:2.5rem 1.5rem}
  .t-food .item-list.count-4{grid-template-columns:repeat(2,minmax(0,1fr));max-width:36rem}
  .card-body h3{font-size:1.375rem}
  .t-service .item-list,.t-portfolio .item-list{grid-template-columns:repeat(2,minmax(0,1fr));gap:2.5rem 2rem}
  .t-service .item-list.count-1,.t-portfolio .item-list.count-1{grid-template-columns:minmax(0,1fr)}
  .t-service .item-list:not(.has-photos) .row:last-child:nth-child(odd),.t-portfolio .item-list:not(.has-photos) .row:last-child:nth-child(odd){grid-column:1/-1}
  .t-service .row{padding-left:1.25rem}
  .row-body h3,.t-service .row-body h3,.t-portfolio .row-body h3{font-size:1.375rem}
  .t-service .item-list.has-photos .row.solo{grid-template-columns:repeat(2,minmax(0,1fr));align-items:center;gap:1.25rem}
  .t-portfolio .item-list.has-photos .row.solo{grid-template-columns:calc(50% - .625rem) auto minmax(0,1fr);align-items:start;gap:1.25rem .75rem}
  .t-portfolio .has-photos .row.solo .shot{grid-column:1;grid-row:1/span 2}
  .t-portfolio .has-photos .row.solo .number{grid-column:2;padding-left:.5rem}
  .t-portfolio .has-photos .row.solo .row-body{grid-column:3}
  .shots{gap:.75rem}
}
@media (min-width:44rem) and (max-width:56rem){
  .feature-list.count-3{grid-template-columns:repeat(3,minmax(0,1fr))}
  .feature-list.count-3 li:last-child{grid-column:auto}
  .t-food .feature-list,.t-portfolio .feature-list{gap:1.5rem}
  .t-food .feature-list h3{font-size:1.375rem}
  .t-service .feature-list li{padding:1.25rem}
  .t-service .item-list:not(.has-photos,.count-1,.count-2,.count-4){grid-template-columns:repeat(3,minmax(0,1fr));gap:2.5rem 1.25rem}
  .t-service .item-list:not(.has-photos,.count-1,.count-2,.count-4) .row:last-child:nth-child(odd){grid-column:auto}
}
/* 手機：全部一欄。 */
@media (max-width:35.9375rem){
  .feature-list,.feature-list.count-2{grid-template-columns:minmax(0,1fr)}
  .feature-list li{grid-template-columns:2.5rem minmax(0,1fr);gap:.75rem}
  .number{font-size:1.25rem;padding-top:.25rem}
  .t-food .feature-list{gap:1.75rem}
  .t-food .feature-list li{grid-template-columns:minmax(0,1fr);padding-top:1.125rem}
  .t-food .feature-list h3{font-size:1.5rem}
  .t-service .feature-list{gap:.75rem}
  .t-service .feature-list li{padding:1.25rem}
  .t-portfolio .feature-list{gap:1.25rem}
  .t-portfolio .feature-list li{padding-top:1.25rem}
  .t-portfolio .feature-list .number{font-size:1.5rem}
  .item-list,.item-list.count-2,.item-list.count-4,.t-food .item-list.count-4{grid-template-columns:minmax(0,1fr)}
  .t-food .items .heading{justify-items:start;text-align:left}
  .t-food .item-list,.t-food .item-list.count-2,.t-food .item-list.count-1{gap:0;max-width:none;border-top:1px solid var(--line)}
  .card{grid-template-columns:auto minmax(0,1fr);align-items:center;justify-items:start;gap:1.25rem;text-align:left;padding:1.25rem 0;border-bottom:1px solid var(--line)}
  .tile{width:5rem;border-radius:50% 50% .5rem .5rem/41.67% 41.67% .5rem .5rem}
  .tile .initial{font-size:1.5rem}
  .card-body{justify-items:start}
  .card-body .tags{justify-content:flex-start}
  .t-service .item-list,.t-portfolio .item-list{gap:0}
  .t-service .row{grid-template-columns:3.5rem minmax(0,1fr);align-items:center;gap:1rem;padding:1.125rem 0;border-left:0;border-bottom:1px solid var(--line)}
  .t-service .item-list{border-top:1px solid var(--line)}
  .t-service .badge{width:3.5rem;height:3.5rem;border-radius:.75rem}
  .t-service .badge .icon{width:2rem;height:2rem}
  .row-body h3,.t-service .row-body h3{font-size:1.25rem}
  .t-portfolio .row{grid-template-columns:3.25rem minmax(0,1fr) auto;align-items:center;gap:.75rem;padding:1.125rem 0}
  .t-portfolio .item-list{border-bottom:2px solid var(--ink)}
  .t-portfolio .number{font-size:1.75rem;padding-top:0}
  .t-portfolio .row-body{grid-column:2;grid-row:1}
  .t-portfolio .row-body h3{font-size:1.5rem}
  .t-portfolio .badge{grid-column:3;width:2.5rem;height:2.5rem}
  .t-portfolio .badge .icon{width:1.5rem;height:1.5rem}
  .t-food .hero-photo{justify-self:start;max-width:15rem}
  .t-food .hero-photo .photo{box-shadow:none}
  .t-food .hero-photo .sun{top:-1.25rem;right:-3.5rem;width:6rem;height:6rem}
  .t-food .hero-photo .sun::after{left:auto;right:-2.5rem;bottom:-13rem;width:2.5rem;height:2.5rem}
  .hero-media{justify-self:stretch;max-width:none}
  .hero-media .panel{margin:-2rem .75rem 0;padding:1rem 1.125rem 1.125rem}
  .t-portfolio .hero.has-photo .wrap{grid-template-columns:minmax(0,1fr);gap:2.5rem;padding-top:3.5rem;padding-bottom:3.5rem}
  .t-portfolio .hero-photo{padding:0 .625rem .625rem 0}
  .t-portfolio .hero-photo .photo{aspect-ratio:4/3;box-shadow:.625rem .625rem 0 var(--accent)}
  .t-food .item-list.has-photos{grid-template-columns:repeat(2,minmax(0,1fr));gap:2rem 1rem;border-top:0}
  .t-food .item-list.has-photos.count-1{grid-template-columns:minmax(0,1fr)}
  .has-photos .card{grid-template-columns:minmax(0,1fr);justify-items:center;align-items:start;gap:.875rem;text-align:center;padding:0;border-bottom:0}
  .has-photos .card:last-child:nth-child(odd){grid-column:1/-1}
  .t-food .item-list.has-photos:not(.count-1) .card:last-child:nth-child(odd) .tile{max-width:min(15rem,calc(50% - .5rem))}
  .t-food .item-list.has-photos .tile{width:100%;max-width:15rem;border-radius:50% 50% .75rem .75rem/41.67% 41.67% .75rem .75rem}
  .has-photos .tile .initial{font-size:2.5rem}
  .has-photos .card-body{justify-items:center}
  .has-photos .card-body h3{font-size:1.25rem}
  .has-photos .card-body .tags{justify-content:center}
  .t-service .item-list.has-photos,.t-portfolio .item-list.has-photos{border-top:0;border-bottom:0}
  .t-service .item-list.has-photos{grid-template-columns:minmax(0,1fr);gap:2.25rem}
  .t-service .item-list.has-photos .row{grid-template-columns:minmax(0,1fr);align-items:start;gap:1rem;padding:0;border-bottom:0}
  .t-portfolio .item-list.has-photos{gap:2rem .75rem}
  .t-portfolio .item-list.has-photos .row{grid-template-columns:minmax(0,1fr);align-items:start;gap:.375rem;padding:0}
  .t-portfolio .has-photos .shot{margin-bottom:.375rem}
  .t-portfolio .has-photos .row.solo .shot{aspect-ratio:3/2}
  .t-portfolio .has-photos .row-body{grid-column:1;grid-row:auto}
  .t-portfolio .has-photos .row-body h3{font-size:1.125rem}
  .t-portfolio .has-photos .row-body .text{font-size:.875rem;line-height:1.7}
  .t-portfolio .has-photos .number{font-size:1rem}
  .t-portfolio .item-list.has-photos .row.no-photo + .row.no-photo{margin-top:-2rem}
  .shots,.shots.count-4,.shots.count-5,.t-portfolio .shots{grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}
  .t-portfolio .shots{gap:.75rem}
  .shots .photo,.t-portfolio .shots.count-6 .photo{aspect-ratio:1}
  .shots li:first-child:nth-last-child(odd){grid-column:1/-1;grid-row:auto}
  .shots li:first-child:nth-last-child(odd) .photo,.shots:is(.count-3,.count-5) li:first-child .photo{aspect-ratio:3/2}
  .t-portfolio .shots.count-2{grid-template-columns:minmax(0,1fr)}
  .t-portfolio .shots.count-2 .photo,.t-portfolio .shots.count-1 .photo{aspect-ratio:4/3}
  .t-portfolio .shots .photo img{inset:.5rem;width:calc(100% - 1rem);height:calc(100% - 1rem)}
  .t-food .gallery .heading{justify-items:start;text-align:left}
  .story.has-photo .wrap,.t-food .story.has-photo .wrap,.t-portfolio .story.has-photo .wrap{grid-template-columns:minmax(0,1fr);gap:2rem}
  .story-photo .photo,.t-service .story-photo .photo,.t-portfolio .story-photo .photo{aspect-ratio:4/3}
  .t-food .story-photo{max-width:13rem}
  .t-food .story-photo .photo{aspect-ratio:4/5}
  .t-portfolio .story-photo{order:0}
}
@media (max-width:30rem){
  .hero-media .panel ul{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:24rem){
  .wrap{padding:0 1.25rem}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.button{transition:none}}
.preview-bar{position:sticky;bottom:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1.25rem;padding:.75rem 1.25rem;background:#fef3c7;color:#451a03;border-top:2px solid #b45309;font-family:system-ui,-apple-system,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;font-size:.9375rem;line-height:1.5}
.preview-bar p{margin:0}
.preview-bar strong{display:inline-block;margin-right:.75rem;font-size:1.0625rem}
.preview-bar a{flex:none;display:inline-flex;align-items:center;min-height:2.75rem;padding:.5rem 1.125rem;border-radius:999px;background:#451a03;color:#fff;font-weight:700;text-decoration:none}
.preview-bar a:focus-visible{outline:3px solid #b45309;outline-offset:2px}
`;
