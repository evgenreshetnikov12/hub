/* Полотно: нескінченна дошка (картки, колонки, вкладені дошки, стрілки). Дані лежать у D.canvas і зберігаються разом з хабом. */
(() => {
const CSS = `
#cv{position:fixed;inset:0;z-index:900;background:#f3f1ec;color:#23262b;font-family:"Segoe UI",system-ui,sans-serif;font-size:14px;--cvA:#e2683c;--cvLine:#e3e0d8;--cvMute:#7b808a}
#cv *{box-sizing:border-box}
#cv button{font:inherit;cursor:pointer;color:inherit}
#cv .cv-top{position:absolute;left:0;right:0;top:0;height:52px;background:#fff;border-bottom:1px solid var(--cvLine);display:flex;align-items:center;gap:12px;padding:0 14px 0 10px;z-index:50}
#cv .cv-back{display:flex;align-items:center;gap:6px;border:1px solid var(--cvLine);background:#fff;border-radius:10px;padding:6px 12px;font-weight:600}
#cv .cv-back:hover{background:#f6f4ef}
#cv .cv-crumbs{display:flex;align-items:center;gap:4px;font-size:14px;min-width:0;overflow:hidden}
#cv .cv-crumbs a{color:var(--cvMute);text-decoration:none;padding:4px 6px;border-radius:6px;white-space:nowrap;cursor:pointer}
#cv .cv-crumbs a:hover{background:#f1efe9;color:#23262b}
#cv .cv-crumbs a.cur{color:#23262b;font-weight:700;cursor:default;background:none}
#cv .cv-crumbs span{color:#c3c0b8}
#cv .cv-sphchip{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:3px 10px;border-radius:99px;background:#f1efe9;color:#5e5b55;white-space:nowrap}
#cv .cv-sphchip i{width:9px;height:9px;border-radius:3px;display:block}
#cv .cv-flex{flex:1}
#cv .cv-tb{border:1px solid var(--cvLine);background:#fff;border-radius:8px;padding:5px 10px;font-size:13px}
#cv .cv-tb:hover{background:#f6f4ef}
#cv .cv-zoom{display:flex;align-items:center;border:1px solid var(--cvLine);border-radius:8px;overflow:hidden}
#cv .cv-zoom button{border:0;background:#fff;width:28px;height:28px;font-size:16px}
#cv .cv-zoom button:hover{background:#f6f4ef}
#cv .cv-zv{font-size:12px;width:46px;text-align:center;color:var(--cvMute);cursor:pointer}
#cv .cv-tools{position:absolute;left:0;top:52px;bottom:0;width:78px;background:#26282d;z-index:40;display:flex;flex-direction:column;align-items:center;padding-top:10px;gap:2px;user-select:none}
#cv .cv-tool{width:66px;padding:8px 0 6px;border-radius:10px;color:#d7d9de;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;cursor:grab;touch-action:none}
#cv .cv-tool:hover{background:#34373d;color:#fff}
#cv .cv-tool svg{width:24px;height:24px}
#cv .cv-tsep{width:44px;height:1px;background:#3b3e45;margin:6px 0}
#cv .cv-ghost{position:fixed;pointer-events:none;z-index:100;background:#fff;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:10px 14px;font-size:13px;display:none}
#cv .cv-vp{position:absolute;left:78px;top:52px;right:0;bottom:0;overflow:hidden;touch-action:none;background-color:#f3f1ec;background-image:radial-gradient(#d6d2c8 1.1px,transparent 1.2px)}
#cv .cv-vp.panning{cursor:grabbing}
#cv .cv-world{position:absolute;left:0;top:0;transform-origin:0 0}
#cv .cv-wires{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:5}
#cv .cv-layer{position:relative;z-index:1}
#cv .card.dragging{z-index:999}
#cv .cv-wires path.hit{stroke:transparent;stroke-width:10;fill:none;pointer-events:stroke;cursor:pointer}
#cv .cv-wires path.w{stroke:#8d929b;stroke-width:2;fill:none}
#cv .cv-wires path.w.on{stroke:var(--cvA);stroke-width:2.5}
#cv .cv-wires circle.hnd{fill:#fff;stroke:var(--cvA);stroke-width:2;pointer-events:all;cursor:move;vector-effect:non-scaling-stroke}
#cv .cv-band{position:absolute;border:1.5px dashed var(--cvA);background:rgba(226,104,60,.07);display:none;pointer-events:none;z-index:30}
#cv .card{position:absolute;background:var(--cc,#fff);border-radius:6px;box-shadow:0 1px 2px rgba(30,30,40,.08),0 4px 14px rgba(30,30,40,.06);user-select:none;min-height:20px;color:#23262b}
#cv .card.in-col{position:relative;left:auto!important;top:auto!important;width:auto!important;margin:0 0 8px}
#cv .card.sel{outline:2px solid var(--cvA);outline-offset:1px}
#cv .card.dragging{pointer-events:none;opacity:.92;box-shadow:0 14px 34px rgba(0,0,0,.2);z-index:999}
#cv .card.droptarget{outline:2px dashed var(--cvA);outline-offset:3px}
#cv [contenteditable]{outline:none;user-select:text;cursor:text;word-wrap:break-word;white-space:pre-wrap}
#cv [contenteditable]:empty:before{content:attr(data-ph);color:#b2b5bb;pointer-events:none}
#cv .txt{padding:12px 14px;font-size:var(--fs,14px);line-height:1.5;min-height:44px;color:var(--tc,inherit);font-weight:var(--fw,inherit);text-align:var(--ta,left)}
#cv .t-snip .txt{padding:6px 10px;font-size:var(--fs,13px);min-height:0;line-height:1.4}
#cv .t-snip{min-height:0;width:max-content;max-width:340px}
#cv .cv-mk{background:rgba(226,104,60,.16);border-bottom:2px solid rgba(226,104,60,.55);border-radius:3px}
#cv .t-group{--cc:transparent;box-shadow:none;pointer-events:none;border:1.5px dashed var(--gc,#9aa6cf);background:var(--gb,rgba(91,124,250,.05));border-radius:12px}
#cv .t-group>*{pointer-events:auto}
#cv .t-group .ghd{position:absolute;left:10px;top:-13px;display:flex;align-items:center;gap:6px;background:#f3f1ec;padding:2px 8px;border-radius:8px;cursor:grab;max-width:calc(100% - 20px)}
#cv .t-group .ghd i{width:9px;height:9px;border-radius:3px;background:var(--gc,#9aa6cf);flex:none}
#cv .t-group .gt{font-weight:700;font-size:13px;min-height:0;color:#3b3f47;white-space:nowrap;overflow:hidden}
#cv .t-group .gn{font-size:11px;color:var(--cvMute);white-space:nowrap}
#cv .t-group.sel{outline:2px solid var(--cvA);outline-offset:2px}
#cv .t-group.droptarget{outline:2px dashed var(--cvA)}
#cv .cv-sw{border:1px solid var(--cvLine);background:#fff;border-radius:8px;padding:4px 10px;font-size:13px;white-space:nowrap}
#cv .cv-sw:hover{background:#f6f4ef}
#cv .cv-crumbs .cur[contenteditable]{cursor:text;padding:4px 6px;border-radius:6px;color:#23262b;font-weight:700;white-space:nowrap}
#cv .cv-crumbs .cur[contenteditable]:hover{background:#f6f4ef}
#cv .cv-menu .row{display:flex;flex-wrap:wrap;gap:6px;padding:4px 10px 8px;align-items:center}
#cv .cv-menu .row .sw{width:20px;height:20px;border-radius:50%;border:1px solid rgba(0,0,0,.12);cursor:pointer;display:block}
#cv .cv-menu .row .sw.on{outline:2px solid var(--cvA);outline-offset:1px}
#cv .cv-menu .row button{padding:4px 9px;border:1px solid var(--cvLine);border-radius:7px;font-size:12px}
#cv .cv-menu .row button.on{background:#26282d;color:#fff;border-color:#26282d}
#cv .cv-menu hr{border:0;border-top:1px solid var(--cvLine);margin:4px 0}
#cv .t-heading{--cc:transparent;box-shadow:none}
#cv .t-heading .txt{font-size:var(--fs,28px);font-weight:var(--fw,700);line-height:1.2;padding:4px 6px;min-height:0}
#cv .t-heading.sel{outline-style:dashed}
#cv .ttl{font-weight:600;font-size:14px;padding:12px 14px 6px}
#cv .t-column .card{--cc:#fff}
#cv .card[data-c=yellow]{--cc:#fff2b8}#cv .card[data-c=green]{--cc:#dcf2e2}#cv .card[data-c=blue]{--cc:#dbe9ff}
#cv .card[data-c=pink]{--cc:#ffe0e8}#cv .card[data-c=violet]{--cc:#ebe2ff}#cv .card[data-c=gray]{--cc:#eceae5}
#cv .card[data-c=dark]{--cc:#2c2f35;color:#eef0f3}
#cv .todos{padding:2px 10px 4px}
#cv .trow{display:flex;gap:8px;align-items:flex-start;padding:3px 4px;border-radius:4px}
#cv .box{flex:none;width:16px;height:16px;border:1.6px solid #a6aab2;border-radius:4px;margin-top:3px;cursor:pointer;position:relative;background:#fff}
#cv .box.on{background:var(--cvA);border-color:var(--cvA)}
#cv .box.on:after{content:"";position:absolute;left:4px;top:0;width:4px;height:9px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
#cv .trow .tt{flex:1;font-size:14px;line-height:1.45;min-width:20px}
#cv .trow.done .tt{text-decoration:line-through;color:var(--cvMute)}
#cv .tfoot{display:flex;align-items:center;justify-content:space-between;padding:2px 14px 10px}
#cv .addrow{border:0;background:none;color:var(--cvMute);font-size:13px;padding:2px 0}
#cv .addrow:hover{color:#23262b}
#cv .prog{font-size:12px;color:var(--cvMute)}
#cv .bar{height:3px;background:#ebe8e1;margin:0 14px 10px;border-radius:2px;overflow:hidden}
#cv .bar i{display:block;height:100%;background:var(--cvA)}
#cv .lk{display:flex;gap:10px;padding:12px 14px;align-items:flex-start}
#cv .badge{flex:none;width:36px;height:36px;border-radius:8px;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;font-size:16px;text-transform:uppercase}
#cv .lk .meta{flex:1;min-width:0}
#cv .lk .lt{font-weight:600;font-size:14px;line-height:1.35}
#cv .lk .lu{font-size:12px;color:var(--cvMute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}
#cv .go{flex:none;border:1px solid var(--cvLine);background:#fff;border-radius:6px;width:28px;height:28px;font-size:14px;color:#23262b}
#cv .go:hover{background:var(--cvA);color:#fff;border-color:var(--cvA)}
#cv .urlin{margin:12px;width:calc(100% - 24px);border:1px solid var(--cvLine);border-radius:6px;padding:8px 10px;font:inherit;font-size:13px;outline:none}
#cv .urlin:focus{border-color:var(--cvA)}
#cv .tbl{border-collapse:collapse;width:100%;table-layout:fixed}
#cv .tbl td{border:1px solid #e3e0d8;vertical-align:top;padding:0}
#cv .tbl tr:first-child td{background:rgba(91,124,250,.10);font-weight:600}
#cv .tbl .cell{padding:6px 8px;font-size:13px;line-height:1.4;min-height:30px}
#cv .tblf{justify-content:flex-start;gap:14px;padding:6px 10px;opacity:0}
#cv .t-table:hover .tblf,#cv .t-table.sel .tblf{opacity:1}
#cv .t-table{padding:0;overflow:visible}
#cv .t-image img{display:block;width:100%;border-radius:6px 6px 0 0;pointer-events:none}
#cv .t-image .cap{font-size:13px;color:var(--cvMute);padding:8px 12px;min-height:0}
#cv .t-column{--cc:#f6f5f2;padding-bottom:4px;box-shadow:0 1px 2px rgba(30,30,40,.08),0 0 0 1px #e8e5de}
#cv .colhead{display:flex;flex-direction:column;align-items:center;gap:2px;padding:14px 12px 10px;cursor:grab;text-align:center}
#cv .colhead .ct{font-weight:600;font-size:16px;min-height:0;max-width:100%}
#cv .colhead .cnt{font-size:12px;color:var(--cvMute)}
#cv .colbody{padding:0 8px;min-height:60px}
#cv .colbody .empty{border:1.5px dashed #c9c5bb;border-radius:6px;color:#9a9890;font-size:12px;text-align:center;padding:18px 8px;margin-bottom:8px}
#cv .ph{height:4px;background:var(--cvA);border-radius:2px;margin:-2px 0 6px}
#cv .t-board{--cc:transparent;box-shadow:none;padding:6px 4px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
#cv .t-board.sel{outline-style:dashed;outline-offset:2px}
#cv .bicon{width:64px;height:64px;border-radius:12px;background:var(--bc,#5b7cfa);display:grid;grid-template-columns:1fr 1fr;gap:5px;padding:13px;cursor:pointer;box-shadow:0 2px 6px rgba(30,30,40,.15)}
#cv .bicon i{background:rgba(255,255,255,.85);border-radius:3px}
#cv .t-board .bn{font-weight:600;font-size:13.5px;min-height:0;max-width:100%}
#cv .t-board .bm{font-size:12px;color:var(--cvMute)}
#cv .t-board .bs{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;border-radius:99px;padding:2px 9px;background:#f1efe9;color:#5e5b55}
#cv .t-board .bs i{width:8px;height:8px;border-radius:3px;display:block}
#cv .cn{position:absolute;right:-7px;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:50%;background:#fff;border:2px solid var(--cvA);opacity:0;cursor:crosshair;transition:opacity .12s;z-index:2}
#cv .card:hover>.cn{opacity:1}
#cv .rs{position:absolute;right:-4px;bottom:-4px;width:14px;height:14px;cursor:nwse-resize;opacity:0}
#cv .rs:after{content:"";position:absolute;right:4px;bottom:4px;width:7px;height:7px;border-right:2px solid #b8b5ad;border-bottom:2px solid #b8b5ad}
#cv .card:hover>.rs,#cv .card.sel>.rs{opacity:1}
#cv .cv-selbar{position:absolute;left:50%;transform:translateX(-50%);top:64px;background:#fff;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.14);padding:6px 8px;display:none;align-items:center;gap:6px;z-index:45}
#cv .cv-selbar .sw{width:22px;height:22px;border-radius:50%;border:1px solid rgba(0,0,0,.12);cursor:pointer}
#cv .cv-selbar .sw:hover{transform:scale(1.12)}
#cv .cv-selbar .dv{width:1px;height:22px;background:var(--cvLine);margin:0 4px}
#cv .cv-selbar .cv-b{border:0;background:none;padding:4px 8px;border-radius:6px;font-size:13px}
#cv .cv-selbar .cv-b:hover{background:#f3f1ec}
#cv .cv-selbar .cv-b.del{color:#c43d2b}
#cv .cv-menu{position:absolute;background:#fff;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:6px;z-index:60;min-width:220px;display:flex;flex-direction:column}
#cv .cv-menu button{display:flex;align-items:center;gap:8px;text-align:left;border:0;background:none;padding:7px 10px;border-radius:7px;font-size:13px}
#cv .cv-menu button:hover{background:#f3f1ec}
#cv .cv-hubmenu{max-height:72vh;overflow-y:auto;min-width:240px}#cv .cv-hubmenu i{width:10px;height:10px;border-radius:50%;flex:none}
#cv .cv-hubmenu .mh,#cv .cv-menu .mh{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:#8d929b;padding:8px 10px 3px}
#cv .card.hlive{border-top:3px solid rgba(0,0,0,.12)}
#cv .hhd{display:flex;align-items:baseline;gap:8px;padding:9px 12px 4px;min-width:0}
#cv .hhd b{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cv .hk{font-size:10.5px;font-weight:700;color:rgba(0,0,0,.45);text-transform:uppercase;letter-spacing:.4px;white-space:nowrap;display:inline-flex;align-items:center;gap:5px}
#cv .htx{padding:4px 14px 14px;font-size:14px;line-height:1.45;min-height:50px}
#cv .htx .ck{position:relative;padding-left:22px}#cv .htx .ck::before{content:"";position:absolute;left:0;top:.2em;width:13px;height:13px;border:2px solid rgba(0,0,0,.45);border-radius:4px;background:#fff;cursor:pointer}
#cv .htx .ck.on{text-decoration:line-through;color:rgba(0,0,0,.45)}#cv .htx .ck.on::before{background:#0E9F6E;border-color:#0E9F6E}
#cv .htx .bl{position:relative;padding-left:16px}#cv .htx .bl::before{content:'•';position:absolute;left:3px;font-weight:800}
#cv .htx mark{background:#FFE14D}#cv .htx .slink{color:#2F5BD3;background:rgba(255,255,255,.55);border-radius:5px;padding:0 4px;text-decoration:none}
#cv .hgone{padding:16px;font-size:13px;color:#7b808a}
#cv .hcolhd{align-items:center;padding-bottom:6px;border-bottom:1px solid #eeece7}#cv .hdot{width:12px;height:12px;border-radius:50%;flex:none}
#cv .hct{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}#cv .hsd{width:7px;height:7px;border-radius:50%}
#cv .hcnt{font-size:12px;font-weight:700;color:#7b808a;background:#f1efea;border-radius:99px;padding:1px 8px}
#cv .t-hcol .todos{padding-top:6px}#cv .trow.done .tt{text-decoration:line-through;color:#9a9ea6}#cv .trow.hfire .tt::after{content:' 🔥'}
#cv .hempty{font-size:12.5px;color:#9a9ea6;padding:6px 4px}
#cv .hfoot{display:flex;gap:6px;align-items:center;padding:4px 10px 10px}#cv .hadd{flex:1;min-width:0;height:30px;border:1px solid #e2dfd8;border-radius:8px;padding:0 9px;font-size:13px;background:#faf9f6}
#cv .hwxc{background:linear-gradient(160deg,#3d6be0,#2F5BD3);color:#fff;border-top:0}#cv .hwx{padding:14px 16px}
#cv .hevs{padding:6px 10px;display:flex;flex-direction:column;gap:6px}#cv .hev{display:flex;gap:8px}#cv .hevt{width:40px;flex:none;font-size:12px;font-weight:600;color:#7b808a;padding-top:6px}
#cv .hevb{flex:1;display:flex;flex-direction:column;padding:6px 10px;border-radius:8px;font-size:13px}#cv .hevb small{font-size:11.5px;color:#4a4741}
#cv .cv-menu button.on{font-weight:700}
#cv .cv-menu i{width:10px;height:10px;border-radius:3px;display:block;flex:none}
#cv .cv-menu .mh{font-size:11px;color:var(--cvMute);text-transform:uppercase;letter-spacing:.6px;padding:4px 10px}
#cv .cv-toast{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);background:#26282d;color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;z-index:200;opacity:0;transition:opacity .2s;pointer-events:none;max-width:80vw}
#cv .cv-toast.on{opacity:1}
#cv .cv-help{position:absolute;right:14px;top:62px;width:330px;background:#fff;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.16);padding:16px 18px;z-index:60;font-size:13px;line-height:1.55;display:none}
#cv .cv-help h3{margin:0 0 8px;font-size:15px}
#cv .cv-help kbd{background:#f1efe9;border:1px solid var(--cvLine);border-radius:4px;padding:0 5px;font-family:inherit;font-size:12px}
#cv .cv-help ul{margin:0;padding-left:18px}
`;
const HTML = `
<div class="cv-top">
  <button class="cv-back" data-a="close" title="Повернутися в хаб">← Хаб</button>
  <div class="cv-crumbs"></div><button class="cv-sw" data-a="switch" title="Перемкнути полотно, створити нове або змінити його місце">Полотна ▾</button><span class="cv-sphchip" hidden></span>
  <div class="cv-flex"></div>
  <div class="cv-zoom"><button data-a="zout" title="Зменшити">−</button><span class="cv-zv" data-a="fit" title="Показати все">100%</span><button data-a="zin" title="Збільшити">+</button></div>
  <button class="cv-tb" data-a="fit">Показати все</button>
  <button class="cv-tb" data-a="help">?</button>
</div>
<div class="cv-tools">
  <div class="cv-tool" data-t="note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>Нотатка</div>
  <div class="cv-tool" data-t="todo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="4" width="5" height="5" rx="1"/><path d="m4.8 6.5 1.2 1.2 2-2.2M11 6.5h9.5"/><rect x="3.5" y="14" width="5" height="5" rx="1"/><path d="M11 16.5h9.5"/></svg>Чекліст</div>
  <div class="cv-tool" data-t="link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>Посилання</div>
  <div class="cv-tool" data-t="line"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19 18 6"/><path d="M11 6h7v7"/></svg>Лінія</div>
  <div class="cv-tool" data-t="table"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 15h18M9 4v16M15 4v16"/></svg>Таблиця</div>
  <div class="cv-tool" data-t="image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-5 4 4 3-3 4 4"/></svg>Зображення</div>
  <div class="cv-tool" data-t="heading"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 5v14M18 5v14M6 12h12"/></svg>Заголовок</div>
  <div class="cv-tsep"></div>
  <div class="cv-tool" data-t="column"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="3" width="14" height="18" rx="2"/><rect x="7.5" y="7" width="9" height="4" rx="1"/><rect x="7.5" y="13" width="9" height="4" rx="1"/></svg>Колонка</div>
  <div class="cv-tool" data-t="board"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>Дошка</div>
  <div class="cv-tsep"></div>
  <div class="cv-tool cv-hubtool" title="Додати стікер, етап канбану, погоду чи календар з хаба"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 4l9 6.5"/><path d="M5.5 9v10.5h13V9"/><path d="M10 19.5v-5h4v5"/></svg>З хаба</div>
</div>
<div class="cv-ghost"></div>
<div class="cv-vp">
  <div class="cv-world"><svg class="cv-wires"><defs><marker id="cvAh" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#8d929b"/></marker><marker id="cvAhOn" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#e2683c"/></marker></defs><g class="cv-wg"></g></svg><div class="cv-layer"></div></div>
  <div class="cv-band"></div>
</div>
<div class="cv-selbar"></div>
<div class="cv-toast"></div>
<div class="cv-help">
  <h3>Як користуватись полотном</h3>
  <ul>
    <li>Перетягни інструмент зліва на полотно (або просто клацни).</li>
    <li><b>Подвійний клік</b> по порожньому місцю — нова нотатка.</li>
    <li><b>Тягни по фону</b> лівою кнопкою — виділити картки рамкою.</li>
    <li><b>Колесо миші</b> — гортати, <kbd>Shift</kbd>+колесо — вбік, <kbd>Ctrl</kbd>+колесо — масштаб.</li>
    <li>Рухати полотно: затисни <kbd>Пробіл</kbd> або колесо миші й тягни.</li>
    <li>Клік по тексту — редагувати. Тягни картку — перемістити.</li>
    <li>Кинь картку в <b>колонку</b>, щоб скласти список, або на <b>дошку</b> — щоб перенести всередину.</li>
    <li>Потягни <b>крапку</b> з правого краю картки на іншу — буде стрілка. Інструмент <b>«Лінія»</b> — вільна стрілка: тягни її кінці, кинь кінець на картку — прив'яжеться.</li>
    <li>У <b>таблиці</b>: <kbd>Tab</kbd> — наступна клітинка, <kbd>Enter</kbd> — нижче.</li>
    <li>Фото: перетягни з Провідника або встав <kbd>Ctrl+V</kbd>.</li>
    <li>Виділи текст у картці й <b>потягни виділене</b> на полотно — з'явиться блок з цим текстом і лінія від нього.</li>
    <li>Виділи кілька карток → <b>«Згрупувати»</b> (<kbd>Ctrl+G</kbd>). Групи можна класти в групи; тягни групу за назву.</li>
    <li>Виділи лінію чи текстову картку → <b>«Вигляд»</b>: колір, товщина, стиль, розмір тексту.</li>
    <li><b>«Полотна ▾»</b> угорі — перемкнутися на інше полотно, створити нове, задати місце (загальне чи сфера).</li>
    <li>Дошка: клік — виділити й перейменувати, <b>подвійний клік</b> — відкрити.</li>
    <li>Виділи дошку → «Прив'язати до сфери», і вона відкриватиметься зі сфери.</li>
    <li><kbd>Delete</kbd> видалити, <kbd>Ctrl+D</kbd> дублювати, <kbd>Ctrl+Z</kbd> скасувати.</li>
  </ul>
  <p style="margin:10px 0 0;color:#7b808a">Усе зберігається разом з даними хаба на цьому комп'ютері.</p>
</div>
<input type="file" class="cv-imgin" accept="image/*" multiple hidden>`;

let H = null, root = null, curId = 'root', isOpen = false, spaceDown = false, wheelT = null;
const q = (s) => root.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);
const COLORS = [['', '#ffffff'], ['yellow', '#fff2b8'], ['green', '#dcf2e2'], ['blue', '#dbe9ff'], ['pink', '#ffe0e8'], ['violet', '#ebe2ff'], ['gray', '#eceae5'], ['dark', '#2c2f35']];
const BOARDC = ['#5b7cfa', '#e2683c', '#2fa36b', '#c2489a', '#f2b33d', '#6b5bd6', '#3a8fb7'];
let vp, world, layer, wg, band, selbar;
let sel = new Set(), selLink = null, undoStack = [], redoStack = [], tempWire = null, act = null, pendingImgPos = null;

/* ---------- data ---------- */
const newBoard = (name, parent) => ({ id: uid(), name, parent, items: [], links: [], view: { x: 60, y: 40, z: 1 } });
function C() {
  const d = H.getD();
  if (!d.canvas || !d.canvas.boards) d.canvas = { boards: {} };
  if (!d.canvas.boards.root) d.canvas.boards.root = { id: 'root', name: 'Загальне полотно', parent: null, items: [], links: [], view: { x: 60, y: 40, z: 1 } };
  return d.canvas;
}
const B = () => C().boards[curId] || C().boards.root;
const V = () => B().view;
const find = (id) => B().items.find((i) => i.id === id);
const spheres = () => H.getD().spheres || [];
const sphereOf = (bid) => spheres().find((s) => s.board === bid);
function save() { H.save(); }
function snap() { undoStack.push(JSON.stringify(C())); if (undoStack.length > 50) undoStack.shift(); redoStack = []; }
function restore(js) { H.getD().canvas = JSON.parse(js); if (!C().boards[curId]) curId = 'root'; sel.clear(); render(); save(); }
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(C())); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(C())); restore(redoStack.pop()); }
// дошки без батька, не прив'язані до жодної сфери (наприклад, сферу видалили), повертаються на загальне полотно
function heal() {
  const c = C(), r = c.boards.root;
  Object.values(c.boards).forEach((b) => {
    if (b.id === 'root') return;
    const linked = spheres().some((s) => s.board === b.id);
    if (b.parent && !c.boards[b.parent]) b.parent = null;
    if (!b.parent && !linked && !b.top) {
      b.parent = 'root';
      if (!r.items.some((i) => i.type === 'board' && i.board === b.id)) r.items.push({ id: uid(), type: 'board', x: 40 + (r.items.length % 5) * 30, y: 40 + (r.items.length % 5) * 30, w: 170, board: b.id, color: BOARDC[0] });
    }
  });
  spheres().forEach((s) => { if (s.board && !c.boards[s.board]) s.board = null; });
}

