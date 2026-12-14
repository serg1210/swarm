import { test as base, expect } from 'playwright/test';
import { readFile } from 'node:fs/promises';

// No sockets. Serve the actual Pages files at a virtual same-origin loopback
// address, including the paired start endpoint. Unexpected requests fail.
const origin = 'http://127.0.0.1:53001';
const repo = 'serg1210/swarm';
const start = '[data-action="contribute"]';
const second = 'core/ready';

function snapshot() {
  const at = Date.now();
  return {
    generatedAt: new Date(at).toISOString(), recent: [], byProject: {}, fame: [],
    activity: { comments: { at, rows: [] }, pulls: { at, rows: [] } },
    projects: [{
      id: 'core', name: 'Sample tools', repoId: 1461940868, tasks: [
        { ref: 'core/first', title: 'Initial task', state: 'open', size: 'S' },
        { ref: second, title: 'Observability', state: 'open', size: 'S' },
      ],
    }, { id: 'gtm', name: 'Communications', repoId: 1461940868, tasks: [] }],
  };
}

const test = base.extend({
  board: async ({ page }, use) => {
    const errors = [], launches = [], assets = new Set();
    page.on('pageerror', error => errors.push(error.message));
    // Deliberately draw the second task to catch the historical first-row mismatch.
    await page.addInitScript(() => { Math.random = () => 0.75; });
    async function open(query = '', blockVendors = false, data = snapshot()) {
      await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        const path = url.pathname;
        if (url.origin === origin && path === '/start' && request.method() === 'POST') {
          const authenticated = request.headers().authorization === 'Bearer ' + 'b'.repeat(64);
          if (!authenticated) errors.push('Expected the paired launch credential');
          launches.push(request.postDataJSON());
          return route.fulfill({ status: 202, json: { login: 'tester' } });
        }
        if (request.method() === 'GET') {
          if (url.origin === 'https://api.github.com' &&
              ['/issues', '/pulls', '/issues/comments'].some(p => path === '/repos/' + repo + p)) {
            return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [] });
          }
          if (url.origin === origin && path === '/swarm/data.json') return route.fulfill({ json: data });
          if (url.origin === origin && /^\/swarm\/(?:(?:vendor\/)?[\w.-]+\.(?:mjs|css))?$/.test(path)) {
            const file = path.slice('/swarm/'.length) || 'index.html';
            if (file.startsWith('vendor/') && blockVendors) return route.abort();
            const contentType = file.endsWith('.css') ? 'text/css' :
              file.endsWith('.mjs') ? 'text/javascript' : 'text/html';
            try {
              const body = await readFile(new URL('../../site/' + file, import.meta.url));
              assets.add(file);
              return route.fulfill({ body, contentType });
            } catch (error) {
              errors.push(error.message);
              return route.abort();
            }
          }
        }
        errors.push(request.method() + ' ' + url.origin + path);
        return route.abort();
      });
      await page.goto(origin + '/swarm/' + query);
      await expect(page.locator('#project-rows ' + start)).toHaveCount(1);
    }
    await use({ open, launches, assets });
    expect(errors).toEqual([]);
  },
});

test('recommendation, Contribute and runner keep the same preview', async ({ page, board }) => {
  await board.open();
  await expect(page.locator('#ask-ai')).toHaveAttribute('data-preview', second);
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#cmd')).toContainText('--task ' + second + ' --runner claude');
  await page.locator('#runner').selectOption('codex');
  await expect(page.locator('#cmd')).toContainText('--task ' + second + ' --runner codex');
  await expect(page.locator('#preview-request')).toContainText('--task ' + second);
  expect(board.launches).toEqual([]);
});

