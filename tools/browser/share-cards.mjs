// Run with node tools/browser/share-cards.mjs after changing the gallery artwork.
// Commit the PNGs and static HTML so link crawlers never need JavaScript or a build service.
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { escapeHTML as esc, shareCards } from '../../site/swarm-model.mjs';

const site = new URL('../../site/', import.meta.url);
const origin = 'https://serg1210.github.io/swarm/';
await mkdir(new URL('join/', site), {recursive: true});
const font = await readFile(new URL('projects/inter.woff2', site), 'base64');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const home = { slug: 'swarm', art: 'build', color: '#dcefc9',
    title: 'Build together.', caption: 'One task each. Something too big for any of us to build alone.' };
  for (const [key, card] of Object.entries({ ...shareCards, home })) {
    const {slug, title, art, caption, color} = card;
    const file = 'join/' + slug;
    const image = origin + file + '.png';
    const address = origin + file + '.html';
    const destination = key.includes('#')
      ? new URLSearchParams({view:'project', id:key, via:'invite'})
      : new URLSearchParams({project:key, repositoryId:card.repositoryId});
    const illustration = await readFile(new URL('projects/' + art + '.svg', site), 'base64');
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      @font-face{font-family:Inter;src:url(data:font/woff2;base64,${font})}
      *{box-sizing:border-box}body{margin:0;background:${color};color:#13201a;font:32px Inter;letter-spacing:-.03em}
      main{position:absolute;inset:0;padding:58px 62px;display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start}
      header,footer{display:flex;align-items:center;gap:15px;font-weight:700}
      header{font-size:38px;letter-spacing:-.055em}
      h1{font-size:78px;letter-spacing:-.065em;line-height:1.02;margin:0 0 22px;max-width:600px;text-wrap:balance}
      p{margin:0;max-width:551px;line-height:1.24;font-weight:490;letter-spacing:-.038em;text-wrap:balance}
      footer{font-size:28px;background:#13201a;color:white;padding:16px 28px;border-radius:50px}
      img{position:absolute;left:565px;top:70px;width:740px;height:490px;object-fit:contain}
    </style><img src="data:image/svg+xml;base64,${illustration}" alt=""><main>
    <header><svg width="44" height="34" viewBox="0 0 44 34" fill="#337119"><path d="M11 0h9v9h-9zM22 0h9v9h-9zM33 0h9v9h-9zM0 11h9v9H0zM11 11h9v9h-9zM22 11h9v9h-9zM11 22h9v9h-9z"/></svg>Swarm</header>
    <section><h1>${esc(title)}</h1><p>${esc(caption)}</p></section>
    <footer>Build with me <svg width="30" height="24" viewBox="0 0 30 24"><path d="M1 12h26m-10-10 10 10-10 10" fill="none" stroke="#b7f576" stroke-width="3"/></svg></footer>
    </main>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({path: fileURLToPath(new URL(file + '.png', site))});
    if (key === 'home') continue;
    await writeFile(new URL(file + '.html', site), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Swarm</title>
<link rel="canonical" href="${address}">
<meta name="description" content="${esc(caption)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${address}">
<meta property="og:title" content="${esc(title)} · Build with me">
<meta property="og:description" content="${esc(caption)}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title + '. ' + caption)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)} · Build with me">
<meta name="twitter:description" content="${esc(caption)}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${esc(title + '. ' + caption)}">
</head>
<body>
<a href="../?${esc(destination.toString())}">Open ${esc(title)} on Swarm</a>
<script>
  const project = new URL(document.querySelector('a').href);
  const version = new URLSearchParams(location.search).get('version');
  if (version && project.searchParams.has('id')) project.searchParams.set('version', version);
  location.replace(project.href);
</script>
</body>
</html>
`);
  }
} finally { await browser.close(); }