/* ---------- view ---------- */
function applyView() {
  const v = V();
  world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`;
  const g = 22 * v.z; vp.style.backgroundSize = `${g}px ${g}px`; vp.style.backgroundPosition = `${v.x}px ${v.y}px`;
  q('.cv-zv').textContent = Math.round(v.z * 100) + '%';
}
function toWorld(cx, cy) { const r = vp.getBoundingClientRect(), v = V(); return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z }; }
function elRect(el) { const r = el.getBoundingClientRect(), p = toWorld(r.left, r.top), z = V().z; return { x: p.x, y: p.y, w: r.width / z, h: r.height / z }; }
function zoomAt(nz, cx, cy) {
  const v = V(); nz = Math.min(3, Math.max(0.15, nz));
  const r = vp.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
  v.x = px - (px - v.x) * nz / v.z; v.y = py - (py - v.y) * nz / v.z; v.z = nz; applyView(); save();
}
function zoomCenter(f) { const r = vp.getBoundingClientRect(); zoomAt(V().z * f, r.left + r.width / 2, r.top + r.height / 2); }
function fit() {
  const els = [...layer.children]; const v = V();
  if (!els.length) { v.x = 60; v.y = 40; v.z = 1; applyView(); return; }
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  els.forEach((e) => { const r = elRect(e); a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h); });
  const r = vp.getBoundingClientRect(), pad = 60;
  v.z = Math.max(0.15, Math.min(1.2, (r.width - pad * 2) / (c - a), (r.height - pad * 2) / (d - b)));
  v.x = (r.width - (c - a) * v.z) / 2 - a * v.z; v.y = (r.height - (d - b) * v.z) / 2 - b * v.z; applyView(); save();
}

/* ---------- helpers ---------- */
function h(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
const cleanRich = (html) => { const t = document.createElement('template'); t.innerHTML = html; t.content.querySelectorAll('script,style,iframe,object,embed,img').forEach((n) => n.remove()); t.content.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name) || a.name === 'style' || a.name === 'href' || a.name === 'src') n.removeAttribute(a.name); })); return t.innerHTML; };
let editSnapped = false;
function ed(cls, obj, key, ph, rich, onEnter) {
  const e = h('div', cls); e.contentEditable = 'true'; e.spellcheck = false; e.dataset.ph = ph; if (rich) e.dataset.rich = '1';
  if (rich) e.innerHTML = cleanRich(obj[key] || ''); else e.textContent = obj[key] || '';
  e.addEventListener('focus', () => { editSnapped = false; });
  e.addEventListener('input', () => {
    if (!editSnapped) { snap(); editSnapped = true; }
    if (rich) { if (e.innerHTML === '<br>') e.innerHTML = ''; obj[key] = e.innerHTML; } else obj[key] = e.innerText.replace(/\n$/, '');
    if (C().boards[obj.id] === obj) renderCrumbs();
    save(); drawWires();
  });
  e.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { e.blur(); ev.stopPropagation(); }
    if (!rich && ev.key === 'Enter') { ev.preventDefault(); if (onEnter) onEnter(); else e.blur(); }
  });
  e.addEventListener('paste', (ev) => { ev.preventDefault(); ev.stopPropagation(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); });
  return e;
}
function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }
function hue(s) { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return BOARDC[x % BOARDC.length]; }
function normUrl(u) { u = u.trim(); if (!u) return ''; if (!/^[a-z]+:\/\//i.test(u) && !/^[a-z]:\\/i.test(u)) u = 'https://' + u; return u; }
const isLocal = (u) => /^[a-z]:[\\/]/i.test(u) || /^\\\\/.test(u);
const escT = (t) => t.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
function toast(t, ms = 2600) { const e = q('.cv-toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), ms); }
function focusEnd(el) { if (!el) return; el.focus(); if (el.tagName === 'INPUT') return; const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
const cardEl = (id) => layer.querySelector(`.card[data-id="${id}"]`);
function plural(n, a, b, c) { const m = n % 10, k = n % 100; if (m === 1 && k !== 11) return a; if (m >= 2 && m <= 4 && (k < 12 || k > 14)) return b; return c; }

/* ---------- render ---------- */
function render() {
  if (!isOpen) return;
  layer.innerHTML = '';
  const top = B().items.filter((i) => !i.col);
  top.filter((i) => i.type === 'group').sort((a, b) => gDepth(a) - gDepth(b)).forEach((i) => layer.append(renderItem(i)));
  top.filter((i) => i.type !== 'group').forEach((i) => layer.append(renderItem(i)));
  applyView(); renderCrumbs(); updateSelbar();
  requestAnimationFrame(drawWires);
}
function renderItem(it) {
  const el = h('div', 'card t-' + it.type + (it.col ? ' in-col' : ''));
  el.dataset.id = it.id;
  if (!it.col) { el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; }
  if (it.w) el.style.width = it.w + 'px';
  if (it.color && it.type !== 'board') el.dataset.c = it.color;
  if (sel.has(it.id)) el.classList.add('sel');
  if (it.fs) el.style.setProperty('--fs', it.fs + 'px'); if (it.tc) el.style.setProperty('--tc', it.tc); if (it.fw) el.style.setProperty('--fw', it.fw); if (it.ta) el.style.setProperty('--ta', it.ta);
  const focusRow = (i) => focusEnd(cardEl(it.id) && cardEl(it.id).querySelector(`[data-ti="${i}"]`));
  switch (it.type) {
    case 'note': el.append(ed('txt', it, 'text', 'Напиши щось…', true)); break;
    case 'snip': el.append(ed('txt', it, 'text', 'Текст', true)); break;
    case 'group': {
      el.style.height = (it.h || 200) + 'px';
      if (it.gc) { el.style.setProperty('--gc', it.gc); el.style.setProperty('--gb', it.gc + '12'); }
      const hd = h('div', 'ghd'); hd.append(h('i'), ed('gt', it, 'title', 'Група', false));
      const n = B().items.filter((x) => x.grp === it.id).length; hd.append(h('span', 'gn', n ? String(n) : ''));
      el.append(hd); break;
    }
    case 'heading': el.append(ed('txt', it, 'text', 'Заголовок', false)); break;
    case 'todo': {
      el.append(ed('ttl', it, 'title', 'Список справ', false, () => { snap(); it.todos.unshift({ t: '', d: false }); render(); save(); focusRow(0); }));
      const done = it.todos.filter((t) => t.d).length;
      if (it.todos.length) { const bar = h('div', 'bar'), i = h('i'); i.style.width = (done / it.todos.length * 100) + '%'; bar.append(i); el.append(bar); }
      const list = h('div', 'todos');
      it.todos.forEach((t, i) => {
        const row = h('div', 'trow' + (t.d ? ' done' : ''));
        const bx = h('span', 'box' + (t.d ? ' on' : '')); bx.onclick = () => { snap(); t.d = !t.d; render(); save(); };
        const tt = ed('tt', t, 't', 'Пункт', false, () => { snap(); it.todos.splice(i + 1, 0, { t: '', d: false }); render(); save(); focusRow(i + 1); });
        tt.dataset.ti = i;
        tt.addEventListener('keydown', (ev) => { if (ev.key === 'Backspace' && !t.t && it.todos.length > 1) { ev.preventDefault(); snap(); it.todos.splice(i, 1); render(); save(); focusRow(Math.max(0, i - 1)); } });
        row.append(bx, tt); list.append(row);
      });
      el.append(list);
      const f = h('div', 'tfoot'), add = h('button', 'addrow', '+ пункт');
      add.onclick = () => { snap(); it.todos.push({ t: '', d: false }); render(); save(); focusRow(it.todos.length - 1); };
      f.append(add, h('span', 'prog', it.todos.length ? `${done} з ${it.todos.length}` : '')); el.append(f);
      break;
    }
    case 'link': {
      if (!it.url) {
        const inp = h('input', 'urlin'); inp.placeholder = 'Встав посилання і натисни Enter';
        inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && inp.value.trim()) { snap(); it.url = normUrl(inp.value); it.title = it.title || (isLocal(it.url) ? it.url.split(/[\\/]/).pop() : host(it.url)); render(); save(); } if (ev.key === 'Escape') inp.blur(); });
        el.append(inp);
      } else {
        const loc = isLocal(it.url), hn = loc ? 'На компі' : host(it.url);
        const w = h('div', 'lk'), bg = h('div', 'badge', (it.title || hn).trim().charAt(0)); bg.style.background = loc ? '#7b808a' : hue(hn);
        const m = h('div', 'meta'); m.append(ed('lt', it, 'title', 'Назва', false)); const u = h('div', 'lu', loc ? it.url : hn); u.title = it.url; m.append(u);
        const go = h('button', 'go', '↗'); go.title = loc ? 'Відкрити на компі' : 'Відкрити в браузері'; go.onclick = () => H.openUrl(it.url);
        w.append(bg, m, go); el.append(w);
      }
      break;
    }
    case 'image': {
      const img = h('img'); img.src = it.src; img.draggable = false; img.onload = () => drawWires(); el.append(img);
      el.append(ed('cap txt', it, 'caption', 'Підпис…', false)); break;
    }
    case 'table': {
      const tb = h('table', 'tbl'), cols = Math.max(1, ...it.rows.map((r) => r.length));
      it.rows.forEach((r, ri) => {
        const tr = h('tr');
        for (let ci = 0; ci < cols; ci++) {
          if (r[ci] == null) r[ci] = '';
          const td = h('td'); const c = ed('cell', r, ci, '', false, () => { const nx = cardEl(it.id).querySelector(`[data-rc="${ri + 1}-${ci}"]`); if (nx) focusEnd(nx); else { snap(); it.rows.push(Array(cols).fill('')); render(); save(); focusEnd(cardEl(it.id).querySelector(`[data-rc="${ri + 1}-${ci}"]`)); } });
          c.dataset.rc = ri + '-' + ci;
          c.addEventListener('keydown', (ev) => { if (ev.key === 'Tab') { ev.preventDefault(); const n = ri * cols + ci + (ev.shiftKey ? -1 : 1); const nx = cardEl(it.id).querySelector(`[data-rc="${Math.floor(n / cols)}-${(n % cols + cols) % cols}"]`); if (nx) focusEnd(nx); } });
          td.append(c); tr.append(td);
        }
        tb.append(tr);
      });
      el.append(tb);
      const f = h('div', 'tfoot tblf'), ar = h('button', 'addrow', '+ рядок'), ac = h('button', 'addrow', '+ стовпчик');
      ar.onclick = () => { snap(); it.rows.push(Array(cols).fill('')); render(); save(); };
      ac.onclick = () => { snap(); it.rows.forEach((r) => r.push('')); it.w = (it.w || 460) + 120; render(); save(); };
      f.append(ar, ac); el.append(f);
      break;
    }
    case 'column': {
      const hd = h('div', 'colhead'); hd.append(ed('ct', it, 'title', 'Назва колонки', false));
      const kids = (it.kids || []).map(find).filter(Boolean);
      hd.append(h('div', 'cnt', kids.length + ' ' + plural(kids.length, 'картка', 'картки', 'карток'))); el.append(hd);
      const body = h('div', 'colbody'); body.dataset.col = it.id;
      kids.forEach((k) => body.append(renderItem(k)));
      if (!kids.length) body.append(h('div', 'empty', 'Перетягни картки сюди'));
      el.append(body); break;
    }
    case 'hstk': {
      const k = H.hub.stk(it.ref);
      if (!k) { el.append(h('div', 'hgone', 'Цього стікера вже немає в хабі')); break; }
      el.style.setProperty('--cc', H.hub.stkColor(k)); el.classList.add('hlive');
      const hd = h('div', 'hhd'); hd.append(h('span', 'hk', 'Стікер з хаба'), h('b', '', k.title || '')); el.append(hd);
      const tx = h('div', 'htx'); tx.contentEditable = 'true'; tx.spellcheck = false; tx.innerHTML = H.hub.stkHtml(k);
      let tm = null; const push = () => { clearTimeout(tm); H.hub.setStk(k.id, tx.innerHTML); };
      tx.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(push, 250); drawWires(); });
      tx.addEventListener('blur', push);
      tx.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { tx.blur(); ev.stopPropagation(); } });
      tx.addEventListener('pointerdown', (ev) => { const c = ev.target.closest('.ck'); if (!c) return; if ((ev.clientX - c.getBoundingClientRect().left) / V().z > 20) return; ev.preventDefault(); ev.stopPropagation(); c.classList.toggle('on'); push(); });
      el.append(tx); break;
    }
    case 'hcol': {
      const sp = H.hub.sphere(it.sid), c = sp && H.hub.cols(sp).find((x) => x.id === it.cid);
      if (!c) { el.append(h('div', 'hgone', 'Цього етапу вже немає в хабі')); break; }
      el.classList.add('hlive');
      const tasks = H.hub.tasksIn(sp, c.id);
      const hd = h('div', 'hhd hcolhd'); const dot = h('i', 'hdot'); dot.style.background = c.color;
      const nm = h('b', '', c.name); const sn = h('span', 'hk'); const sd = h('i', 'hsd'); sd.style.background = sp.color; sn.append(sd, document.createTextNode(sp.name));
      const ttl = h('div', 'hct'); ttl.append(sn, nm);
      hd.append(dot, ttl, h('span', 'hcnt', String(tasks.length))); el.append(hd);
      const list = h('div', 'todos');
      tasks.forEach((t) => {
        const row = h('div', 'trow' + (c.id === 'done' ? ' done' : ''));
        const bx = h('span', 'box' + (c.id === 'done' ? ' on' : '')); bx.title = c.id === 'done' ? 'Повернути в роботу' : 'Виконано';
        bx.onclick = () => { H.hub.toggleDone(sp, t); render(); };
        const tt = ed('tt', t, 'text', 'Задача', false); tt.addEventListener('blur', () => H.hub.changed());
        if (t.fire) row.classList.add('hfire');
        row.append(bx, tt); list.append(row);
      });
      if (!tasks.length) list.append(h('div', 'hempty', 'Тут поки порожньо'));
      el.append(list);
      const f = h('div', 'tfoot hfoot'), inp = h('input', 'hadd'); inp.placeholder = '+ задача';
      inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter' && inp.value.trim()) { H.hub.addTask(sp, c.id, inp.value.trim()); render(); const n = cardEl(it.id); const i2 = n && n.querySelector('.hadd'); if (i2) i2.focus(); } if (ev.key === 'Escape') inp.blur(); });
      const go = h('button', 'addrow', 'Відкрити в хабі ↗'); go.onclick = () => { close(); H.hub.openSphere(sp.id); };
      f.append(inp, go); el.append(f); break;
    }
    case 'hwx': {
      el.classList.add('hlive', 'hwxc'); const box = h('div', 'hwx'); box.innerHTML = H.hub.wxHtml() || '<div class="hgone" style="color:#fff">Погода ще не завантажилась. Перевір місто в налаштуваннях хаба.</div>';
      el.append(box); break;
    }
    case 'hcal': {
      el.classList.add('hlive'); const cal = H.hub.events();
      const hd = h('div', 'hhd'); hd.append(h('span', 'hk', 'Календар'), h('b', '', cal.title)); el.append(hd);
      const list = h('div', 'hevs');
      if (cal.msg) list.append(h('div', 'hempty', cal.msg));
      (cal.items || []).forEach((e) => { const r = h('div', 'hev'); r.append(h('span', 'hevt', e.time)); const b = h('div', 'hevb'); b.style.background = e.bg; b.style.boxShadow = 'inset 3px 0 0 ' + e.bar; b.append(h('b', '', e.title)); if (e.end) b.append(h('small', '', 'до ' + e.end)); r.append(b); list.append(r); });
      el.append(list);
      const f = h('div', 'tfoot hfoot'), go = h('button', 'addrow', 'Відкрити календар ↗'); go.onclick = () => H.hub.openCal(); f.append(go); el.append(f); break;
    }
    case 'board': {
      const b = C().boards[it.board] || { name: '?', items: [] };
      const ic = h('div', 'bicon'); ic.style.setProperty('--bc', it.color || '#5b7cfa'); for (let i = 0; i < 4; i++) ic.append(h('i'));
      ic.title = 'Двічі клацни, щоб відкрити';
      el.append(ic, ed('bn', b, 'name', 'Назва дошки', false));
      const n = b.items.filter((x) => !x.col).length; el.append(h('div', 'bm', n ? `${n} ${plural(n, 'картка', 'картки', 'карток')}` : 'порожня'));
      const sp = sphereOf(it.board);
      if (sp) { const s = h('span', 'bs'), i = h('i'); i.style.background = sp.color; s.append(i, document.createTextNode(sp.name)); el.append(s); }
      el.addEventListener('dblclick', (e) => { if (!e.target.isContentEditable) openBoard(it.board); });
      break;
    }
  }
  el.append(h('div', 'cn'));
  if (!it.col && it.type !== 'board') el.append(h('div', 'rs'));
  return el;
}
/* ---------- групи ---------- */
function gDepth(g) { let d = 0, c = g, seen = new Set(); while (c && c.grp && !seen.has(c.id)) { seen.add(c.id); c = find(c.grp); d++; } return d; }
function descendants(gid) { const out = new Set(), walk = (id) => B().items.forEach((i) => { if (i.grp === id && !out.has(i.id)) { out.add(i.id); if (i.type === 'group') walk(i.id); } }); walk(gid); return out; }
function itemRect(it) { if (it.type === 'group') return { x: it.x, y: it.y, w: it.w, h: it.h || 200 }; const el = cardEl(it.id); return el ? elRect(el) : { x: it.x, y: it.y, w: it.w || 200, h: 80 }; }
function growGroup(g, r) {
  const pad = 20, head = 26; let ch = false;
  if (r.x - pad < g.x) { g.w += g.x - (r.x - pad); g.x = r.x - pad; ch = true; }
  if (r.y - head < g.y) { g.h = (g.h || 200) + g.y - (r.y - head); g.y = r.y - head; ch = true; }
  if (r.x + r.w + pad > g.x + g.w) { g.w = r.x + r.w + pad - g.x; ch = true; }
  if (r.y + r.h + pad > g.y + (g.h || 200)) { g.h = r.y + r.h + pad - g.y; ch = true; }
  if (ch && g.grp) { const p = find(g.grp); if (p) growGroup(p, { x: g.x, y: g.y, w: g.w, h: g.h }); }
}
function groupSel() {
  const items = [...sel].map(find).filter((i) => i && !i.col); if (!items.length) return;
  snap();
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  items.forEach((i) => { const r = itemRect(i); a = Math.min(a, r.x); b = Math.min(b, r.y); c = Math.max(c, r.x + r.w); d = Math.max(d, r.y + r.h); });
  const par = items.every((i) => i.grp && i.grp === items[0].grp) ? items[0].grp : null;
  const g = { id: uid(), type: 'group', x: Math.round(a - 24), y: Math.round(b - 36), w: Math.round(c - a + 48), h: Math.round(d - b + 60), title: '', grp: par || undefined };
  if (!par) delete g.grp;
  const firstIdx = Math.min(...items.map((i) => B().items.indexOf(i)));
  B().items.splice(firstIdx, 0, g);
  items.forEach((i) => { i.grp = g.id; });
  if (par) { const p = find(par); if (p) growGroup(p, g); }
  sel = new Set([g.id]); render(); save();
  const t = cardEl(g.id) && cardEl(g.id).querySelector('.gt'); if (t) focusEnd(t);
}
function ungroup(g) {
  snap(); B().items.forEach((i) => { if (i.grp === g.id) { if (g.grp) i.grp = g.grp; else delete i.grp; } });
  B().items = B().items.filter((i) => i !== g); sel.clear(); render(); save();
}
// після перетягування: картка потрапляє в найглибшу групу, над якою її відпустили
function regroup(moved) {
  const ids = new Set(moved.map((i) => i.id));
  const groups = B().items.filter((g) => g.type === 'group' && !ids.has(g.id));
  moved.forEach((it) => {
    if (it.col || (it.grp && ids.has(it.grp))) return;
    const r = itemRect(it), cx = r.x + r.w / 2, cy = r.y + Math.min(r.h / 2, 30);
    let best = null; groups.forEach((g) => { if (cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + (g.h || 200) && (!best || gDepth(g) > gDepth(best))) best = g; });
    if (best) { it.grp = best.id; growGroup(best, r); } else delete it.grp;
  });
}
/* ---------- вигляд ліній і тексту ---------- */
const PAL = ['#23262b', '#8d929b', '#e2683c', '#e5484d', '#f2b33d', '#2fa36b', '#2f5bd3', '#6b5bd6', '#c2489a'];
function markerFor(color) {
  const id = 'cvM' + color.replace(/[^0-9a-z]/gi, '');
  if (!root.querySelector('#' + id)) {
    const ns = 'http://www.w3.org/2000/svg', m = document.createElementNS(ns, 'marker');
    [['id', id], ['viewBox', '0 0 10 10'], ['refX', '8'], ['refY', '5'], ['markerWidth', '7'], ['markerHeight', '7'], ['orient', 'auto-start-reverse']].forEach(([k, v]) => m.setAttribute(k, v));
    const pth = document.createElementNS(ns, 'path'); pth.setAttribute('d', 'M0 0 10 5 0 10z'); pth.setAttribute('fill', color); m.append(pth);
    root.querySelector('.cv-wires defs').append(m);
  }
  return 'url(#' + id + ')';
}
function menuAt(btn) { closeMenu(); const m = h('div', 'cv-menu'); const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect(); m.style.left = (r.left - rr.left) + 'px'; m.style.top = (r.bottom - rr.top + 6) + 'px'; root.append(m); return m; }
function rowOf(m, label) { if (label) m.append(h('div', 'mh', label)); const r = h('div', 'row'); m.append(r); return r; }
function swatches(row, cur, onPick, withDefault) {
  if (withDefault) { const d = h('span', 'sw' + (!cur ? ' on' : '')); d.title = 'Як було'; d.style.background = 'linear-gradient(135deg,#fff 45%,#e5484d 45% 55%,#fff 55%)'; d.onclick = () => onPick(''); row.append(d); }
  PAL.forEach((c) => { const s2 = h('span', 'sw' + (cur === c ? ' on' : '')); s2.style.background = c; s2.onclick = () => onPick(c); row.append(s2); });
}
function opts(row, list, cur, onPick) { list.forEach(([v, lbl]) => { const b = h('button', cur === v ? 'on' : '', lbl); b.onclick = () => onPick(v); row.append(b); }); }
function lineMenu(btn, L) {
  const m = menuAt(btn), redo = () => { drawWires(); save(); lineMenu(btn, L); };
  swatches(rowOf(m, 'Колір лінії'), L.color || '', (c) => { snap(); if (c) L.color = c; else delete L.color; redo(); }, true);
  opts(rowOf(m, 'Товщина'), [[1, 'Тонка'], [2, 'Звичайна'], [3, 'Товста'], [5, 'Дуже товста']], L.lw || 2, (v) => { snap(); L.lw = v; redo(); });
  const st = L.st || (L.dash ? 'dash' : 'solid');
  opts(rowOf(m, 'Стиль'), [['solid', 'Суцільна'], ['dash', 'Пунктир'], ['dot', 'Крапки']], st, (v) => { snap(); L.st = v; L.dash = v === 'dash'; redo(); });
  const hd = L.head === false ? 'none' : L.head2 ? 'both' : 'end';
  opts(rowOf(m, 'Стрілки'), [['none', 'Без'], ['end', 'На кінці'], ['both', 'З двох боків']], hd, (v) => { snap(); L.head = v !== 'none'; L.head2 = v === 'both'; redo(); });
  opts(rowOf(m, 'Форма'), [[false, 'Пряма'], [true, 'Вигнута']], !!L.curve, (v) => { snap(); L.curve = v; redo(); });
}
function textMenu(btn, items) {
  const m = menuAt(btn), f = items[0], redo = () => { render(); save(); textMenu(q('.cv-selbar [data-tm]') || btn, items); };
  const set = (k, v) => { snap(); items.forEach((i) => { if (v === '' || v == null) delete i[k]; else i[k] = v; }); redo(); };
  opts(rowOf(m, 'Розмір тексту'), [[12, 'S'], [14, 'M'], [18, 'L'], [24, 'XL'], [32, 'XXL']], f.fs || (f.type === 'heading' ? 32 : 14), (v) => set('fs', v));
  swatches(rowOf(m, 'Колір тексту'), f.tc || '', (c) => set('tc', c), true);
  opts(rowOf(m, 'Накреслення'), [['', 'Звичайний'], ['700', 'Жирний']], f.fw || '', (v) => set('fw', v));
  opts(rowOf(m, 'Вирівнювання'), [['', 'Зліва'], ['center', 'По центру'], ['right', 'Справа']], f.ta || '', (v) => set('ta', v));
}
function groupMenu(btn, g) {
  const m = menuAt(btn);
  swatches(rowOf(m, 'Колір групи'), g.gc || '', (c) => { snap(); if (c) g.gc = c; else delete g.gc; render(); save(); groupMenu(q('.cv-selbar [data-gm]') || btn, g); }, true);
}
/* ---------- перемикач полотен ---------- */
const topOf = (b) => { const seen = new Set(); while (b && b.parent && C().boards[b.parent] && !seen.has(b.id)) { seen.add(b.id); b = C().boards[b.parent]; } return b; };
const isTop = (b) => b.id === 'root' || (!b.parent && (b.top || sphereOf(b.id)));
const placeOf = (b) => (b.id === 'root' ? null : b.place !== undefined ? b.place : (sphereOf(b.id) ? sphereOf(b.id).id : null));
function setPlace(b, sid) {
  snap();
  spheres().forEach((s) => { if (s.board === b.id && s.id !== sid) { const alt = Object.values(C().boards).find((x) => x !== b && isTop(x) && x.place === s.id); s.board = alt ? alt.id : null; } });
  b.top = true; b.parent = null; b.place = sid || null;
  if (sid) { const s = spheres().find((x) => x.id === sid); if (s && !s.board) s.board = b.id; }
  render(); save(); H.changed && H.changed();
}
function canvasMenu(btn) {
  const m = menuAt(btn); m.style.maxHeight = '70vh'; m.style.overflow = 'auto';
  const tops = Object.values(C().boards).filter(isTop), curTop = topOf(B());
  const item = (b) => { const x = h('button', b === curTop ? 'on' : '', (b.name || 'Без назви') + (b.id === 'root' ? '' : '')); x.onclick = () => { closeMenu(); openBoard(b.id); }; m.append(x); };
  m.append(h('div', 'mh', 'Загальне')); tops.filter((b) => !placeOf(b)).forEach(item);
  spheres().forEach((s) => { const list = tops.filter((b) => placeOf(b) === s.id); if (!list.length) return; const hh = h('div', 'mh'); hh.textContent = s.name; m.append(hh); list.forEach(item); });
  m.append(h('hr'));
  const nw = h('button', '', '+ Нове полотно'); nw.onclick = () => {
    closeMenu(); snap(); const b = newBoard('', null); b.top = true; b.place = placeOf(curTop) || null; C().boards[b.id] = b;
    if (b.place) { const s = spheres().find((x) => x.id === b.place); if (s && !s.board) s.board = b.id; }
    openBoard(b.id); save(); const c = q('.cv-crumbs .cur'); if (c) focusEnd(c); toast('Назви полотно прямо в рядку вгорі');
  }; m.append(nw);
  if (curTop.id !== 'root') {
    m.append(h('div', 'mh', 'Місце цього полотна'));
    const r = h('div', 'row'); m.append(r);
    opts(r, [[null, 'Загальне'], ...spheres().map((s) => [s.id, s.name])], placeOf(curTop), (v) => { setPlace(curTop, v); closeMenu(); toast(v ? 'Полотно тепер у сфері «' + spheres().find((s) => s.id === v).name + '»' : 'Полотно тепер у загальних'); });
    const del = h('button', '', 'Видалити це полотно'); del.style.color = '#c43d2b';
    del.onclick = () => { if (!confirm('Видалити полотно «' + (curTop.name || 'Без назви') + '» разом з усім вмістом?')) return; closeMenu(); snap(); delBoardDeep(curTop.id); curId = 'root'; sel.clear(); render(); save(); H.changed && H.changed(); };
    m.append(del);
  }
}
function renderCrumbs() {
  const c = q('.cv-crumbs'); if (c.contains(document.activeElement)) return; c.innerHTML = ''; const path = []; let b = B(); const seen = new Set();
  while (b && !seen.has(b.id)) { seen.add(b.id); path.unshift(b); b = b.parent ? C().boards[b.parent] : null; }
  path.forEach((b, i) => {
    if (i) c.append(h('span', '', '›'));
    if (i === path.length - 1) { c.append(ed('cur', b, 'name', 'Без назви', false)); return; }
    const a = h('a', '', b.name || 'Без назви'); a.onclick = () => openBoard(b.id);
    c.append(a);
  });
  const chip = q('.cv-sphchip'), sp = path.map((b) => sphereOf(b.id)).filter(Boolean).pop();
  chip.hidden = !sp; if (sp) { chip.innerHTML = ''; const i = h('i'); i.style.background = sp.color; chip.append(i, document.createTextNode('Сфера: ' + sp.name)); }
}
function openBoard(id) { if (!C().boards[id]) return; curId = id; sel.clear(); selLink = null; closeMenu(); render(); }

/* ---------- wires ---------- */
function edgePt(r, tx, ty) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const t = Math.min(dx ? Math.abs(r.w / 2 / dx) : 1e9, dy ? Math.abs(r.h / 2 / dy) : 1e9);
  return { x: cx + dx * t, y: cy + dy * t };
}
function wirePath(a, b) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const p = edgePt(a, bc.x, bc.y), e = edgePt(b, ac.x, ac.y), L = Math.max(1, Math.hypot(p.x - e.x, p.y - e.y));
  return `M${p.x},${p.y} L${e.x + (p.x - e.x) * 6 / L},${e.y + (p.y - e.y) * 6 / L}`;
}
// кінці лінії: край картки (якщо прив'язана) або вільна точка
function lineEnds(l) {
  const ea = l.from && cardEl(l.from), eb = l.to && cardEl(l.to);
  const mk = ea && l.mark ? ea.querySelector(`[data-m="${l.mark}"]`) : null;
  const ra = mk ? elRect(mk) : ea ? elRect(ea) : null, rb = eb ? elRect(eb) : null;
  const ca = ra ? { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 } : l.a, cb = rb ? { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 } : l.b;
  if (!ca || !cb) return null;
  const p = ra ? edgePt(ra, cb.x, cb.y) : ca; let q = rb ? edgePt(rb, ca.x, ca.y) : cb;
  if (rb) { const L = Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)); q = { x: q.x + (p.x - q.x) * 6 / L, y: q.y + (p.y - q.y) * 6 / L }; }
  return { p, q };
}
function drawWires() {
  if (!isOpen) return;
  wg.innerHTML = '';
  const ns = 'http://www.w3.org/2000/svg';
  B().links = B().links.filter((l) => (l.from ? find(l.from) : l.a) && (l.to ? find(l.to) : l.b));
  B().links.forEach((l) => {
    const e = lineEnds(l); if (!e) return;
    let d = `M${e.p.x},${e.p.y} L${e.q.x},${e.q.y}`; const on = selLink === l.id;
    if (l.curve) { const mx = (e.p.x + e.q.x) / 2, my = (e.p.y + e.q.y) / 2, nx = -(e.q.y - e.p.y) * 0.25, ny = (e.q.x - e.p.x) * 0.25; d = `M${e.p.x},${e.p.y} Q${mx + nx},${my + ny} ${e.q.x},${e.q.y}`; }
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('class', 'w' + (on ? ' on' : ''));
    const col = on ? '#e2683c' : (l.color || '#8d929b'), lw = l.lw || 2;
    p.style.stroke = col; p.style.strokeWidth = on ? lw + 0.5 : lw;
    const st = l.st || (l.dash ? 'dash' : 'solid');
    if (st === 'dash') p.setAttribute('stroke-dasharray', `${4 + lw * 2} ${3 + lw * 2}`); if (st === 'dot') { p.setAttribute('stroke-dasharray', `0.1 ${lw * 3 + 2}`); p.style.strokeLinecap = 'round'; }
    if (l.head !== false) p.setAttribute('marker-end', markerFor(col)); if (l.head2) p.setAttribute('marker-start', markerFor(col));
    const hp = document.createElementNS(ns, 'path'); hp.setAttribute('d', d); hp.setAttribute('class', 'hit'); hp.dataset.link = l.id;
    wg.append(p, hp);
    if (on) ['a', 'b'].forEach((end) => { const pt = end === 'a' ? e.p : e.q; const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); c.setAttribute('r', 6 / V().z); c.setAttribute('class', 'hnd'); c.dataset.link = l.id; c.dataset.end = end; wg.append(c); });
  });
  if (tempWire) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', tempWire); p.setAttribute('class', 'w on'); p.setAttribute('marker-end', 'url(#cvAhOn)'); p.setAttribute('stroke-dasharray', '6 5'); wg.append(p); }
}

/* ---------- selection bar & sphere menu ---------- */
function closeMenu() { root && root.querySelectorAll('.cv-menu').forEach((m) => m.remove()); }
function sphereMenu(btn, bid) {
  closeMenu();
  const m = h('div', 'cv-menu'); m.append(h('div', 'mh', 'Прив\'язати до сфери'));
  const linked = sphereOf(bid);
  spheres().forEach((s) => {
    const b = h('button', s.board === bid ? 'on' : ''); const i = h('i'); i.style.background = s.color;
    b.append(i, document.createTextNode(s.name + (s.board && s.board !== bid ? ' (замінить її полотно)' : '')));
    b.onclick = () => { linkSphere(s, bid); closeMenu(); };
    m.append(b);
  });
  if (linked) { const u = h('button', '', 'Відв\'язати від «' + linked.name + '»'); u.onclick = () => { snap(); linked.board = null; heal(); render(); save(); closeMenu(); toast('Відв\'язано'); }; m.append(u); }
  const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
  m.style.left = (r.left - rr.left) + 'px'; m.style.top = (r.bottom - rr.top + 6) + 'px';
  root.append(m);
}
const HUBW = { hstk: 230, hcol: 270, hwx: 300, hcal: 280 };
function addHub(spec, boardId, pos) {
  if (!isOpen) open(boardId || 'root'); else if (boardId && boardId !== curId && C().boards[boardId]) openBoard(boardId);
  const p = pos || centerWorld(); snap();
  if (!pos) { const w = HUBW[spec.type] || 260, hit = () => B().items.some((o) => { if (o.col) return false; const el = cardEl(o.id), ow = o.w || (el ? el.offsetWidth : 200), oh = el ? el.offsetHeight : 160; return p.x < o.x + ow + 20 && p.x + w + 20 > o.x && p.y < o.y + oh + 20 && p.y + 180 > o.y; });
    for (let n = 0; n < 30 && hit(); n++) p.x += 60; }
  const it = Object.assign(makeItem(spec.type, p.x, p.y), spec, { w: HUBW[spec.type] || 260 }); B().items.push(it);
  sel = new Set([it.id]); selLink = null; render(); save();
  toast('Це живе посилання: що змінюєш тут, змінюється і в хабі');
  return it;
}
function hubMenu(btn) {
  closeMenu();
  const m = h('div', 'cv-menu cv-hubmenu'), add = (lbl, spec, dot) => { const b = h('button'); if (dot) { const i = h('i'); i.style.background = dot; b.append(i); } b.append(document.createTextNode(lbl)); b.onclick = () => { closeMenu(); addHub(spec); }; m.append(b); };
  add('☀  Погода', { type: 'hwx' }); add('📅  Календар на сьогодні', { type: 'hcal' });
  const st = H.hub.stickers(); if (st.length) { m.append(h('div', 'mh', 'Стікери')); st.forEach((k) => add(k.label, { type: 'hstk', ref: k.id }, k.color)); }
  spheres().forEach((sp) => { m.append(h('div', 'mh', 'Етапи · ' + sp.name)); H.hub.cols(sp).forEach((c) => add(c.name, { type: 'hcol', sid: sp.id, cid: c.id }, c.color)); });
  const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
  m.style.left = (r.right - rr.left + 6) + 'px'; root.append(m);
  m.style.top = Math.max(60, Math.min(r.top - rr.top - 40, rr.height - m.offsetHeight - 12)) + 'px';
}
function linkSphere(s, bid) {
  snap();
  const old = s.board;
  spheres().forEach((x) => { if (x.board === bid) x.board = null; });
  s.board = bid;
  if (old && old !== bid) heal(); // попереднє полотно сфери не губиться: воно з'явиться на загальному полотні
  render(); save(); H.changed && H.changed();
  toast(`Дошка прив'язана до сфери «${s.name}»`);
}
function updateSelbar() {
  layer.querySelectorAll('.card').forEach((e) => e.classList.toggle('sel', sel.has(e.dataset.id)));
  selbar.innerHTML = '';
  const btn = (t, fn, cls) => { const b = h('button', 'cv-b' + (cls ? ' ' + cls : ''), t); b.onclick = fn; selbar.append(b); return b; };
  if (selLink) {
    const L = B().links.find((l) => l.id === selLink);
    const vb = btn('Вигляд ▾', () => lineMenu(vb, L));
    btn('Розвернути', () => { snap(); [L.from, L.to] = [L.to, L.from]; [L.a, L.b] = [L.b, L.a]; drawWires(); save(); });
    btn('Видалити лінію', () => { snap(); B().links = B().links.filter((l) => l.id !== selLink); selLink = null; drawWires(); updateSelbar(); save(); }, 'del');
    selbar.style.display = 'flex'; return;
  }
  if (!sel.size) { selbar.style.display = 'none'; return; }
  const items = [...sel].map(find).filter(Boolean);
  if (items.length === 1 && items[0].type === 'group') {
    const g = items[0];
    const gm = btn('Колір ▾', () => groupMenu(gm, g)); gm.dataset.gm = '1';
    btn('Розгрупувати', () => ungroup(g));
    btn('Видалити рамку', delSel, 'del');
    selbar.style.display = 'flex'; return;
  }
  if (items.every((i) => i.type === 'board')) {
    BOARDC.forEach((c) => { const s = h('span', 'sw'); s.style.background = c; s.onclick = () => { snap(); items.forEach((i) => { i.color = c; }); render(); save(); }; selbar.append(s); });
  } else {
    COLORS.forEach(([k, c]) => { const s = h('span', 'sw'); s.style.background = c; s.onclick = () => { snap(); items.forEach((i) => { if (i.type !== 'board') i.color = k; }); render(); save(); }; selbar.append(s); });
  }
  selbar.append(h('span', 'dv'));
  if (items.length === 1 && items[0].type === 'board') {
    const it = items[0];
    btn('Відкрити', () => openBoard(it.board));
    const sb = btn(sphereOf(it.board) ? 'Сфера: ' + sphereOf(it.board).name + ' ▾' : 'Прив\'язати до сфери ▾', () => sphereMenu(sb, it.board));
  }
  if (items.length === 1 && items[0].type === 'link' && items[0].url) btn('Змінити адресу', () => { snap(); items[0].url = ''; render(); save(); const i = cardEl(items[0].id).querySelector('input'); if (i) i.focus(); });
  if (items.length === 1 && items[0].type === 'table') { const t = items[0]; btn('− рядок', () => { if (t.rows.length > 1) { snap(); t.rows.pop(); render(); save(); } }); btn('− стовпчик', () => { if (t.rows[0].length > 1) { snap(); t.rows.forEach((r) => r.pop()); t.w = Math.max(200, (t.w || 460) - 120); render(); save(); } }); }
  if (items.every((i) => ['note', 'snip', 'heading'].includes(i.type))) { const tm = btn('Текст ▾', () => textMenu(tm, items)); tm.dataset.tm = '1'; }
  if (items.filter((i) => !i.col).length > 1) btn('Згрупувати', groupSel);
  btn('Дублювати', duplicate);
  btn('Видалити', delSel, 'del');
  selbar.style.display = 'flex';
}

