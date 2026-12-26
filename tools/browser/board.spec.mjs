import { test as base, expect } from 'playwright/test';
import { readFile } from 'node:fs/promises';

// No sockets. Serve the actual Pages files at a virtual same-origin loopback
// address, including the paired start endpoint. Unexpected requests fail.
const origin = 'http://127.0.0.1:53001';
const repo = 'serg1210/swarm';
const second = 'core/ready';
const core = '?projectKey=serg1210/swarm%23core';
const row = (page, name = 'Sample tools') => page.locator('#project-rows .row').filter({ hasText: name });
const filled = page => page.locator('.btn.primary:visible');
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

// Search appears once the list is too long to scan.
const others = Array.from({ length: 8 }, (_, i) => ({ id: 'extra-' + i, name: 'Other ' + i, repoId: 1461940868, tasks: [] }));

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
      await expect(page.locator('#project-rows a.row').first()).toBeAttached();
    }
    await use({ open, launches, assets });
    expect(errors).toEqual([]);
  },
});

test('one click on a project shows its next task and one filled button', async ({ page, board }) => {
  await board.open();
  await expect(page.locator('#help, #adopt')).toHaveCount(0);
  await expect(row(page)).toContainText('2 open tasks');
  await row(page).click();
  await expect(page.locator('.task-title')).toHaveText('Initial task');
  await expect(page.locator('#cmd')).toHaveText('npx github:serg1210/swarm connect --runner claude');
  await expect(filled(page)).toHaveText(['Copy command']);
  await expect(filled(page)).toBeInViewport({ ratio: 1 });
  await page.locator('[data-runner="codex"]').click();
  await expect(page.locator('#cmd')).toHaveText('npx github:serg1210/swarm connect --runner codex');
  await expect(page.locator('.task-title')).toHaveText('Initial task');
  await expect(page).toHaveURL(/[?&]runner=codex/);
  await page.goBack();
  await expect(row(page)).toBeVisible();
  expect(board.launches).toEqual([]);
});

test('shared tool links mount only the requested tool', async ({ page, board }) => {
  await board.open('#help');
  await expect(page.locator('#device-check')).toBeEnabled();
  await expect(page.locator('#adopt')).toHaveCount(0);
  await page.goto('about:blank');
  await page.goto(origin + '/swarm/#adopt');
  await expect(page.locator('#adopt summary')).toBeVisible();
  await expect(page.locator('#help')).toHaveCount(0);
});

test('a missing deep link never silently substitutes an available task', async ({ page, board }) => {
  await board.open('?task=core/missing');
  await expect(page.getByText(/no longer open|not listed/).filter({ visible: true })).toHaveCount(1);
  await expect(page.locator('#cmd, #work, .task-title')).toHaveCount(0);
  expect(board.launches).toEqual([]);
});

test('a connected computer starts the task chosen on the page and stays paired', async ({ page, board }) => {
  await board.open('?runner=codex#device=53001.' + 'b'.repeat(64));
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.locator('#list-note')).toContainText('Your computer is connected');
  await row(page).click();
  await expect(page.locator('[data-runner="codex"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#project-panel [data-task="' + second + '"]').click();
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await expect(filled(page)).toHaveText(['Agree and start this task']);
  await page.locator('#work').evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#join-status')).toContainText('Waiting for GitHub');
  expect(board.launches).toEqual([{ repo, ref: second, runner: 'codex' }]);
  // A reload keeps the pairing for this tab, so the next task needs no new terminal command.
  await page.goto(origin + '/swarm/');
  await row(page).click();
  await expect(page.locator('#work')).toBeEnabled();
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
  const data = snapshot();
  data.projects.push(...others);
  await board.open('', true, data);
  await page.locator('#project-search').fill('Observability');
  await expect(row(page, 'Communications')).toBeHidden();
  await row(page).click();
  await page.locator('.bar-sq .sq[data-ref="' + second + '"]').focus();
  await expect(page.locator('#task-tip')).toHaveAttribute('data-positioner', 'fallback');
  await page.locator('#task-tip [data-task]').click();
  await expect(page.locator('.task-title')).toHaveText('Observability');
  expect(board.launches).toEqual([]);
});

test('@vendor fuzzy search finds the project by a misspelled task title', async ({ page, board }) => {
  const data = snapshot();
  data.projects.push(...others);
  await board.open('', false, data);
  const search = page.locator('#project-search');
  await expect(row(page, 'Communications')).toBeVisible();
  await search.fill('Observabilty');
  await expect(row(page, 'Communications')).toBeHidden();
  await expect(row(page)).toBeVisible();
  await search.clear();
  await expect(row(page, 'Communications')).toBeVisible();
  expect(board.assets.has('vendor/fuse.mjs')).toBe(true);
});

