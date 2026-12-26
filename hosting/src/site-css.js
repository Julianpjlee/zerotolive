// 客戶網站的樣式。配色只能從下面的清單選；版面由版型決定。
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
.site{--serif:"Noto Serif TC","Songti TC","Source Han Serif TC","PMingLiU",serif;--sans:system-ui,-apple-system,"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif;--head:var(--serif);--pad:6.5rem;
  font-family:var(--sans);color:var(--ink);background:var(--bg);line-height:1.8;font-size:1rem;-webkit-font-smoothing:antialiased;overflow-x:clip}
.site h1,.site h2,.site h3,.site p,.site ol,.site ul,.site dl,.site dd{margin:0;padding:0}
.site ol,.site ul{list-style:none}
.site a{color:inherit}
.site p{text-wrap:pretty}
.wrap{width:100%;max-width:70rem;margin:0 auto;padding:0 1.5rem}
.site section{scroll-margin-top:4.5rem}
.eyebrow{font-size:.8125rem;font-weight:700;letter-spacing:.12em;color:var(--accent)}
.site h1,.site h2,.site h3{font-family:var(--head);font-weight:700;line-height:1.3;letter-spacing:.01em}
.site h2{font-size:clamp(1.75rem,3.4vw,2.375rem)}
.site h3{font-size:1.25rem}
.lead,.text{color:var(--muted)}
.note{font-size:.8125rem;letter-spacing:.04em;color:var(--muted)}
.heading{max-width:38rem;display:grid;gap:.625rem;margin-bottom:2.75rem}
.icon{display:block;width:100%;height:100%}

.top{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:1.25rem;min-height:4rem}
.brand{display:inline-flex;align-items:center;gap:.625rem;font-family:var(--head);font-weight:700;font-size:1.125rem;letter-spacing:.06em;text-decoration:none;white-space:nowrap}
.mark{display:grid;place-items:center;width:2rem;height:2rem;border-radius:50%;background:var(--brand);color:var(--on-brand);font-size:.9375rem;letter-spacing:0;line-height:1}
.top nav{display:flex;gap:1.75rem;font-size:.9375rem}
.top nav a{text-decoration:none;color:var(--muted);padding:.5rem 0;white-space:nowrap}
.top nav a:hover{color:var(--ink)}
.top nav a:last-child{color:var(--ink);font-weight:600}

.hero{position:relative;background:var(--band);overflow:hidden}
.hero .wrap{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);align-items:center;gap:3rem;padding-top:5.5rem;padding-bottom:6rem}
.hero-text{display:grid;gap:1.375rem;justify-items:start}
.hero h1{font-size:clamp(2.25rem,5.4vw,4rem);line-height:1.22}
.hero h1 span{display:block}
.hero .lead{font-size:1.125rem;max-width:30rem}
.buttons{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.5rem}
.button{display:inline-flex;align-items:center;gap:.25rem;padding:.8125rem 1.5rem;border-radius:.625rem;background:var(--brand);font-weight:600;font-size:.9375rem;text-decoration:none;border:1px solid var(--brand);transition:transform .15s}
.site a.button{color:var(--on-brand)}
.button:hover{transform:translateY(-1px)}
.site a.button.ghost{background:var(--surface);color:var(--ink);border-color:var(--line)}

.features,.items{padding:var(--pad) 0}
.feature-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.feature-list.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.feature-list.count-1{grid-template-columns:minmax(0,1fr)}
.feature-list li{display:grid;gap:.75rem;align-content:start}
.feature-list p{color:var(--muted);font-size:.9375rem;margin-top:.375rem}
.number{font-family:var(--head);font-weight:700;font-size:1.75rem;line-height:1;color:var(--accent)}
.tags{display:flex;flex-wrap:wrap;gap:.375rem;margin-top:.625rem}
.tags li{font-size:.75rem;padding:.125rem .625rem;border:1px solid var(--line);border-radius:999px;color:var(--muted);background:var(--surface)}

.story{padding:var(--pad) 0}
.story .wrap{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:4rem;align-items:center}
.story.plain .wrap{grid-template-columns:minmax(0,1fr)}
.quote{position:relative;overflow:hidden;border-radius:1.75rem;background:var(--brand);color:var(--on-brand);padding:3.5rem 3rem;display:flex;align-items:center;min-height:19rem}
.quote p{position:relative;z-index:1;font-family:var(--head);font-weight:700;font-size:clamp(1.5rem,2.6vw,2rem);line-height:1.75;letter-spacing:.06em}
.quote span{display:block}
.story-text{display:grid;gap:1rem;max-width:36rem}
.story-text p:not(.eyebrow){color:var(--muted)}