/* ---------- create / delete ---------- */
function makeItem(type, x, y) {
  const it = { id: uid(), type, x: Math.round(x), y: Math.round(y) };
  if (type === 'note') { it.w = 230; it.text = ''; }
  if (type === 'heading') { it.w = 360; it.text = ''; }
  if (type === 'todo') { it.w = 250; it.title = ''; it.todos = [{ t: '', d: false }]; }
  if (type === 'link') { it.w = 270; it.url = ''; it.title = ''; }
  if (type === 'column') { it.w = 280; it.title = ''; it.kids = []; }
  if (type === 'table') { it.w = 460; it.rows = [['', '', ''], ['', '', ''], ['', '', '']]; }
  if (type === 'board') { const b = newBoard('', curId); C().boards[b.id] = b; it.board = b.id; it.w = 130; it.color = BOARDC[Object.keys(C().boards).length % BOARDC.length]; }
  return it;
}
function addItem(type, x, y, drop) {
  if (type === 'line') { snap(); const l = { id: uid(), from: null, to: null, a: { x: Math.round(x), y: Math.round(y + 40) }, b: { x: Math.round(x + 180), y: Math.round(y + 40) }, dash: true }; B().links.push(l); sel.clear(); selLink = l.id; render(); save(); return; }
  if (type === 'image') { pendingImgPos = { x, y, drop }; q('.cv-imgin').click(); return; }
  snap();
  const it = makeItem(type, x, y); B().items.push(it);
  if (drop && drop.col && type !== 'column') insertIntoCol(it, drop.col, drop.index);
  sel = new Set([it.id]); selLink = null; render(); save();
  const e = cardEl(it.id); const f = e && e.querySelector('input,[contenteditable]'); if (f) focusEnd(f);
  return it;
}
function insertIntoCol(it, colId, index) {
  const col = find(colId); if (!col) return;
  if (it.col) { const old = find(it.col); if (old) old.kids = old.kids.filter((k) => k !== it.id); }
  it.col = colId; col.kids.splice(index == null || index < 0 ? col.kids.length : index, 0, it.id);
}
function detach(it) { const col = find(it.col); if (col) col.kids = col.kids.filter((k) => k !== it.id); it.col = null; }
function delBoardDeep(bid) {
  const b = C().boards[bid]; if (!b) return;
  b.items.forEach((i) => { if (i.type === 'board') delBoardDeep(i.board); });
  spheres().forEach((s) => { if (s.board === bid) s.board = null; });
  delete C().boards[bid];
}
function expandIds(ids) {
  const all = new Set();
  ids.forEach((id) => { const it = find(id); if (!it) return; all.add(id); if (it.type === 'column') (it.kids || []).forEach((k) => all.add(k)); });
  all.forEach((id) => { const it = find(id); if (it && it.col && !all.has(it.col)) detach(it); });
  return all;
}
function delSel() {
  if (!sel.size) return;
  const items = [...sel].map(find).filter(Boolean);
  const linked = items.filter((i) => i.type === 'board' && sphereOf(i.board));
  if (linked.length && !confirm('Ця дошка прив\'язана до сфери «' + sphereOf(linked[0].board).name + '». Видалити разом з усім вмістом?')) return;
  snap();
  items.filter((i) => i.type === 'group').forEach((g) => B().items.forEach((i) => { if (i.grp === g.id) { if (g.grp) i.grp = g.grp; else delete i.grp; } }));
  const all = expandIds([...sel]);
  B().links.filter((l) => l.mark && (all.has(l.to) || all.has(l.from))).forEach((l) => unmark(l.from, l.mark));
  B().items.filter((i) => all.has(i.id) && i.type === 'board').forEach((i) => delBoardDeep(i.board));
  B().items = B().items.filter((i) => !all.has(i.id));
  B().links = B().links.filter((l) => !all.has(l.from) && !all.has(l.to));
  sel.clear(); render(); save(); H.changed && H.changed();
}
// прибрати підсвітку фрагмента, з якого витягли текст
function unmark(itemId, mid) {
  const it = find(itemId); if (!it || typeof it.text !== 'string' || !it.text.includes(mid)) return;
  const t = document.createElement('template'); t.innerHTML = it.text;
  t.content.querySelectorAll(`[data-m="${mid}"]`).forEach((s2) => s2.replaceWith(...s2.childNodes));
  it.text = t.innerHTML;
}
function remapBoard(b) {
  const m = {}; b.items.forEach((i) => { m[i.id] = uid(); });
  b.items.forEach((i) => { i.id = m[i.id]; if (i.col) i.col = m[i.col]; if (i.kids) i.kids = i.kids.map((k) => m[k]); });
  b.links.forEach((l) => { l.id = uid(); l.from = m[l.from]; l.to = m[l.to]; });
}
function cloneBoardDeep(bid, parent) {
  const b = JSON.parse(JSON.stringify(C().boards[bid])); b.id = uid(); b.parent = parent; C().boards[b.id] = b;
  remapBoard(b); b.items.forEach((i) => { if (i.type === 'board') i.board = cloneBoardDeep(i.board, b.id); }); return b.id;
}
function duplicate() {
  if (!sel.size) return; snap(); const ns = new Set();
  const base = [...sel].map(find).filter(Boolean), ids = new Set(base.map((i) => i.id));
  base.filter((i) => i.type === 'group').forEach((g) => descendants(g.id).forEach((d) => ids.add(d)));
  const idMap = {}; ids.forEach((id) => { idMap[id] = uid(); });
  [...ids].map(find).filter((i) => i && !base.includes(i) && !i.col).forEach((it) => { const c = JSON.parse(JSON.stringify(it)); c.id = idMap[it.id]; c.x += 24; c.y += 24; if (c.grp && idMap[c.grp]) c.grp = idMap[c.grp]; if (c.type === 'board') c.board = cloneBoardDeep(it.board, curId); B().items.push(c); });
  base.forEach((it) => {
    const c = JSON.parse(JSON.stringify(it)); c.id = idMap[it.id] || uid(); if (c.grp && idMap[c.grp]) c.grp = idMap[c.grp];
    if (it.col) { c.col = null; const r = elRect(cardEl(it.id)); c.x = r.x + 24; c.y = r.y + 24; } else { c.x += 24; c.y += 24; }
    if (c.type === 'board') c.board = cloneBoardDeep(it.board, curId);
    if (c.type === 'column') c.kids = (it.kids || []).map((k) => { const o = find(k); if (!o) return null; const kc = JSON.parse(JSON.stringify(o)); kc.id = uid(); kc.col = c.id; if (kc.type === 'board') kc.board = cloneBoardDeep(o.board, curId); B().items.push(kc); return kc.id; }).filter(Boolean);
    B().items.push(c); ns.add(c.id);
  });
  sel = ns; render(); save();
}
function moveToBoard(ids, bid) {
  const target = C().boards[bid]; if (!target) return;
  const ids2 = new Set(ids); ids.forEach((id) => { const g = find(id); if (g && g.type === 'group') descendants(id).forEach((d) => ids2.add(d)); });
  const all = expandIds([...ids2]);
  const moving = B().items.filter((i) => all.has(i.id));
  const tops = moving.filter((i) => !i.col); const mx = Math.min(...tops.map((i) => i.x)), my = Math.min(...tops.map((i) => i.y));
  const n = target.items.filter((i) => !i.col).length, ox = 40 + (n % 5) * 30 - mx, oy = 40 + (n % 5) * 30 - my;
  moving.forEach((i) => { if (!i.col) { i.x += ox; i.y += oy; } if (i.grp && !all.has(i.grp)) delete i.grp; if (i.type === 'board' && C().boards[i.board]) C().boards[i.board].parent = bid; });
  target.links.push(...B().links.filter((l) => all.has(l.from) && all.has(l.to)));
  B().links = B().links.filter((l) => !all.has(l.from) && !all.has(l.to));
  B().items = B().items.filter((i) => !all.has(i.id));
  target.items.push(...moving);
  sel.clear(); render(); save();
  toast(`Перенесено в «${target.name}»`);
}