test('@vendor task popover survives scroll and resize, then returns focus', async ({ page, board }) => {
  await board.open(core);
  const square = page.locator('.bar-sq .sq[data-ref="' + second + '"]');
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

test('copying the command or the task link starts nothing', async ({ page, board }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.lastCopy = text; },
    } });
  });
  await board.open('?task=' + second);
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await page.locator('[data-copy="cmd"]').click();
  await expect(page.locator('[data-copy="cmd"]')).toHaveText('Copied');
  expect(await page.evaluate(() => window.lastCopy)).toBe('npx github:serg1210/swarm connect --runner claude');
  await page.locator('[data-copy="desktop-link"]').click();
  await expect.poll(() => page.evaluate(() => window.lastCopy)).toContain('?task=' + second);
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
    await expect(row(page).locator('.strip')).toHaveAttribute('aria-label', size / 2 + ' of ' + size + ' tasks done');
    expect(await fits(page)).toBe(true);
    await row(page).click();
    const strip = page.locator('.bar-sq');
    await expect(page.locator('.count')).toHaveText(size / 2 + ' of ' + size + ' tasks done');
    expect(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= 44)).toBe(true);
    expect(await fits(page)).toBe(true);
    const target = strip.locator('input');
    await expect(target).toHaveAttribute('max', String(size - 1));
    const tall = page.viewportSize().width < 760 ? 44 : 24;
    expect(await target.evaluate((el, tall) => el.offsetHeight >= tall && el.offsetWidth >= 24, tall)).toBe(true);
    await target.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#piece-title')).toHaveText('Item 1');
    await page.keyboard.press('Home');
    await expect(page.locator('#piece-title')).toHaveText('Item 0');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#piece-title')).toHaveText('Item ' + (size - 2));
    await page.locator('#task-tip [data-task]').click();
    await expect(page.locator('.task-title')).toHaveText('Item ' + (size - 2));
    // A long list starts short.
    await expect(page.locator('#project-panel .task')).toHaveCount(8);
    await page.locator('#show-more').click();
    await expect(page.locator('#project-panel .task')).toHaveCount(size / 2);
    expect(board.launches).toEqual([]);
  });
}

test('agents at work show under Activity and on their task, then disappear on stop', async ({ page, board }) => {
  const data = snapshot();
  const at = new Date(Date.now() - 5000).toISOString();
  const comment = { id: 555, created_at: at, updated_at: at, user: { login: 'example-worker' },
    issue_url: 'https://api.github.com/repos/' + repo + '/issues/120', body: 'Swarm active core codex coding' };
  const marker = (kind, props = {}) => '<!-- swarm:' + kind + ' ' + Buffer.from(JSON.stringify({
    task: 'core/first', signer: { id: 'test-user-1' }, kind, ...props,
  })).toString('base64') + ' -->';
  const claim = { ...comment, id: 558, issue_url: 'https://api.github.com/repos/' + repo + '/issues/52', body: marker('claim') };
  const progress = { ...claim, id: 559, body: marker('progress', { phase: 'checking', status: 'Checking links', step: 2, total: 4 }) };
  data.activity.comments.rows = [comment, claim, progress];
  await page.clock.install();
  await board.open('?view=activity', false, data);
  const lines = page.locator('#stream [data-line]');
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: 'Initial task' })).toContainText('Checking links step 2 of 4');
  await expect(lines.filter({ hasText: 'Codex, coding' })).toBeVisible();
  comment.body = 'Swarm active core codex reviewing';
  data.activity.comments.at += 1000;
  await page.clock.fastForward(11000);
  await expect(lines.filter({ hasText: 'Codex, reviewing' })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.locator('#nav-projects').click();
  await row(page).click();
  // The next open task is offered, never the one an agent holds.
  await expect(page.locator('.task-title')).toHaveText('Observability');
  await page.locator('[data-state="w"]').click();
  await expect(page.locator('#project-panel .task')).toContainText('Checking links');
  data.activity.comments.rows = [];
  data.activity.comments.at += 1000;
  await page.clock.fastForward(11000);
  await expect(page.locator('[data-state="w"]')).toHaveCount(0);
  await page.locator('#nav-activity').click();
  await expect(page.locator('#stream')).toBeHidden();
});

test('task states stay distinct, link to their pull request and survive a reload', async ({ page, board }) => {
  const data = snapshot();
  const when = new Date(Date.now() - 10000).toISOString();
  data.projects[0].tasks.push({ ref: 'core/manual', title: 'Manual', state: 'done', deliveredBy: 'maintainer' },
    { ref: 'core/built', title: 'Built', state: 'done' });
  data.activity.pulls.rows.push({ number: 41, created_at: when, user: { login: 'dev' }, state: 'open', head: { ref: 'swarm/core/first/1234abcd' } });
  await board.open('', false, data);
  await expect(row(page)).toContainText('1 open task');
  await row(page).click();
  await expect(page.locator('.count')).toHaveText('2 of 4 tasks done');
  const items = page.locator('#project-panel .task');
  await expect(items).toHaveText(['Observability']);
  await page.locator('[data-state="r"]').click();
  await expect(items).toHaveAttribute('href', 'https://github.com/serg1210/swarm/pull/41');
  await page.reload();
  await expect(page.locator('[data-state="r"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(items).toHaveCount(1);
  await page.locator('[data-state="m"]').click();
  await expect(items).toHaveCount(2);
  const squares = page.locator('.bar-sq .sq');
  await squares.first().focus();
  await page.keyboard.press('End');
  await expect(squares.last()).toBeFocused();
  expect(await fits(page)).toBe(true);
});
