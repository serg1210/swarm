// One self-contained view for an MCP App and a portable, offline HTML snapshot.
// Only static markup is parsed as HTML. All repository text goes through textContent.
const styles = `
:root{color-scheme:light dark;--paper:#ffFEfa;--ink:#193129;--muted:#54685f;--rule:#dfe6dc;--tint:#f2f6ef;--green:#226843;--done:#499858;--review:#9070c9;--working:#3583cf;--open:#e2e9de;--other:#a5ada9;--sun:#f6bb43;--sky:#e8f4eb;--hill:#c2e0bb}
:root[data-theme=dark]{--paper:#17241f;--ink:#f4f8ef;--muted:#b5c6bd;--rule:#3a4b42;--tint:#22352b;--green:#90e4ac;--done:#57b570;--review:#bc9aed;--working:#65baf1;--open:#354a40;--other:#74877e;--sky:#1e3932;--hill:#365d48}
*{box-sizing:border-box}body{margin:0;background:transparent;color:var(--ink);font:14px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{background:var(--paper);margin:auto;max-width:780px;border:1px solid var(--rule);border-radius:18px;overflow:hidden;overflow-wrap:anywhere}
body.snapshot{padding:clamp(8px,4vw,40px);background:var(--tint)}
header{padding:18px 22px 16px;position:relative;isolation:isolate;background:linear-gradient(104deg,var(--tint),var(--sky));min-height:88px}
header div,header h1,header p{max-width:calc(100% - 150px)}h1,h2,p{margin:0}h1{font-size:24px;letter-spacing:-.85px;line-height:1.18;margin-top:4px}
#art{position:absolute;bottom:0;right:0;width:166px;z-index:-1}
#bee{animation:fly 4s ease-in-out infinite;transform-origin:78px 37px}
@keyframes fly{50%{transform:translate(7px,-6px) rotate(-6deg)}}
@keyframes pulse{50%{opacity:.48}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
button,a{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
button{background:transparent;border:0;padding:0}
button:focus-visible,a:focus-visible{outline:2px solid var(--working);outline-offset:2px}
button:hover,a:hover{color:var(--green);text-decoration:underline}
button:disabled{opacity:.55;cursor:wait}[hidden]{display:none!important}
small,.sub,footer,#repo{color:var(--muted);font-size:12px}
#vision{color:var(--muted);font-size:13px;margin-top:4px}
#repo{font-family:ui-monospace,monospace}
section{margin:0 22px;padding:17px 0;border-bottom:1px solid var(--rule)}
.row,nav,footer,#legend{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.row,footer{justify-content:space-between}
#eyebrow{font-size:11px;letter-spacing:1.3px;color:var(--green);font-weight:750;text-transform:uppercase}
h2{font-size:18px;letter-spacing:-.4px;line-height:1.3;margin:5px 0}
#status{color:var(--muted);font-size:13px}#pr,#refresh,.link{color:var(--green);font-weight:600;text-decoration:none;min-height:24px}
#track{display:flex;gap:5px;margin-top:13px}
#track span{flex:1;border-top:5px solid var(--open);padding-top:5px;font-size:12px;color:var(--muted)}
#track .past{border-color:var(--done)}#track .now{border-color:var(--working);font-weight:650;color:var(--ink);animation:pulse 2s infinite}
#milestone{padding:13px 0}
summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:12px}summary::-webkit-details-marker{display:none}
summary:after{content:'⌄';font-weight:bold;margin-left:auto;color:var(--muted)}details[open] summary:after{transform:rotate(180deg)}
#ring{display:grid;place-items:center;flex:none;border-radius:50%;background:conic-gradient(var(--done) var(--pct),var(--open) 0);height:50px;width:50px}
#ring b{display:grid;place-items:center;background:var(--paper);width:40px;height:40px;border-radius:50%;font-size:13px}
#benefit{font-size:13px;color:var(--muted);margin:10px 0 0}
nav{gap:18px;margin-bottom:13px}nav button{font-weight:550;font-size:13px;color:var(--muted);padding:0 0 6px;border-bottom:2px solid transparent}
nav button[aria-pressed=true]{color:var(--green);border-color:currentColor}
#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(15px,1fr));gap:4px;padding:3px;max-height:148px;overflow:auto}
.tile,.dot{background:var(--other);border-radius:3px}
.tile{aspect-ratio:1;min-width:0;box-shadow:inset 0 0 0 1px #142c2110}
.tile:hover,.tile[aria-pressed=true]{outline:2px solid var(--ink);outline-offset:1px}
.tile.focus{background-image:radial-gradient(var(--ink) 19%,transparent 23%)}
.done{background-color:var(--done)}.review{background-color:var(--review)}.working{background-color:var(--working)}.open{background-color:var(--open)}
#legend{color:var(--muted);font-size:12px;gap:4px 14px;margin:9px 0}
#legend span{display:flex;align-items:center;gap:5px}.dot{width:9px;height:9px}
#detail{font-size:13px;background:var(--tint);padding:11px 13px;border-radius:10px}#detail p{margin-top:3px;color:var(--muted)}
#cycle{display:flex;align-items:center;gap:6px}#cycle button{font-size:18px;line-height:26px;width:28px;border:1px solid var(--rule);border-radius:6px;background:var(--paper)}
#map{padding-bottom:14px;border-bottom:0}footer{padding:0 22px 14px}
@media(max-width:440px){header{padding:16px;min-height:76px}header div,header h1,header p{max-width:calc(100% - 98px)}h1{font-size:21px}#art{width:117px}section{margin:0 15px}footer{padding:0 15px 12px}nav{gap:10px}nav button{font-size:12px}#grid{grid-template-columns:repeat(auto-fill,minmax(18px,1fr))}}
`;

