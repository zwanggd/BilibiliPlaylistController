const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { chromium } = require('playwright-core');

let browser;
let source;

before(async () => {
  source = await readFile(path.join(__dirname, '..', 'content.js'), 'utf8');
  browser = await chromium.launch({
    channel: process.env.BPC_LIVE_BROWSER || 'chromium',
    args: ['--autoplay-policy=no-user-gesture-required']
  });
});

after(async () => browser?.close());

function liveTest(title, fn) {
  test(title, { timeout: 65000 }, async () => {
    const context = await browser.newContext({ locale: 'zh-CN' });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await fn(page);
    } finally {
      await context.close();
    }
  });
}

async function activate(page) {
  await page.evaluate(source);
  return page.evaluate(async () => {
    const controller = window.bilibiliPlaylistController;
    const active = await controller.activate();
    return { active, entries: controller.original, visible: controller.view?.rows.length };
  });
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const player = '#bilibili-player';
const handoff = '.bpx-player-ctrl-setting-handoff-content input:checked';
const video = `${player} .bpx-player-video-wrap video`;
const base = 'https://www.bilibili.com/zh-Hans';

liveTest('live autoplay follows reverse order rather than the native next video', async page => {
  await page.goto(`${base}/video/BV1XQV9zWEcB/`, { waitUntil: 'domcontentloaded' });
  await page.locator(handoff).waitFor({ state: 'attached' });
  await page.waitForFunction(selector => {
    const v = document.querySelector(selector);
    return v?.readyState >= 2 && Number.isFinite(v.duration);
  }, video);
  const state = await activate(page);
  assert.equal(state.active, true, `Activation failed at ${page.url()}`);
  assert.equal(state.entries.length, 4);
  await button(page, '倒序').click();

  const media = page.locator(video).first();
  await media.evaluate(async v => {
    v.muted = true;
    if (v.paused) await v.play();
  });
  await page.waitForFunction(selector => document.querySelector(selector)?.currentTime > 0.3, video);
  await media.evaluate(v => { v.currentTime = v.duration - 0.4; });
  await page.waitForURL(url => /\/video\/BV1KyhuzAEJX\b/.test(url.pathname), { waitUntil: 'commit' });
  assert.equal(await button(page, '重置').isEnabled(), true);
});

liveTest('live 68-entry collection crosses sections from the final P', async page => {
  const id = 'BV1mEKJzYEuP';
  await page.goto(`${base}/video/${id}/?p=110`, { waitUntil: 'domcontentloaded' });
  await page.locator(`.video-pod__item[data-key="${id}"] .page-item.active`).waitFor();
  const state = await activate(page);
  assert.equal(state.active, true, `Activation failed at ${page.url()}`);
  assert.equal(state.entries.length, 68);
  assert.equal(state.visible, 35);

  const target = await page.evaluate(current => {
    const controller = window.bilibiliPlaylistController;
    const section = controller.view.entries.get(current).section;
    const other = controller.original.find(id => controller.view.entries.get(id).section !== section);
    const index = controller.original.filter(id => id !== current).indexOf(other);
    const savedRandom = crypto.getRandomValues;
    let cursor = controller.original.length - 2;
    // Put a known episode from another section immediately after the current one.
    crypto.getRandomValues = sample => {
      const slot = cursor--;
      sample[0] = slot === index ? 0 : slot;
      return sample;
    };
    try {
      controller.command('shuffle');
    } finally {
      crypto.getRandomValues = savedRandom;
    }
    return { expected: other, actual: controller.getMove('next')?.targetId };
  }, id);
  assert.equal(target.actual, target.expected);
  await button(page, '下一集').click();
  await page.waitForURL(url => url.pathname.includes(target.expected), { waitUntil: 'commit' });
  assert.equal(await button(page, '重置').isEnabled(), true);
});

liveTest('live standalone playlist loads every entry before shuffling', async page => {
  const id = 'BV1gBas6KEjx';
  await page.goto(`${base}/list/ml48130444?oid=117339060180858&bvid=${id}`, { waitUntil: 'domcontentloaded' });
  await page.locator('.action-list-item-wrap').first().waitFor();
  const state = await activate(page);
  const count = Number((await page.locator('.list-count').textContent()).split('/').at(-1));
  const rows = await page.locator('.action-list-item-wrap').count();
  assert.equal(state.active, true, `Only ${rows}/${count} playlist entries loaded at ${page.url()}`);
  assert.ok(count > 100);
  assert.equal(state.entries.length, rows);
  if (rows < count) {
    for (const edge of ['#actionListAheadAnchor', '#actionListBehindAnchor']) {
      assert.equal(await page.locator(edge).isHidden(), true);
    }
  }
  // Keep the first follow-up deterministic so repeat runs don't depend on a random public video.
  await page.evaluate(() => {
    const savedRandom = crypto.getRandomValues;
    crypto.getRandomValues = sample => { sample[0] = 0; return sample; };
    try {
      window.bilibiliPlaylistController.command('shuffle');
    } finally {
      crypto.getRandomValues = savedRandom;
    }
  });
  const entries = await page.evaluate(() => window.bilibiliPlaylistController.order);
  assert.equal(entries[0], id);
  assert.equal(new Set(entries).size, rows);
  await button(page, '下一集').click();
  await page.waitForURL(url => url.pathname.includes('/list/ml48130444') && url.searchParams.get('bvid') === entries[1], { waitUntil: 'commit' });
});