test('a missing deep link never silently substitutes an available task', async ({ page, board }) => {
  await board.open('?task=core/missing');
  await expect(page.locator('#first-task')).toContainText('missing or no longer open');
  await expect(page.locator('#dock')).toContainText('no longer open');
  await expect(page.locator('#cmd, #work')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('paired consent starts once and waits for GitHub evidence', async ({ page, board }) => {
  await board.open('?task=core/first&runner=codex#pair=53001.' + 'b'.repeat(64));
  const button = page.locator('#work');
  await expect(button).toBeEnabled();
  expect(new URL(page.url()).hash).toBe('');
  expect(board.launches).toEqual([]);
  await button.evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  await expect(page.locator('#join-status a, #work')).toHaveCount(0);
  expect(board.launches).toEqual([{ repo, ref: 'core/first', runner: 'codex' }]);
});

test('missing vendor assets preserve preview and literal search', async ({ page, board }) => {
  await board.open('', true);
  await page.locator('#tour').click();
  await expect(page.locator('#tour-status')).toContainText('Tour unavailable');
  await page.locator('#project-search').fill('Observability');
  await expect(page.getByRole('button', { name: 'Communications', exact: true })).toHaveCount(0);
  await page.locator('#project-rows .sq[data-ref="core/ready"]').focus();
  await expect(page.locator('#task-tip')).toHaveAttribute('data-positioner', 'fallback');
  await page.keyboard.press('Escape');
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#cmd')).toContainText('--task ' + second);
  expect(board.launches).toEqual([]);
});

test('@vendor Driver.js tour dismisses without starting work', async ({ page, board }) => {
  await board.open();
  const tour = page.locator('#tour');
  const popover = page.locator('.driver-popover');
  await expect(popover).toHaveCount(0);
  await tour.click();
  await expect(popover).toBeVisible();
  await page.locator('.driver-popover-next-btn').click();
  await expect(page.locator('#first-task')).toHaveClass(/driver-active-element/);
  await page.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
  await expect(tour).toBeFocused();
  expect(board.assets.has('vendor/driver.mjs') && board.assets.has('vendor/driver.css')).toBe(true);
  expect(board.launches).toEqual([]);
});

test('@vendor fuzzy search finds the project by a misspelled task title', async ({ page, board }) => {
  await board.open();
  const other = page.locator('#project-rows .pname', { hasText: 'Communications' });
  const match = page.locator('#project-rows .pname', { hasText: 'Sample tools' });
  const search = page.locator('#project-search');
  await expect(other).toBeVisible();
  await search.fill('Observabilty');
  await expect(other).toBeHidden();
  await expect(match).toBeVisible();
  await search.clear();
  await expect(other).toBeVisible();
  expect(board.assets.has('vendor/fuse.mjs')).toBe(true);
});

test('@vendor task popover survives scroll and resize, then returns focus', async ({ page, board }) => {
  await board.open();
  const square = page.locator('#project-rows .sq[data-ref="core/ready"]');
  const tip = page.locator('#task-tip');
  await square.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await square.focus();
  await page.keyboard.press('Enter');
  await expect(tip).toBeVisible();
  await expect(tip).toHaveAttribute('data-positioner', 'floating');
  expect(board.assets.has('vendor/floating.mjs')).toBe(true);
  await page.evaluate(() => scrollBy(0, 25));
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width: width - 12, height: height - 30 });
  await expect(tip).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await expect(square).toBeFocused();
});

test('@vendor Contribute and Copy are clickable and the final action opens the same setup', async ({ page, board }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.lastTourCopy = text; },
    } });
  });
  await board.open();
  const rowAction = page.locator('#project-rows ' + start);
  const popover = page.locator('.driver-popover');
  const next = popover.getByRole('button', { name: 'Next', exact: true });
  const done = popover.getByRole('button', { name: 'Start my first contribution' });
  await page.locator('#tour').click();
  await expect(rowAction).toHaveClass(/driver-active-element/);
  await expect(rowAction).toBeInViewport({ ratio: 0.99 });
  await rowAction.click();
  await expect(page.locator('#first-task')).toHaveClass(/driver-active-element/);
  await page.locator('#ask-ai').click();
  await expect(page.locator('#ai-status')).toContainText('Copied');
  expect(await page.evaluate(() => window.lastTourCopy)).toContain('--task ' + second);
  await next.click();
  await expect(page.locator('#signals')).toHaveJSProperty('open', true);
  await expect(page.locator('#impact-merged')).toBeVisible();
  await expect(done).toBeInViewport({ ratio: 0.99 });
  await popover.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('#first-task')).toHaveClass(/driver-active-element/);
  await next.click();
  await done.click();
  await expect(popover).toHaveCount(0);
  await expect(page.locator('#tab-Contribute')).toBeFocused();
  await expect(page.locator('#cmd')).toContainText('--task ' + second);
  expect(board.launches).toEqual([]);
});

test('@vendor paired tour can complete without granting permission to run', async ({ page, board }) => {
  await board.open('?task=core/first&runner=codex#pair=53001.' + 'b'.repeat(64));
  await page.locator('#tour').click();
  await page.locator('#project-rows ' + start).click();
  await expect(page.locator('#ask-ai')).toHaveAttribute('data-preview', 'core/first');
  await page.locator('.driver-popover-next-btn').click();
  await page.getByRole('button', { name: 'Start my first contribution' }).click();
  await expect(page.locator('#work')).toBeEnabled();
  await expect(page.locator('#cmd')).toContainText('--task core/first --runner codex');
  expect(board.launches).toEqual([]);
});