const meadow = `<svg id="art" aria-hidden="true" viewBox="0 0 166 90" fill="none">
<path d="M2 90Q56 47 122 76Q145 83 166 66V90" fill="var(--hill)"/>
<path d="M45 90Q80 84 113 71Q150 57 166 56V90" fill="var(--done)" opacity=".75"/>
<path d="M8 58C60 66 42 26 26 46S50 65 66 46" stroke="var(--green)" stroke-dasharray="3 4" stroke-linecap="round"/>
<g id="bee" stroke="#263128" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
<path d="M80 32C52 19 76 4 81 27C90 5 108 23 86 32" fill="#fffdfa"/>
<path d="M70 36L62 39L72 42M93 31L96 24M97 33L103 28"/>
<rect x="68" y="29" width="33" height="21" rx="10.5" fill="#ffcc50"/>
<path d="M77 31Q73 40 77 48M85 31Q81 40 85 48" stroke-width="4"/>
<circle cx="94" cy="37" r="1.6" fill="#263128" stroke="none"/>
<path d="M93 42Q95 44 97 42" stroke-width="1.4"/></g>
<path d="M136 78V54M136 70L127 64M53 86V74" stroke="#245638" stroke-width="2.5" stroke-linecap="round"/>
<g fill="#fff"><circle cx="130" cy="51" r="5"/><circle cx="142" cy="51" r="5"/><circle cx="136" cy="45" r="5"/><circle cx="136" cy="57" r="5"/></g>
<g fill="#ffbe33"><circle cx="136" cy="51" r="4.5"/><circle cx="53" cy="73" r="4"/><path d="M116 8L118 14L123 16L118 18L116 24L114 18L109 16L114 14Z"/></g></svg>`;