/* ---------- images ---------- */
function shrink(dataUrl, type) {
  return new Promise((res, rej) => {
    const img = new Image(); img.onerror = rej;
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let out = /png|gif|webp/.test(type) ? c.toDataURL('image/png') : '';
      if (!out || out.length > 900000) out = c.toDataURL('image/jpeg', 0.85);
      res(out);
    };
    img.src = dataUrl;
  });
}
const fileToUrl = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(fr.result); fr.readAsDataURL(f); });
async function addImageSrcs(srcs, x, y, drop) {
  if (!srcs.length) return;
  snap(); const ns = new Set();
  srcs.forEach((src, i) => {
    const it = { id: uid(), type: 'image', x: x + i * 30, y: y + i * 30, w: 260, src, caption: '' }; B().items.push(it); ns.add(it.id);
    if (drop && drop.col) insertIntoCol(it, drop.col, (drop.index ?? 1e9) + i);
  });
  sel = ns; render(); save();
}
async function addImages(files, x, y, drop) {
  const out = [];
  for (const f of [...files].filter((f) => f.type.startsWith('image/'))) { try { out.push(await shrink(await fileToUrl(f), f.type)); } catch (e) { toast('Не вдалося відкрити зображення'); } }
  addImageSrcs(out, x, y, drop);
}
function centerWorld() { const r = vp.getBoundingClientRect(); const p = toWorld(r.left + r.width / 2 - 120, r.top + r.height / 2 - 80); const n = B().items.length % 6; return { x: p.x + n * 18, y: p.y + n * 18 }; }
// файли з Провідника (у програмі Tauri перехоплює перетягування і віддає шляхи)
async function dropPaths(paths, cx, cy) {
  if (!isOpen) return false;
  const p = cx != null ? toWorld(cx, cy) : centerWorld();
  const info = cx != null ? dropInfo(cx, cy, new Set(), 'image') : null;
  const drop = info && info.col ? { col: info.col, index: find(info.col).kids.length } : null;
  const imgs = [], other = [];
  for (const path of paths) { if (/\.(png|jpe?g|gif|webp|bmp)$/i.test(path)) imgs.push(path); else other.push(path); }
  const srcs = [];
  for (const path of imgs) { try { const d = await H.readImage(path); srcs.push(await shrink(d, /\.png$/i.test(path) ? 'image/png' : 'image/jpeg')); } catch (e) { toast('Не вдалося прочитати ' + path.split(/[\\/]/).pop()); } }
  if (srcs.length) await addImageSrcs(srcs, p.x, p.y, drop);
  if (other.length) {
    snap();
    other.forEach((path, i) => { const it = makeItem('link', p.x + (srcs.length + i) * 30, p.y + (srcs.length + i) * 30); it.url = path; it.title = path.replace(/[\\/]+$/, '').split(/[\\/]/).pop().replace(/\.(lnk|url)$/i, ''); B().items.push(it); if (drop) insertIntoCol(it, drop.col); });
    render(); save();
  }
  return true;
}