.contact{padding:0 0 var(--pad)}
.contact-box{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:2.5rem 4rem;align-items:center;padding:3rem 3.25rem;border:1px solid var(--line);border-radius:1.75rem;background:var(--surface)}
.contact-box h2{font-size:clamp(1.5rem,2.6vw,1.875rem)}
.contact-box p{color:var(--muted);margin-top:.5rem}
.info{display:grid;gap:.875rem}
.info div{display:grid;grid-template-columns:5.5rem minmax(0,1fr);gap:1rem;padding-bottom:.875rem;border-bottom:1px solid var(--line)}
.info div:last-child{border-bottom:0;padding-bottom:0}
.info dt{font-size:.8125rem;letter-spacing:.06em;color:var(--muted);padding-top:.1875rem}
.info dd{font-weight:600;overflow-wrap:anywhere}

.bottom{background:var(--brand);color:var(--on-brand);padding:4rem 0 2.25rem;--line:color-mix(in srgb,var(--on-brand) 18%,transparent);--muted:color-mix(in srgb,var(--on-brand) 72%,transparent)}
.bottom-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,.6fr) minmax(0,1.1fr);gap:2.5rem}
.bottom .mark{background:var(--on-brand);color:var(--brand)}
.bottom .tagline{color:var(--muted);font-size:.9375rem;margin-top:.75rem}
.bottom nav{display:grid;gap:.5rem;align-content:start;font-size:.9375rem}
.bottom nav a{text-decoration:none;color:var(--muted)}
.bottom nav a:hover{color:var(--on-brand)}
.bottom .credit{margin-top:3rem;padding-top:1.5rem;border-top:1px solid var(--line);font-size:.8125rem;color:var(--muted)}

/* 餐飲：拱門招牌、扇貝邊、色塊卡片 */
.t-food .hero::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1.5rem;background:radial-gradient(1.5rem 1.5rem at 50% 100%,var(--bg) 98%,transparent) 0 0/3rem 100%}
.t-food .hero .wrap{padding-bottom:7.5rem}
.emblem{position:relative;justify-self:center;width:15rem;height:21rem}
.sun{position:absolute;top:-1.75rem;right:-3rem;width:9.5rem;height:9.5rem;border-radius:50%;background:var(--t1)}
.sun::after{content:"";position:absolute;left:-13.5rem;bottom:-12.5rem;width:6rem;height:6rem;border-radius:50%;background:var(--t2)}
.arch{position:absolute;inset:0;display:grid;place-items:center;border-radius:7.5rem 7.5rem 1.25rem 1.25rem;background:var(--brand);color:var(--on-brand);box-shadow:0 1.5rem 3rem -1.5rem color-mix(in srgb,var(--brand) 60%,transparent)}
.arch::before{content:"";position:absolute;inset:.75rem;border:1px solid color-mix(in srgb,var(--on-brand) 35%,transparent);border-radius:6.75rem 6.75rem .75rem .75rem}
.arch span{writing-mode:vertical-rl;font-family:var(--serif);font-weight:700;font-size:2rem;letter-spacing:.35em;max-height:15rem;line-height:1.5}
.t-food .feature-list{border:1px solid var(--line);border-radius:1.25rem;background:var(--surface)}
.t-food .feature-list li{padding:2.25rem}
.t-food .feature-list li+li{border-left:1px solid var(--line)}
.t-food .items{background:var(--band);border-block:1px solid var(--line)}
.t-food .item-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5rem}
.t-food .item-list.count-2,.t-food .item-list.count-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.t-food .item-list.count-1{grid-template-columns:minmax(0,1fr)}
.card{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:1.25rem;background:var(--surface);overflow:hidden}
.tile{position:relative;display:grid;place-items:center;height:11rem;background:var(--t1);color:var(--brand);overflow:hidden}
.card:nth-child(3n+2) .tile{background:var(--t2)}
.card:nth-child(3n) .tile{background:var(--t3)}
.tile::before{content:"";position:absolute;width:8rem;height:8rem;border-radius:50%;background:color-mix(in srgb,var(--surface) 62%,transparent)}
.tile .icon{position:relative;width:4.25rem;height:4.25rem}
.card-body{display:grid;gap:.375rem;padding:1.5rem 1.5rem 1.75rem}
.card-body .text{font-size:.9375rem;margin-top:.25rem}
.t-food .quote{background-image:repeating-radial-gradient(circle at 100% 100%,transparent 0 2.25rem,color-mix(in srgb,var(--on-brand) 9%,transparent) 2.25rem 2.375rem)}