export function projectHtml(snapshot = null) {
  const initial = JSON.stringify(snapshot).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Swarm project</title><style>${styles}</style>
<body><main>
<header>${meadow}<div id="repo">Swarm</div><h1 id="name">Loading project…</h1><p id="vision" hidden></p></header>
<div id="board" hidden>
<section id="focus"><div class="row"><span id="eyebrow"></span><a id="pr" target="_blank" rel="noopener noreferrer" hidden></a></div>
<h2 id="title"></h2><p id="status" role="status"></p><div id="track" hidden></div></section>
<section id="milestone"><details><summary><span id="ring"><b id="percent"></b></span><span><strong id="version"></strong><br><span id="eta" class="sub"></span></span></summary><p id="benefit"></p></details></section>
<section id="map"><nav aria-label="Task filters"><button id="all">Project</button><button id="release">Milestone</button><button id="mine">Your work</button></nav>
<div id="grid" role="group" aria-label="Choose any task"></div><div id="legend"></div>
<div id="detail"><div class="row"><span id="position" class="sub"></span><div id="cycle"><button id="prev" aria-label="Previous task">‹</button><button id="next" aria-label="Next task">›</button></div></div>
<strong id="selected"></strong> <a id="link" class="link" target="_blank" rel="noopener noreferrer" hidden></a><p id="impact"></p></div></section>
</div><footer><span id="stamp" role="status">Connecting to Swarm…</span><button id="refresh" hidden>↻ Refresh</button></footer>
</main><script>(${projectApp.toString()})(${initial})</script></body></html>`;
}

// Runs inside the host iframe. No network calls or external libraries.
function projectApp(initial) {
  const el = id => document.getElementById(id);
  const write = (id, text) => { el(id).textContent = text; };
  const labels = { done: 'Merged', review: 'In review', working: 'In progress', open: 'Open', other: 'Unavailable' };
  const theme = value => { document.documentElement.dataset.theme = value || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); };
  theme();
  let view, chosen, filter = 'all', timer, observer, busy = false, stopped = false;
  const filters = ['all', 'release', 'mine'];
  function link(id, task) {
    const a = el(id);
    a.hidden = !(task?.pr > 0 && Number.isSafeInteger(task.pr) && /^[\w.-]+\/[\w.-]+$/.test(view.repo));
    if (a.hidden) return;
    a.href = 'https://github.com/' + view.repo + '/pull/' + task.pr;
    a.textContent = 'PR #' + task.pr + ' ↗';
    if (!initial) a.onclick = e => {
      e.preventDefault();
      request('ui/open-link', { url: a.href }).then(r => {
        if (r.isError) throw Error();
      }).catch(() => write('stamp', a.href));
    };
  }
  function drawMap() {
    const items = view.tasks.filter(t => filter === 'all' || (filter === 'release' ? t.milestone : t.mine));
    const grid = el('grid');
    const buttons = [];
    const pick = (i, focus = false) => {
      const t = items[i];
      chosen = t?.ref;
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      if (focus) buttons[i]?.focus();
      write('position', t ? labels[t.state] + '  ·  ' + (i + 1) + ' of ' + items.length : '');
      write('selected', t?.title || (filter === 'mine' ? 'Your first contribution starts here' : 'No tasks here yet'));
      link('link', t);
      write('impact', t ? t.outcome : filter === 'mine' ? 'Work from this device appears here as you contribute.' : '');
      el('cycle').hidden = items.length < 2;
      el('prev').onclick = () => pick((i + items.length - 1) % items.length);
      el('next').onclick = () => pick((i + 1) % items.length);
    };
    grid.replaceChildren();
    items.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = 'tile ' + t.state + (t.ref === view.focus ? ' focus' : '');
      b.title = labels[t.state] + ' · ' + t.title;
      b.setAttribute('aria-label', b.title);
      b.onclick = () => pick(i);
      b.onkeydown = e => {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          pick((i + (e.key === 'ArrowLeft' ? -1 : 1) + items.length) % items.length, true);
        }
      };
      grid.append(b);
      buttons.push(b);
    });
    el('legend').replaceChildren();
    for (const [state, label] of Object.entries(labels)) {
      const count = items.filter(t => t.state === state).length;
      if (!count) continue;
      const item = document.createElement('span'), dot = document.createElement('i');
      dot.className = 'dot ' + state;
      item.append(dot, count + ' ' + label.toLowerCase());
      el('legend').append(item);
    }
    for (const id of filters) el(id).setAttribute('aria-pressed', String(filter === id));
    const index = items.findIndex(t => t.ref === chosen);
    const other = items.findIndex(t => t.ref !== view.focus && t.state === 'open');
    pick(index >= 0 ? index : Math.max(0, other));
  }
  for (const id of filters) el(id).onclick = () => { filter = id; chosen = null; drawMap(); };
  function schedule() {
    clearTimeout(timer);
    if (view.running && !initial && !stopped) timer = setTimeout(refresh, 15000);
  }
  function show(data) {
    if (!data?.tasks || stopped) return;
    const redraw = JSON.stringify(view?.tasks) !== JSON.stringify(data.tasks) || view?.focus !== data.focus;
    view = data;
    el('board').hidden = false;
    write('repo', data.repo || 'Swarm');
    write('name', data.name);
    const vision = String(data.vision ?? '').trim();
    write('vision', vision);
    el('vision').hidden = !vision;
    const focus = data.tasks.find(t => t.ref === data.focus);
    el('focus').hidden = !focus;
    if (focus) {
      write('eyebrow', data.running ? 'Your run' : data.submitted ? 'Your submission' : focus.mine ? 'Your work' : 'Task spotlight');
      write('title', focus.title);
      write('status', data.status || labels[focus.state]);
      link('pr', { pr: data.focusPr });
      el('track').hidden = !data.running && !data.submitted;
      el('track').replaceChildren();
      ['Claim', 'Build', 'Check', 'Submit'].forEach((label, i) => {
        const span = document.createElement('span');
        span.className = data.submitted || i + 1 < data.stage ? 'past' : i + 1 === data.stage ? 'now' : '';
        span.textContent = label;
        el('track').append(span);
      });
    }
    const m = data.milestone;
    el('release').hidden = el('milestone').hidden = !m;
    if (!m && filter === 'release') filter = 'all';
    if (m) {
      write('version', m.title);
      write('percent', m.percent + '%');
      el('ring').style.setProperty('--pct', m.percent + '%');
      write('eta', m.done + ' of ' + m.total + ' tasks merged' + (m.estimate ? ' · Estimated ' + m.estimate : ''));
      write('benefit', [m.benefit, 'Progress is weighted by task size.'].filter(Boolean).join(' '));
    }
    write('all', 'Project · ' + data.tasks.length);
    write('release', 'Milestone' + (m ? ' · ' + m.total : ''));
    write('mine', 'Your work · ' + data.tasks.filter(t => t.mine).length);
    if (redraw) drawMap();
    write('stamp', (data.stale ? 'Last known board' : !data.boardAvailable ? 'Ledger only' : initial ? 'Snapshot' : 'Board updated') + ' · ' + new Date(data.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    el('refresh').hidden = !data.refresh || Boolean(initial);
    schedule();
  }
  if (initial) {
    document.body.className = 'snapshot';
    show(initial);
    return;
  }
  let id = 0;
  const callbacks = new Map();
  const send = message => window.parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
  function request(method, params) {
    return new Promise((resolve, reject) => {
      const key = ++id;
      const timeout = setTimeout(() => { callbacks.delete(key); reject(Error()); }, 30000);
      callbacks.set(key, msg => { clearTimeout(timeout); msg.error ? reject(Error()) : resolve(msg.result); });
      send({ id: key, method, params });
    });
  }
  async function refresh() {
    if (!view?.refresh || busy || stopped) return;
    clearTimeout(timer);
    busy = el('refresh').disabled = true;
    try {
      const result = await request('tools/call', { name: 'swarm_project', arguments: view.refresh });
      if (result.isError || !result.structuredContent) throw Error();
      show(result.structuredContent);
    } catch {
      write('stamp', 'Refresh unavailable · showing last update');
      schedule();
    } finally { busy = el('refresh').disabled = false; }
  }
  el('refresh').onclick = refresh;
  window.addEventListener('message', event => {
    const msg = event.data;
    if (event.source !== window.parent || msg?.jsonrpc !== '2.0' || stopped) return;
    if (msg.method === 'ui/notifications/tool-result') {
      if (msg.params?.structuredContent) show(msg.params.structuredContent);
      else write('stamp', 'Project unavailable. See the chat for details.');
    } else if (msg.method === 'ui/notifications/host-context-changed') theme(msg.params?.theme);
    else if (msg.method === 'ui/resource-teardown') {
      stopped = true;
      clearTimeout(timer);
      observer?.disconnect();
      send({ id: msg.id, result: {} });
    } else if (!msg.method && callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg);
      callbacks.delete(msg.id);
    }
  });
  request('ui/initialize', { appInfo: { name: 'Swarm', version: '1.0.0' }, appCapabilities: {}, protocolVersion: '2026-01-26' }).then(result => {
    theme(result?.hostContext?.theme);
    send({ method: 'ui/notifications/initialized', params: {} });
    observer = new ResizeObserver(() => send({ method: 'ui/notifications/size-changed', params: { height: Math.ceil(document.body.getBoundingClientRect().height) } }));
    observer.observe(document.body);
  }).catch(() => write('stamp', 'The project summary is available in chat.'));
}