/* ---------- drop target detection ---------- */
function dropInfo(cx, cy, ex, type) {
  const el = document.elementFromPoint(cx, cy); if (!el || !root.contains(el)) return null;
  const colEl = el.closest('.t-column');
  if (colEl && !ex.has(colEl.dataset.id) && type !== 'column') {
    const body = colEl.querySelector('.colbody');
    const kids = [...body.children].filter((c) => c.classList.contains('card') && !ex.has(c.dataset.id));
    let index = kids.length;
    for (let i = 0; i < kids.length; i++) { const r = kids[i].getBoundingClientRect(); if (cy < r.top + r.height / 2) { index = i; break; } }
    return { col: colEl.dataset.id, el: colEl, before: kids[index] || null, body };
  }
  const bEl = el.closest('.t-board');
  if (bEl && !ex.has(bEl.dataset.id)) { const it = find(bEl.dataset.id); if (it) return { board: it.board, el: bEl }; }
  return null;
}
let phEl = null, dropHL = null;
function showDrop(info) {
  if (dropHL && (!info || dropHL !== info.el)) { dropHL.classList.remove('droptarget'); dropHL = null; }
  if (phEl) { phEl.remove(); phEl = null; }
  if (!info) return;
  dropHL = info.el; dropHL.classList.add('droptarget');
  if (info.col) { phEl = h('div', 'ph'); if (info.before) info.body.insertBefore(phEl, info.before); else info.body.insertBefore(phEl, info.body.querySelector('.empty')); }
}
const colIndex = (info) => { const col = find(info.col); const before = info.before ? info.before.dataset.id : null; const i = before ? col.kids.indexOf(before) : col.kids.length; return i < 0 ? col.kids.length : i; };