/* 服務業：黑體、第一個畫面就列出服務、條列式 */
.t-service{--head:var(--sans)}
.t-service h1,.t-service h2,.t-service h3{font-weight:800;letter-spacing:-.005em}
.t-service .brand{letter-spacing:.02em}
.t-service .mark{border-radius:.5rem}
.t-service .hero{background:linear-gradient(180deg,var(--surface),var(--band))}
.panel{justify-self:end;width:100%;max-width:23rem;padding:1.75rem;border-radius:1.25rem;background:var(--brand);color:var(--on-brand);box-shadow:0 2rem 3.5rem -2rem color-mix(in srgb,var(--brand) 70%,transparent)}
.panel-title{font-size:.8125rem;font-weight:700;letter-spacing:.12em;opacity:.75;margin-bottom:.75rem}
.panel li{display:flex;align-items:center;gap:.875rem;padding:.9375rem 0;border-top:1px solid color-mix(in srgb,var(--on-brand) 18%,transparent);font-weight:700;font-size:1.0625rem}
.panel .icon{flex:none;width:1.75rem;height:1.75rem;opacity:.9}
.t-service .items{background:var(--surface)}
.t-service .item-list,.t-portfolio .item-list{border-top:2px solid var(--ink)}
.row{display:grid;grid-template-columns:4.5rem minmax(0,1fr);gap:1.75rem;align-items:start;padding:2rem 0;border-bottom:1px solid var(--line)}
.badge{display:grid;place-items:center;width:4.5rem;height:4.5rem;border-radius:1rem;background:var(--t1);color:var(--brand);font-weight:800;font-size:1.25rem}
.row:nth-child(3n+2) .badge{background-color:var(--t2)}
.row:nth-child(3n) .badge{background-color:var(--t3)}
.badge .icon{width:2.5rem;height:2.5rem}
.row-body{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:.375rem 2.5rem;align-items:start;padding-top:.375rem}
.row-body h3{font-size:1.5rem;grid-row:span 2}
.row-body .note{grid-column:1}
.row-body .text,.row-body .tags{grid-column:2}
.row-body .tags{margin-top:0}
.t-service .features{background:var(--band)}
.t-service .feature-list{gap:1.5rem}
.t-service .feature-list li{padding:2rem;border-radius:1rem;background:var(--surface);border:1px solid var(--line)}
.t-service .number{font-size:1.125rem;font-weight:800}
.t-service .quote{border-radius:1.25rem;background:linear-gradient(140deg,var(--brand),color-mix(in srgb,var(--brand) 68%,var(--accent)))}
.t-service .quote p{font-weight:800;letter-spacing:.02em}
.t-service .contact-box{background:var(--band);border-color:transparent;border-radius:1.25rem}
.t-service .button,.t-service .tags li{border-radius:.5rem}