test('@vendor stale task links never target another task', async ({ page, board }) => {
  await board.open('?task=core/missing');
  await page.locator('#tour').click();
  await expect(page.locator('#tour-status')).toContainText('No task');
  await expect(page.locator('.driver-popover, #cmd, #work')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

// Exercise the shipped view in a sandboxed MCP host. No external service,
// browser account, local connector, donation or public GitHub write is needed.
base('Claude project board follows the current run and explores tasks inline', async ({ page }) => {
  const { projectHtml } = await import('../../plugin/skills/swarm/scripts/swarm/src/project-app.mjs');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const data = {
    repo, name: 'Swarm core', at: new Date().toISOString(), boardAvailable: true,
    focus: 'core/title', running: true, stage: 2, status: 'Writing changes', refresh: { job: 'demo' },
    milestone: { title: 'v1.0 Promises', done: 1, total: 2, percent: 28, benefit: 'See the forecast' },
    tasks: [
      { ref: 'core/title', state: 'working', title: 'Remove invisible characters from task titles', mine: true },
      { ref: 'core/draft', state: 'open', title: 'Keep hidden characters out of task drafts', milestone: true },
      { ref: 'core/done', state: 'done', title: '<b>Plain text</b>', milestone: true },
    ],
  };
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{width:100%;border:none;height:780px}</style><iframe sandbox="allow-scripts"></iframe>');
  await page.evaluate(({ html, data }) => {
    const frame = document.querySelector('iframe');
    window.calls = [];
    window.addEventListener('message', ({ data: msg }) => {
      const respond = m => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*');
      if (msg.method === 'ui/initialize') respond({ id: msg.id, result: { hostContext: { theme: 'dark' } } });
      if (msg.method === 'ui/notifications/initialized') respond({ method: 'ui/notifications/tool-result', params: { structuredContent: data } });
      if (msg.method === 'tools/call') {
        window.calls.push(msg.params);
        Object.assign(data, { running: false, submitted: true, stage: 4, focusPr: 244, status: 'GitHub verification is pending.' });
        Object.assign(data.tasks[0], { state: 'review', pr: 244 });
        respond({ id: msg.id, result: { structuredContent: data } });
      }
    });
    frame.srcdoc = html;
  }, { html: projectHtml(), data });
  const card = page.frameLocator('iframe');
  await expect(card.locator('h1')).toHaveText('Swarm core');
  await expect(card.locator('#track .now')).toHaveText('Build');
  await expect(card.locator('#percent')).toHaveText('28%');
  await card.locator('#release').click();
  await expect(card.locator('.tile')).toHaveCount(2);
  await card.locator('.tile.done').click();
  await expect(card.locator('#selected')).toHaveText('<b>Plain text</b>');
  await expect(card.locator('#selected b')).toHaveCount(0);
  await card.locator('#mine').click();
  await expect(card.locator('.tile')).toHaveCount(1);
  await card.locator('#refresh').click();
  await expect(card.locator('#pr')).toHaveAttribute('href', 'https://github.com/serg1210/swarm/pull/244');
  await expect(card.locator('#track .past')).toHaveCount(4);
  await expect(card.locator('#status')).toContainText('verification is pending');
  expect(await card.locator('body').evaluate(b => b.scrollWidth <= b.clientWidth)).toBe(true);
  expect(await page.evaluate(() => window.calls)).toEqual([{ name: 'swarm_project', arguments: { job: 'demo' } }]);
  expect(errors).toEqual([]);
});

for (const size of [62, 1200]) {
  test('horizontal progress and exact task inspection at ' + size + ' tasks', async ({ page, board }) => {
    const data = snapshot();
    data.projects[0].tasks = Array.from({ length: size }, (_, i) => ({
      ref: 'core/item-' + i, title: 'Item ' + i, state: i % 2 ? 'done' : 'open', size: 'S',
    }));
    await board.open('', false, data);
    const row = page.locator('#project-rows .prow').filter({ hasText: 'Sample tools' });
    const strip = row.locator('.bar-sq');
    await expect(row.locator('.progress-text')).toContainText(size / 2 + ' / ' + size + ' merged');
    expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= 24)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (page.viewportSize().width >= 1200) {
      expect(await row.locator('.desc').evaluate(el => el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
    }
    const target = size > 100 ? strip.locator('input') : strip.locator('button').first();
    await target.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#piece-title')).toHaveText('Item 1');
    await page.keyboard.press('Escape');
    await page.locator('#stacked').click();
    await expect(page.locator('#stacked')).toHaveAttribute('aria-pressed', 'true');
    await target.focus();
    await page.keyboard.press('Home');
    await expect(page.locator('#piece-title')).toHaveText('Item 1');
    await page.keyboard.press('End');
    await expect(page.locator('#piece-title')).toHaveText('Item ' + (size - 2));
    await page.locator('#task-tip [data-task]').click();
    await expect(page.locator('#cmd')).toContainText('--task core/item-' + (size - 2));
    expect(board.launches).toEqual([]);
  });
}