/* ---------- pointer ---------- */
function onDown(e) {
  if (e.button === 2) return;
  const t = e.target;
  if (e.button === 1 || spaceDown) { e.preventDefault(); act = { k: 'pan', sx: e.clientX, sy: e.clientY, ox: V().x, oy: V().y, moved: false }; vp.classList.add('panning'); return; }
  q('.cv-help').style.display = 'none'; if (!t.closest('.cv-menu')) closeMenu();
  if (t.dataset && t.dataset.link) {
    const l = B().links.find((x) => x.id === t.dataset.link); e.preventDefault();
    if (t.dataset.end) { snap(); act = { k: 'end', l, end: t.dataset.end }; return; }
    selLink = l.id; sel.clear(); updateSelbar(); drawWires();
    const en = lineEnds(l); if (en && (!l.from || !l.to)) act = { k: 'line', l, sx: e.clientX, sy: e.clientY, oa: en.p, ob: en.q, moved: false };
    return;
  }
  if (t.classList.contains('cn')) { e.preventDefault(); act = { k: 'wire', from: t.closest('.card').dataset.id }; return; }
  if (t.classList.contains('rs')) { const it = find(t.closest('.card').dataset.id); snap(); e.preventDefault(); act = { k: 'resize', it, sx: e.clientX, sy: e.clientY, ow: it.w || cardEl(it.id).offsetWidth, oh: it.h || 200 }; return; }
  const card = t.closest('.card');
  if (card) {
    if (t.closest('.box,button,input,a')) return;
    // перетягування виділеного тексту
    const sl = getSelection();
    if (sl && sl.rangeCount && !sl.isCollapsed && sl.toString().trim()) {
      const rg = sl.getRangeAt(0), anc = rg.commonAncestorContainer, hostEl = (anc.nodeType === 1 ? anc : anc.parentElement), ce = hostEl && hostEl.closest('[contenteditable]');
      if (ce && card.contains(ce) && [...rg.getClientRects()].some((r) => e.clientX >= r.left - 2 && e.clientX <= r.right + 2 && e.clientY >= r.top - 3 && e.clientY <= r.bottom + 3)) {
        e.preventDefault(); act = { k: 'text', sx: e.clientX, sy: e.clientY, range: rg.cloneRange(), ce, ceIdx: [...card.querySelectorAll('[contenteditable]')].indexOf(ce), card: card.dataset.id, text: sl.toString().trim(), moved: false }; return;
      }
    }
    { const ce0 = t.closest('[contenteditable]'); if (ce0 && document.activeElement === ce0) return; } // уже редагуємо: звичайне виділення тексту мишею
    const id = card.dataset.id;
    if (selLink) { selLink = null; drawWires(); }
    if (e.shiftKey) { sel.has(id) ? sel.delete(id) : sel.add(id); updateSelbar(); e.preventDefault(); return; }
    if (!sel.has(id)) { sel = new Set([id]); updateSelbar(); }
    e.preventDefault(); { const gs = getSelection(); if (gs && !t.isContentEditable) gs.removeAllRanges(); }
    const ae = document.activeElement; if (ae && ae.isContentEditable && !card.contains(ae)) ae.blur();
    act = { k: 'drag', sx: e.clientX, sy: e.clientY, moved: false, target: t };
    return;
  }
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (e.button === 1 || spaceDown) { e.preventDefault(); act = { k: 'pan', sx: e.clientX, sy: e.clientY, ox: V().x, oy: V().y, moved: false }; return; }
  if (!e.shiftKey && (sel.size || selLink)) { sel.clear(); selLink = null; updateSelbar(); drawWires(); }
  e.preventDefault(); const gs = getSelection(); if (gs) gs.removeAllRanges();
  act = { k: 'band', sx: e.clientX, sy: e.clientY, base: new Set(sel), moved: false };
}
function onMove(e) {
  if (!act || !isOpen) return;
  const z = V().z;
  if (act.k === 'pan') {
    const dx = e.clientX - act.sx, dy = e.clientY - act.sy; if (Math.abs(dx) + Math.abs(dy) > 3) { act.moved = true; vp.classList.add('panning'); }
    V().x = act.ox + dx; V().y = act.oy + dy; applyView(); return;
  }
  if (act.k === 'drag') {
    const dx = (e.clientX - act.sx) / z, dy = (e.clientY - act.sy) / z;
    if (!act.moved) {
      if (Math.hypot(e.clientX - act.sx, e.clientY - act.sy) < 4) return;
      act.moved = true; snap();
      let changed = false;
      [...sel].forEach((id) => { const it = find(id); if (it && it.col) { if (sel.has(it.col)) { sel.delete(id); return; } const r = elRect(cardEl(id)); it.w = Math.round(r.w); detach(it); it.x = r.x; it.y = r.y; changed = true; } });
      if (changed) render();
      { const ids = new Set(sel); [...sel].forEach((id) => { const g = find(id); if (g && g.type === 'group') descendants(id).forEach((d) => { const x = find(d); if (x && !x.col) ids.add(d); }); }); act.items = [...ids].map(find).filter(Boolean); }
      act.orig = act.items.map((i) => ({ x: i.x, y: i.y }));
      act.items.forEach((i) => { const el = cardEl(i.id); if (el) el.classList.add('dragging'); });
      act.ex = new Set(act.items.map((i) => i.id));
    }
    act.items.forEach((it, k) => { it.x = Math.round(act.orig[k].x + dx); it.y = Math.round(act.orig[k].y + dy); const el = cardEl(it.id); if (el) { el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; } });
    const type = act.items.length === 1 ? act.items[0].type : 'multi';
    act.drop = act.items.some((i) => i.type === 'group') ? null : dropInfo(e.clientX, e.clientY, act.ex, type);
    if (act.drop && act.drop.col && type === 'multi') act.drop = null;
    showDrop(act.drop); drawWires(); return;
  }
  if (act.k === 'resize') { const it = act.it; it.w = Math.max(it.type === 'heading' || it.type === 'snip' ? 80 : 160, Math.round(act.ow + (e.clientX - act.sx) / z)); cardEl(it.id).style.width = it.w + 'px'; if (it.type === 'group') { it.h = Math.max(80, Math.round(act.oh + (e.clientY - act.sy) / z)); cardEl(it.id).style.height = it.h + 'px'; } drawWires(); return; }
  if (act.k === 'text') {
    if (!act.moved) { if (Math.hypot(e.clientX - act.sx, e.clientY - act.sy) < 5) return; act.moved = true; const g = q('.cv-ghost'); g.textContent = act.text.length > 60 ? act.text.slice(0, 60) + '…' : act.text; g.style.display = 'block'; }
    const g = q('.cv-ghost'); g.style.left = (e.clientX + 10) + 'px'; g.style.top = (e.clientY + 10) + 'px';
    const rr = act.range.getBoundingClientRect(), a = elRect({ getBoundingClientRect: () => rr }), p = toWorld(e.clientX, e.clientY), s0 = edgePt(a, p.x, p.y);
    tempWire = `M${s0.x},${s0.y} L${p.x},${p.y}`; drawWires(); return;
  }
  if (act.k === 'band') {
    if (!act.moved && Math.hypot(e.clientX - act.sx, e.clientY - act.sy) < 3) return; act.moved = true;
    const x = Math.min(e.clientX, act.sx), y = Math.min(e.clientY, act.sy), w = Math.abs(e.clientX - act.sx), hh = Math.abs(e.clientY - act.sy);
    const r = vp.getBoundingClientRect(); Object.assign(band.style, { display: 'block', left: (x - r.left) + 'px', top: (y - r.top) + 'px', width: w + 'px', height: hh + 'px' });
    sel = new Set(act.base);
    [...layer.children].forEach((c) => { const b = c.getBoundingClientRect(); if (c.classList.contains('t-group') ? (b.left >= x && b.right <= x + w && b.top >= y && b.bottom <= y + hh) : (b.left < x + w && b.right > x && b.top < y + hh && b.bottom > y)) sel.add(c.dataset.id); });
    updateSelbar(); return;
  }
  if (act.k === 'end') {
    const p = toWorld(e.clientX, e.clientY), l = act.l, idk = act.end === 'a' ? 'from' : 'to', ptk = act.end;
    const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest('#cv .card'), other = act.end === 'a' ? l.to : l.from;
    if (dropHL) dropHL.classList.remove('droptarget'); dropHL = null;
    if (c && c.dataset.id !== other) { dropHL = c; c.classList.add('droptarget'); }
    l[idk] = null; l[ptk] = { x: Math.round(p.x), y: Math.round(p.y) }; drawWires(); return;
  }
  if (act.k === 'line') {
    const dx = (e.clientX - act.sx) / z, dy = (e.clientY - act.sy) / z; if (!act.moved) { if (Math.hypot(dx, dy) * z < 4) return; act.moved = true; snap(); }
    const l = act.l; if (!l.from) l.a = { x: Math.round(act.oa.x + dx), y: Math.round(act.oa.y + dy) }; if (!l.to) l.b = { x: Math.round(act.ob.x + dx), y: Math.round(act.ob.y + dy) };
    drawWires(); return;
  }
  if (act.k === 'wire') {
    const a = elRect(cardEl(act.from)), p = toWorld(e.clientX, e.clientY), s = edgePt(a, p.x, p.y);
    tempWire = `M${s.x},${s.y} L${p.x},${p.y}`;
    const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest('#cv .card');
    if (dropHL) dropHL.classList.remove('droptarget'); dropHL = null;
    if (c && c.dataset.id !== act.from) { dropHL = c; c.classList.add('droptarget'); }
    drawWires();
  }
}
function onUp(e) {
  if (!act || !isOpen) { act = null; return; }
  const a = act; act = null;
  if (a.k === 'pan') { vp.classList.remove('panning'); if (a.moved) save(); return; }
  if (a.k === 'drag') {
    if (!a.moved) {
      const ce = a.target.closest('[contenteditable]');
      if (ce) {
        ce.focus();
        let r = null;
        if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(e.clientX, e.clientY);
        if (r && ce.contains(r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); } else focusEnd(ce);
      }
      return;
    }
    const d = a.drop; showDrop(null);
    if (d && d.board) { moveToBoard(a.items.map((i) => i.id), d.board); return; }
    if (d && d.col) { const it = a.items[0]; insertIntoCol(it, d.col, colIndex(d)); delete it.grp; }
    else regroup(a.items);
    const ids = new Set(a.items.map((i) => i.id));
    B().items = B().items.filter((i) => !ids.has(i.id)).concat(a.items);
    render(); save(); return;
  }
  if (a.k === 'resize') { if (a.it.grp) { const p = find(a.it.grp); if (p) growGroup(p, itemRect(a.it)); render(); } save(); drawWires(); return; }
  if (a.k === 'text') {
    q('.cv-ghost').style.display = 'none'; tempWire = null;
    if (!a.moved) { a.ce.focus(); const r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY); if (r && a.ce.contains(r.startContainer)) { const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r); } drawWires(); return; }
    const under = document.elementFromPoint(e.clientX, e.clientY), uc = under && under.closest('#cv .card');
    if ((uc && uc.dataset.id === a.card) || !vp.contains(under)) { drawWires(); return; }
    snap();
    const p = toWorld(e.clientX, e.clientY);
    const it = { id: uid(), type: 'snip', x: Math.round(p.x - 12), y: Math.round(p.y - 14), text: escT(a.text).replace(/\n/g, '<br>') };
    const src = find(a.card); if (src && src.color && src.color !== 'dark') it.color = src.color;
    B().items.push(it);
    let mid = null;
    if (a.ce.dataset.rich === '1' || a.ce.classList.contains('htx')) {
      mid = 'm' + uid();
      try { const mk = document.createElement('span'); mk.className = 'cv-mk'; mk.dataset.m = mid; try { a.range.surroundContents(mk); } catch (_) { mk.append(a.range.extractContents()); a.range.insertNode(mk); } a.ce.dispatchEvent(new Event('input')); a.ce.dispatchEvent(new Event('blur')); } catch (_) { mid = null; }
    }
    B().links.push({ id: uid(), from: a.card, to: it.id, mark: mid || undefined, lw: 1.5, head: true });
    regroup([it]);
    getSelection().removeAllRanges(); a.ce.blur();
    sel = new Set([it.id]); selLink = null; render(); save();
    // джерело лишається в режимі редагування: одразу можна виділяти й тягнути наступну фразу
    const srcEl = cardEl(a.card), ce2 = srcEl && srcEl.querySelectorAll('[contenteditable]')[a.ceIdx];
    if (ce2) { ce2.focus({ preventScroll: true }); const r2 = document.createRange(); r2.selectNodeContents(ce2); r2.collapse(false); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r2); }
    return;
  }
  if (a.k === 'band') { band.style.display = 'none'; return; }
  if (a.k === 'end') {
    const l = a.l, idk = a.end === 'a' ? 'from' : 'to';
    if (dropHL) { l[idk] = dropHL.dataset.id; delete l[a.end]; dropHL.classList.remove('droptarget'); dropHL = null; }
    drawWires(); save(); return;
  }
  if (a.k === 'line') { if (a.moved) save(); return; }
  if (a.k === 'wire') {
    tempWire = null;
    if (dropHL) { dropHL.classList.remove('droptarget'); const to = dropHL.dataset.id; dropHL = null; if (!B().links.some((l) => l.from === a.from && l.to === to)) { snap(); B().links.push({ id: uid(), from: a.from, to, dash: true }); save(); } }
    drawWires();
  }
}