/* 個人作品：大字、圓盤、圖樣方塊、大段自述 */
.t-portfolio .hero{background:var(--bg)}
.t-portfolio .hero .wrap{grid-template-columns:minmax(0,1fr);padding-top:7rem;padding-bottom:6rem}
.t-portfolio .hero h1{font-size:clamp(2.5rem,7.4vw,5.75rem);font-weight:900;line-height:1.16}
.t-portfolio .hero .eyebrow{max-width:55%}
.t-portfolio .hero .lead{font-size:1.25rem;max-width:32rem;padding-top:1.5rem;border-top:2px solid var(--ink)}
.disc{position:absolute;top:-5rem;right:-4rem;z-index:-1;display:grid;place-items:center;width:24rem;height:24rem;border-radius:50%;background:var(--accent)}
.disc span{font-family:var(--serif);font-weight:900;font-size:11rem;line-height:1;color:var(--on-brand);transform:translate(-1.5rem,1.5rem)}
.t-portfolio .items{border-top:1px solid var(--line)}
.t-portfolio .row{grid-template-columns:7rem minmax(0,1fr);gap:2.25rem;padding:2.25rem 0}
.t-portfolio .badge{width:7rem;height:7rem;border-radius:.5rem;color:var(--ink)}
.t-portfolio .badge .icon{width:3.25rem;height:3.25rem;padding:.5rem;border-radius:50%;background:var(--surface);box-sizing:content-box}
.t-portfolio .row-body{padding-top:1rem}
.t-portfolio .row-body h3{font-size:1.75rem}
.pattern-1{background-image:repeating-linear-gradient(135deg,transparent 0 .75rem,color-mix(in srgb,var(--accent) 50%,transparent) .75rem .875rem)}
.pattern-2{background-image:radial-gradient(circle,color-mix(in srgb,var(--ink) 70%,transparent) 0 .125rem,transparent .15625rem);background-size:.875rem .875rem}
.pattern-3{background-image:repeating-radial-gradient(circle at 50% 120%,transparent 0 .875rem,color-mix(in srgb,var(--ink) 45%,transparent) .875rem .9375rem)}
.t-portfolio .story{background:var(--band)}
.t-portfolio .story-text{max-width:46rem}
.t-portfolio .story-text p:not(.eyebrow){font-family:var(--serif);font-weight:700;font-size:clamp(1.25rem,2.4vw,1.625rem);line-height:1.8;color:var(--ink)}
.t-portfolio .features{background:var(--bg)}
.t-portfolio .feature-list{gap:2.5rem}
.t-portfolio .feature-list li{padding:1.75rem 0 0;border-top:2px solid var(--ink)}
.t-portfolio .number{font-weight:900;font-size:2.5rem}
.t-portfolio .contact{padding-top:var(--pad)}
.t-portfolio .contact-box{border-radius:.5rem;background:var(--brand);color:var(--on-brand);border-color:var(--brand);--line:color-mix(in srgb,var(--on-brand) 20%,transparent);--muted:color-mix(in srgb,var(--on-brand) 72%,transparent)}
.t-portfolio .button,.t-portfolio .tags li{border-radius:999px}
.t-portfolio .bottom{background:var(--bg);color:var(--ink);border-top:1px solid var(--line);--line:#d9d2c6;--muted:#5f5951}
.t-portfolio .bottom .mark{background:var(--ink);color:var(--bg)}
.t-portfolio .bottom nav a:hover{color:var(--ink)}

@media (max-width:56rem){
  .site{--pad:3.5rem}
  .heading{margin-bottom:1.75rem}
  .hero .wrap{grid-template-columns:minmax(0,1fr);padding-top:3.25rem;padding-bottom:3.5rem;gap:2.25rem}
  .hero .lead{font-size:1.0625rem}
  .t-food .hero .wrap{padding-bottom:4.75rem}
  .emblem{display:none}
  .panel{justify-self:stretch;max-width:none}
  .t-portfolio .hero .wrap{padding-top:4.5rem;padding-bottom:3.5rem}
  .disc{width:9.5rem;height:9.5rem;top:-2.5rem;right:-2.5rem}
  .disc span{font-size:4.5rem;transform:translate(-.5rem,.75rem)}
  .feature-list,.feature-list.count-2,.t-food .item-list,.t-food .item-list.count-2,.t-food .item-list.count-4{grid-template-columns:minmax(0,1fr)}
  .t-food .feature-list li{padding:1.5rem}
  .t-food .feature-list li+li{border-left:0;border-top:1px solid var(--line)}
  .feature-list li{grid-template-columns:2.5rem minmax(0,1fr);gap:.75rem}
  .number{font-size:1.25rem;padding-top:.25rem}
  .t-service .feature-list{gap:.75rem}
  .t-service .feature-list li{padding:1.25rem}
  .t-portfolio .feature-list{gap:1.25rem}
  .t-portfolio .feature-list li{padding-top:1.25rem}
  .t-portfolio .number{font-size:1.5rem}
  .card{flex-direction:row;align-items:stretch}
  .tile{flex:none;width:6.5rem;height:auto;min-height:6.5rem}
  .tile::before{width:4.75rem;height:4.75rem}
  .tile .icon{width:2.75rem;height:2.75rem}
  .card-body{padding:1.125rem 1.25rem 1.25rem}
  .story .wrap{grid-template-columns:minmax(0,1fr);gap:2rem}
  .quote{min-height:0;padding:2.25rem 1.75rem;border-radius:1.25rem}
  .row,.t-portfolio .row{grid-template-columns:3.5rem minmax(0,1fr);gap:1rem;padding:1.5rem 0}
  .badge,.t-portfolio .badge{width:3.5rem;height:3.5rem;border-radius:.75rem}
  .badge .icon{width:2rem;height:2rem}
  .t-portfolio .badge .icon{width:1.75rem;height:1.75rem;padding:.3125rem}
  .row-body,.t-portfolio .row-body{grid-template-columns:minmax(0,1fr);padding-top:.125rem}
  .row-body h3,.t-portfolio .row-body h3{font-size:1.25rem;grid-row:auto}
  .row-body .text,.row-body .tags{grid-column:1}
  .contact-box{grid-template-columns:minmax(0,1fr);padding:2rem 1.5rem;gap:1.5rem;border-radius:1.25rem}
  .bottom{padding:3rem 0 2rem}
  .bottom-grid{grid-template-columns:minmax(0,1fr);gap:2rem}
  .bottom nav{grid-auto-flow:column;justify-content:start;gap:1.25rem}
  .bottom .credit{margin-top:2rem}
  .top nav{gap:1.125rem;font-size:.875rem}
  .top nav a:nth-child(n+3):not(:last-child){display:none}
}
@media (max-width:24rem){
  .top nav a:nth-child(n+2):not(:last-child){display:none}
  .wrap{padding:0 1.25rem}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}.button{transition:none}}
`;