/* ---------- build ---------- */
function build() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  root = document.createElement('div'); root.id = 'cv'; root.hidden = true; root.innerHTML = HTML; document.body.append(root);
  vp = q('.cv-vp'); world = q('.cv-world'); layer = q('.cv-layer'); wg = q('.cv-wg'); band = q('.cv-band'); selbar = q('.cv-selbar');
  vp.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp);
  vp.addEventListener('dblclick', (e) => { if (e.target !== vp && e.target !== world && e.target !== layer) return; const p = toWorld(e.clientX, e.clientY); addItem('note', p.x - 20, p.y - 20); });
  vp.addEventListener('wheel', (e) => {
    e.preventDefault();
    // як у дошках-полотнах: колесо гортає, Shift+колесо — вбік, Ctrl+колесо (або щипок на тачпаді) — масштаб
    if (e.ctrlKey || e.metaKey) { zoomAt(V().z * Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 50 ? 0.01 : 0.0015)), e.clientX, e.clientY); return; }
    const k = e.deltaMode === 1 ? 32 : 1;
    if (e.shiftKey && !e.deltaX) V().x -= e.deltaY * k; else { V().x -= e.deltaX * k; V().y -= e.deltaY * k; }
    applyView(); clearTimeout(wheelT); wheelT = setTimeout(save, 300);
  }, { passive: false });
  q('.cv-top').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    ({ close, switch: () => canvasMenu(a), zin: () => zoomCenter(1.2), zout: () => zoomCenter(1 / 1.2), fit, help: () => { const x = q('.cv-help'); x.style.display = x.style.display === 'block' ? 'none' : 'block'; } })[a.dataset.a]();
  });
  root.querySelectorAll('.cv-tool[data-t]').forEach((tl) => tl.addEventListener('pointerdown', (e) => {
    e.preventDefault(); const type = tl.dataset.t, g = q('.cv-ghost'); let moved = false;
    const mv = (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 5) { moved = true; g.textContent = tl.textContent.trim(); }
      if (moved) { g.style.display = 'none'; showDrop(dropInfo(ev.clientX, ev.clientY, new Set(), type)); g.style.left = (ev.clientX + 8) + 'px'; g.style.top = (ev.clientY + 8) + 'px'; g.style.display = 'block'; }
    };
    const up = (ev) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); g.style.display = 'none';
      if (!moved) { const p = centerWorld(); addItem(type, p.x, p.y); return; }
      const info = dropInfo(ev.clientX, ev.clientY, new Set(), type); showDrop(null);
      const r = vp.getBoundingClientRect(); if (ev.clientX < r.left || ev.clientY < r.top) return;
      const p = toWorld(ev.clientX, ev.clientY);
      addItem(type, p.x - 20, p.y - 20, info && info.col ? { col: info.col, index: colIndex(info) } : null);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }));
  q('.cv-hubtool').addEventListener('click', (e) => hubMenu(e.currentTarget));
  q('.cv-imgin').onchange = (e) => { const p = pendingImgPos || centerWorld(); addImages(e.target.files, p.x, p.y, p.drop); e.target.value = ''; pendingImgPos = null; };
  vp.addEventListener('dragover', (e) => e.preventDefault());
  vp.addEventListener('drop', (e) => {
    e.preventDefault(); const p = toWorld(e.clientX, e.clientY);
    const info = dropInfo(e.clientX, e.clientY, new Set(), 'image'); const drop = info && info.col ? { col: info.col, index: colIndex(info) } : null;
    if (e.dataTransfer.files.length) { addImages(e.dataTransfer.files, p.x, p.y, drop); return; }
    const u = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').trim(); if (!u) return;
    snap(); let it;
    if (/^https?:\/\/\S+$/.test(u)) { it = makeItem('link', p.x, p.y); it.url = u; it.title = host(u); } else { it = makeItem('note', p.x, p.y); it.text = escT(u); }
    B().items.push(it); sel = new Set([it.id]); render(); save();
  });
  document.addEventListener('paste', (e) => {
    if (!isOpen) return;
    const ae = document.activeElement; if (ae && (ae.isContentEditable || ae.tagName === 'INPUT')) return;
    const imgs = [...(e.clipboardData.items || [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile());
    const p = centerWorld();
    if (imgs.length) { e.preventDefault(); addImages(imgs, p.x, p.y); return; }
    const t = e.clipboardData.getData('text/plain').trim(); if (!t) return; e.preventDefault(); snap();
    let it; if (/^https?:\/\/\S+$/.test(t)) { it = makeItem('link', p.x, p.y); it.url = t; it.title = host(t); } else { it = makeItem('note', p.x, p.y); it.text = escT(t); }
    B().items.push(it); sel = new Set([it.id]); render(); save();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (document.querySelector('dialog[open]')) return;
    const ae = document.activeElement, typing = ae && (ae.isContentEditable || ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === 'KeyZ' && !typing) { e.preventDefault(); e.stopPropagation(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.code === 'KeyY' && !typing) { e.preventDefault(); e.stopPropagation(); redo(); return; }
    if (typing) return;
    e.stopPropagation();
    if (e.code === 'Space') { e.preventDefault(); if (!spaceDown) { spaceDown = true; vp.style.cursor = 'grab'; } return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (selLink) { snap(); const L = B().links.find((l) => l.id === selLink); if (L && L.mark) { unmark(L.from, L.mark); render(); } B().links = B().links.filter((l) => l.id !== selLink); selLink = null; drawWires(); updateSelbar(); save(); } else delSel(); }
    if (mod && e.code === 'KeyD') { e.preventDefault(); duplicate(); }
    if (mod && e.code === 'KeyG') { e.preventDefault(); const g = sel.size === 1 && find([...sel][0]); if (e.shiftKey) { if (g && g.type === 'group') ungroup(g); } else if (sel.size) groupSel(); }
    if (mod && e.code === 'KeyA') { e.preventDefault(); sel = new Set(B().items.filter((i) => !i.col).map((i) => i.id)); updateSelbar(); }
    if (e.key === 'Escape') { if (q('.cv-menu')) closeMenu(); else if (sel.size || selLink) { sel.clear(); selLink = null; updateSelbar(); drawWires(); } else close(); }
    if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); zoomCenter(1.2); }
    if (mod && e.key === '-') { e.preventDefault(); zoomCenter(1 / 1.2); }
    if (mod && e.key === '0') { e.preventDefault(); fit(); }
    if (e.key === 'Enter' && sel.size === 1) { const el = cardEl([...sel][0]); const f = el && el.querySelector('[contenteditable],input'); if (f) { e.preventDefault(); focusEnd(f); } }
  }, true);
  addEventListener('resize', () => isOpen && drawWires());
  addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; vp.style.cursor = ''; } });
  addEventListener('blur', () => { spaceDown = false; vp.style.cursor = ''; });
  vp.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
}

/* ---------- public ---------- */
function open(boardId) {
  if (!root) build();
  heal();
  curId = boardId && C().boards[boardId] ? boardId : 'root';
  sel.clear(); selLink = null; undoStack = []; redoStack = [];
  isOpen = true; root.hidden = false; H.onOpen && H.onOpen();
  render();
}
function openSphere(s) {
  if (!s) return open('root');
  if (!s.board || !C().boards[s.board]) { const b = newBoard(s.name, null); C().boards[b.id] = b; s.board = b.id; save(); }
  open(s.board);
}
function close() {
  if (!isOpen) return;
  const ae = document.activeElement; if (ae && root.contains(ae)) ae.blur();
  isOpen = false; root.hidden = true; closeMenu(); save(); H.onClose && H.onClose();
}
window.HubCanvas = { init: (hooks) => { H = hooks; }, open, addHub, refresh: () => isOpen && render(), openSphere, close, isOpen: () => isOpen, dropPaths, sphereOf: (s) => s && s.board && H.getD().canvas && H.getD().canvas.boards[s.board] };
})();
