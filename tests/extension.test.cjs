const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { before, after, describe, test } = require('node:test');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const contentPath = path.join(root, 'content.js');
const [a, b, c, d] = ['BV0000000001', 'BV0000000002', 'BV0000000003', 'BV0000000004'];
const videoUrl = id => `https://www.bilibili.com/video/${id}/`;
const listUrl = id => `https://www.bilibili.com/list/ml100?oid=${Number(id.slice(2))}&bvid=${id}`;
const channels = (process.env.BPC_TEST_BROWSERS || 'chrome,msedge').split(',');
const dist = {
  '/popup.html': ['popup.html', 'text/html'],
  '/popup.js': ['popup.js', 'application/javascript'],
  '/images/alipay-qr.png': ['images/alipay-qr.png', 'image/png']
};

async function activate(page) {
  await page.addScriptTag({ path: contentPath });
  return page.evaluate(() => window.bilibiliPlaylistController.activate());
}

const order = page => page.locator('.video-pod__item').evaluateAll(rows => rows.map(row => row.dataset.key));
const calls = page => page.evaluate(() => window.calls);
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function expectStatus(page, label) {
  await page.getByRole('button', { name: label, exact: true }).waitFor();
}

function shortWave() {
  const n = 4000;
  const wav = Buffer.alloc(44 + n);
  wav.write('RIFF');
  wav.writeUInt32LE(36 + n, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(n, 40);
  wav.fill(128, 44);
  return `data:audio/wav;base64,${wav.toString('base64')}`;
}

for (const name of channels) describe(name, () => {
  let browser;
  let collection;
  let playlist;

  before(async () => {
    collection = await readFile(path.join(__dirname, 'fixtures/collection.html'));
    playlist = await readFile(path.join(__dirname, 'fixtures/playlist.html'));
    browser = await chromium.launch({ channel: name, args: ['--autoplay-policy=no-user-gesture-required'] });
  });

  after(async () => browser?.close());

  function browserTest(title, fn) {
    test(title, { timeout: 12000 }, async () => {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.route(/^https:\/\/www\.bilibili\.com\/(?:(?:en|zh-Hans)\/)?video\//, route =>
          route.fulfill({ contentType: 'text/html', body: collection }));
        await page.route('https://www.bilibili.com/list/**', route =>
          route.fulfill({ contentType: 'text/html', body: playlist }));
        await fn(page);
        assert.deepEqual(errors, []);
      } finally {
        await page.context().close();
      }
    });
  }

  browserTest('manual activation is idempotent and does not reorder on startup', async page => {
    await page.goto(videoUrl(b));
    assert.equal(await page.locator('[data-bpc-controls]').count(), 0);
    assert.equal(await activate(page), true);
    assert.equal(await activate(page), true);
    assert.deepEqual(await order(page), [a, b, c, d]);
    assert.equal(await page.getByRole('group', { name: '播放顺序' }).count(), 1);
    assert.equal(await button(page, '重置').isEnabled(), false);
  });

  browserTest('reverse, keyboard shuffle, and reset preserve the same playlist rows', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await page.evaluate(() => { window.originalRows = [...document.querySelectorAll('.video-pod__item')]; });
    await button(page, '倒序').click();
    assert.deepEqual(await order(page), [d, c, b, a]);
    await page.evaluate(() => { crypto.getRandomValues = sample => { sample[0] = 0; return sample; }; });
    await button(page, '随机').press('Enter');
    assert.deepEqual(await order(page), [b, c, d, a]);
    await button(page, '重置').press('Space');
    assert.deepEqual(await order(page), [a, b, c, d]);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.video-pod__item')]
      .every((row, index) => row === window.originalRows[index])), true);
  });

  browserTest('shuffle can produce each remaining permutation exactly once across all draws', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    const result = await page.evaluate(() => {
      const result = [];
      const shuffle = document.querySelector('[data-bpc-controls] button[aria-label="随机"]');
      for (let first = 0; first < 3; first++) {
        for (let second = 0; second < 2; second++) {
          const draws = [first, second];
          let count = 0;
          crypto.getRandomValues = sample => { sample[0] = draws[count++]; return sample; };
          shuffle.click();
          result.push({ order: [...window.bilibiliPlaylistController.order], count });
        }
      }
      return result;
    });
    assert.ok(result.every(run => run.order[0] === b && run.count === 2));
    const tails = result.map(run => run.order.slice(1).join(','));
    assert.deepEqual(tails.sort(), [
      [a, c, d], [a, d, c], [c, a, d], [c, d, a], [d, a, c], [d, c, a]
    ].map(permutation => permutation.join(',')).sort());
  });

  browserTest('shuffle redraws values in the biased remainder instead of using modulo alone', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    const drawsUsed = await page.evaluate(() => {
      // 2^32 - 1 is outside the accepted range when choosing among three entries.
      const draws = [0xffffffff, 2, 1];
      let used = 0;
      crypto.getRandomValues = sample => { sample[0] = draws[used++]; return sample; };
      document.querySelector('[data-bpc-controls] button[aria-label="随机"]').click();
      return used;
    });
    assert.equal(drawsUsed, 3);
    assert.deepEqual(await order(page), [b, a, c, d]);
  });

  browserTest('real browser randomness varies first picks without omitting entries', async page => {
    const all = Array.from({ length: 127 }, (_, i) => `BV${String(i + 1).padStart(10, '0')}`);
    await page.goto(videoUrl(a));
    await page.evaluate(ids => mountGrouped([ids.slice(0, 32), ids.slice(32)], { section: 0 }), all);
    await activate(page);
    const result = await page.evaluate(() => {
      const shuffle = document.querySelector('[data-bpc-controls] button[aria-label="随机"]');
      const picks = new Set();
      let complete = true;
      for (let i = 0; i < 40; i++) {
        shuffle.click();
        const { order, original } = window.bilibiliPlaylistController;
        const seen = new Set(order);
        picks.add(order[1]);
        complete &&= order[0] === original[0] && seen.size === original.length && original.every(id => seen.has(id));
      }
      return { complete, distinctFirstPicks: picks.size };
    });
    assert.equal(result.complete, true);
    assert.ok(result.distinctFirstPicks > 12, `Only ${result.distinctFirstPicks} different first picks`);
  });

  browserTest('native next and previous follow custom order, then fall back after reset', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, 'Native next').click();
    await button(page, '倒序').click();
    await button(page, 'Native next').click();
    await page.waitForURL(videoUrl(a));
    await button(page, 'Native previous').click();
    await page.waitForURL(videoUrl(b));
    await button(page, '重置').click();
    await button(page, 'Native previous').click();
    assert.deepEqual(await calls(page), [['native', 'next'], ['row', a], ['row', b], ['native', 'prev']]);
  });

  browserTest('real media completion advances once using the sorted playlist', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, '倒序').click();
    await page.locator('video').evaluate((video, src) => {
      video.src = src;
      return video.play();
    }, shortWave());
    await page.waitForURL(videoUrl(a));
    assert.deepEqual(await calls(page), [['row', a]]);
  });

  browserTest('custom order stops at each end, and arrows cover missing native buttons', async page => {
    await page.goto(videoUrl(d));
    await activate(page);
    await button(page, '倒序').click();
    await page.locator('.bpx-player-ctrl-next').evaluate(el => el.remove());
    await button(page, '上一集').waitFor();
    assert.equal(await button(page, '上一集').isEnabled(), false);
    await button(page, 'Native previous').click();
    await button(page, '下一集').click();
    await page.waitForURL(videoUrl(c));
    await page.evaluate(id => go(id), a);
    await page.evaluate(() => end());
    assert.equal(await button(page, '下一集').isEnabled(), false);
    assert.deepEqual(await calls(page), [['row', c]]);
  });

  browserTest('pause, loop, unknown autoplay settings, and unrelated media stay native', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, '倒序').click();
    await page.getByLabel('Pause after playback').check();
    await page.evaluate(() => end());
    await page.getByLabel('Auto advance').check();
    await page.getByLabel('Loop').check();
    await page.evaluate(() => end());
    await page.getByLabel('Loop').uncheck();
    await page.evaluate(() => {
      const unrelated = document.createElement('video');
      document.body.append(unrelated);
      Object.defineProperty(unrelated, 'ended', { value: true });
      unrelated.dispatchEvent(new Event('ended'));
      document.querySelector('.bpx-player-ctrl-setting-handoff-content').remove();
      end();
    });
    assert.deepEqual(await calls(page), Array.from({ length: 3 }, () => ['native', 'ended']));
    assert.equal(page.url(), videoUrl(b));
  });

  browserTest('multipart progression keeps P1 and P2 native, then advances at the final part', async page => {
    await page.goto(videoUrl(b));
    await page.evaluate(id => {
      mount({ multi: id });
      nativeEnd = () => {
        const part = Number(new URL(location.href).searchParams.get('p') || 1);
        if (part < 3) go(id, part + 1);
      };
    }, b);
    await activate(page);
    await button(page, '倒序').click();
    await button(page, 'Native next').click();
    await page.evaluate(() => end());
    await page.waitForURL(`${videoUrl(b)}?p=2`);
    await button(page, 'Native previous').click();
    await page.evaluate(() => end());
    await page.waitForURL(`${videoUrl(b)}?p=3`);
    await page.evaluate(() => end());
    await page.waitForURL(videoUrl(a));
    assert.deepEqual(await calls(page), [['native', 'next'], ['native', 'ended'], ['native', 'prev'], ['native', 'ended'], ['row', a]]);
  });

  browserTest('a multipart target starts from its first part in the other section', async page => {
    await page.goto(videoUrl(c));
    await page.evaluate(({ a, b, c, d }) => mountGrouped([[a, b], [c, d]], { section: 1, multi: b }), { a, b, c, d });
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => end());
    await page.waitForURL(videoUrl(b));
    assert.deepEqual(await calls(page), [['section', 1], ['part', b, 1]]);
  });

  browserTest('browsing another section does not lose the final part of the playing video', async page => {
    await page.goto(`${videoUrl(c)}?p=3`);
    await page.evaluate(({ a, b, c, d }) => mountGrouped([[a, b], [c, d]], { section: 1, multi: c }), { a, b, c, d });
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => showSection(0));
    await page.evaluate(() => end());
    await page.waitForURL(videoUrl(b));
    assert.deepEqual(await calls(page), [['row', b]]);
  });

  browserTest('reverse autoplay crosses sections and stops instead of playing a recommendation', async page => {
    await page.goto(videoUrl(c));
    await page.evaluate(({ a, b, c, d }) => {
      mountGrouped([[a, b], [c, d]], { section: 1 });
      window.nativeEnd = () => go('BV0000000999');
    }, { a, b, c, d });
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => end());
    await page.waitForURL(videoUrl(b));
    await page.evaluate(() => end());
    await page.waitForURL(videoUrl(a));
    await page.evaluate(() => end());
    assert.deepEqual(await calls(page), [['section', 1], ['row', b], ['row', a]]);
    assert.equal(page.url(), videoUrl(a));
  });

  browserTest('a failed section switch stops safely and can be retried', async page => {
    await page.goto(videoUrl(c));
    await page.evaluate(({ a, b, c, d }) => {
      mountGrouped([[a, b], [c, d]], { section: 1 });
      window.deferSection = true;
    }, { a, b, c, d });
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => end());
    await page.getByText('暂时无法切换此集', { exact: true }).waitFor();
    assert.equal(page.url(), videoUrl(c));
    assert.deepEqual(await calls(page), [['section', 1]]);
    await page.evaluate(() => { window.deferSection = false; });
    await button(page, '下一集').click();
    await page.waitForURL(videoUrl(b));
    assert.deepEqual(await calls(page), [['section', 1], ['section', 1], ['row', b]]);
  });

  browserTest('shuffle plays all 127 items across four sections exactly once', async page => {
    const all = Array.from({ length: 127 }, (_, i) => `BV${String(i + 1).padStart(10, '0')}`);
    const start = all[43];
    await page.goto(videoUrl(start));
    await page.evaluate(ids => {
      mountGrouped([ids.slice(0, 32), ids.slice(32, 64), ids.slice(64, 96), ids.slice(96)], { section: 1 });
      let seed = 83;
      crypto.getRandomValues = sample => {
        sample[0] = seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return sample;
      };
    }, all);
    assert.equal(await activate(page), true);
    await button(page, '随机').click();
    const result = await page.evaluate(async expected => {
      const current = () => location.pathname.split('/')[2];
      const visited = [current()];
      for (let i = 1; i < expected; i++) {
        await new Promise((resolve, reject) => {
          const finished = () => { clearTimeout(timeout); resolve(); };
          const timeout = setTimeout(() => {
            window.removeEventListener('fixture-change', finished);
            reject(new Error(`Playback stopped after ${i} videos`));
          }, 1000);
          window.addEventListener('fixture-change', finished, { once: true });
          end();
        });
        visited.push(current());
      }
      end();
      return { visited, calls };
    }, all.length);
    assert.equal(result.visited[0], start);
    assert.deepEqual([...result.visited].sort(), all);
    assert.equal(result.calls.filter(([kind]) => kind === 'row').length, 126);
    assert.ok(result.calls.filter(([kind]) => kind === 'section').length > 50);
    assert.equal(result.calls.some(([kind]) => kind === 'native'), false);
  });

  browserTest('unknown video and conflicting active markers never jump to the first entry', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => {
      history.pushState(null, '', '/video/BV0000000099/');
      document.querySelector('.bpx-player-ctrl-next').click();
      end();
    });
    assert.deepEqual(await calls(page), [['native', 'next'], ['native', 'ended']]);
    await page.locator('[data-bpc-controls]').waitFor({ state: 'detached' });
  });

  browserTest('rapid events for the same source cannot click the target twice', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => {
      window.deferNavigation = true;
      end();
      document.querySelector('.bpx-player-ctrl-next').click();
      end();
    });
    assert.deepEqual(await calls(page), [['row', a]]);
  });

  browserTest('a native click that fails to change videos shows a retryable status', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => { window.deferNavigation = true; });
    await button(page, '下一集').click();
    await page.getByText('暂时无法切换此集', { exact: true }).waitFor();
    assert.equal(page.url(), videoUrl(b));
    await page.evaluate(() => { window.deferNavigation = false; });
    await button(page, '下一集').click();
    await page.waitForURL(videoUrl(a));
    assert.equal(await page.getByText('暂时无法切换此集', { exact: true }).count(), 0);
    assert.deepEqual(await calls(page), [['row', a], ['row', a]]);
  });

  browserTest('same-season re-render preserves order and new season starts in native order', async page => {
    await page.goto(videoUrl(b));
    await activate(page);
    await button(page, '倒序').click();
    await page.evaluate(() => mount());
    await button(page, '倒序').waitFor();
    assert.deepEqual(await order(page), [d, c, b, a]);
    assert.equal(await page.locator('[data-bpc-controls]').count(), 1);
    await page.evaluate(() => mount({ season: 101 }));
    assert.deepEqual(await order(page), [a, b, c, d]);
    assert.equal(await button(page, '重置').isEnabled(), false);
  });

  browserTest('late-loaded collections enable without reload', async page => {
    await page.goto(`${videoUrl(b)}?empty=1`);
    const result = activate(page);
    await page.evaluate(() => setTimeout(() => mount(), 200));
    assert.equal(await result, true);
    assert.equal(await page.locator('[data-bpc-controls]').count(), 1);
  });

  browserTest('incomplete and standalone lists fail closed and can be retried', async page => {
    await page.goto(videoUrl(b));
    await page.evaluate(() => mount({ count: 12 }));
    assert.equal(await activate(page), false);
    await page.evaluate(() => mount({ season: null }));
    assert.equal(await activate(page), false);
    assert.equal(await page.locator('[data-bpc-controls]').count(), 0);
    await page.evaluate(() => mount());
    assert.equal(await activate(page), true);
  });

  browserTest('standalone playlist loads both pagination directions before shuffling', async page => {
    await page.goto(listUrl(c));
    assert.equal(await page.locator('.action-list-item-wrap').count(), 4);
    assert.equal(await activate(page), true);
    assert.equal(await page.locator('.action-list-item-wrap').count(), 7);
    assert.deepEqual(await calls(page), [['page', 'end'], ['page', 'end'], ['page', 'start']]);
    const listOrder = () => page.locator('.action-list-item-wrap').evaluateAll(rows => rows.map(row => row.dataset.key));
    await page.evaluate(() => { crypto.getRandomValues = sample => { sample[0] = 0; return sample; }; });
    await button(page, '随机').click();
    const randomized = await listOrder();
    assert.equal(randomized[0], c);
    assert.equal(new Set(randomized).size, 7);
    await page.evaluate(() => end());
    await page.waitForURL(listUrl(randomized[1]));
    assert.deepEqual(await listOrder(), randomized);
    await button(page, '重置').click();
    assert.deepEqual((await listOrder()).slice(0, 4), [a, b, c, d]);
  });

  browserTest('standalone playlist never shuffles a partially loaded list', async page => {
    await page.goto(`${listUrl(c)}&incomplete=1`);
    assert.equal(await activate(page), false);
    assert.equal(await page.locator('[data-bpc-controls]').count(), 0);
    await button(page, 'Native next').click();
    await page.evaluate(() => end());
    assert.deepEqual(await calls(page), [['native', 'next'], ['native', 'ended']]);
  });

  browserTest('standalone playlist includes every playable entry when its count includes unavailable videos', async page => {
    await page.goto(`${listUrl(c)}&unavailable=1`);
    assert.equal(await activate(page), true);
    assert.equal(await page.locator('.list-count').textContent(), '3/9');
    await button(page, '随机').click();
    const entries = await page.evaluate(() => window.bilibiliPlaylistController.order);
    assert.equal(entries[0], c);
    assert.equal(new Set(entries).size, 7);
  });

  async function popup(page, url, responses) {
    await page.addInitScript(({ url, responses }) => {
      window.injections = [];
      window.chrome.tabs = { query: async () => [{ id: 17, url }] };
      window.chrome.scripting = {
        async executeScript(options) {
          injections.push({ world: options.world, id: options.target.tabId, files: options.files || null });
          const result = responses.shift();
          if (result === 'error') throw new Error('Navigation race');
          return [{ result }];
        }
      };
    }, { url, responses });
    await page.route('https://extension.test/**', async route => {
      const entry = dist[new URL(route.request().url()).pathname];
      await route.fulfill(entry ? { contentType: entry[1], path: path.join(root, entry[0]) } : { status: 404 });
    });
    await page.goto('https://extension.test/popup.html');
  }

  browserTest('popup rejects lookalike hosts without attempting script injection', async page => {
    await popup(page, 'https://notbilibili.com/video/BV0000000002/', []);
    await expectStatus(page, '不可用');
    assert.deepEqual(await page.evaluate(() => injections), []);
  });

  browserTest('popup reports real activation and retries an unsupported or failed page', async page => {
    await popup(page, videoUrl(b), [false, null, false, 'error', null, true]);
    await expectStatus(page, '启用');
    await button(page, '启用').click();
    await expectStatus(page, '重试');
    assert.match(await page.getByRole('status').innerText(), /未找到完整/);
    await button(page, '重试').click();
    await expectStatus(page, '重试');
    assert.match(await page.getByRole('status').innerText(), /无法启用/);
    await button(page, '重试').click();
    await expectStatus(page, '已启用');
    assert.equal(await button(page, '已启用').isEnabled(), false);
    assert.ok((await page.evaluate(() => injections)).every(item => item.world === 'MAIN' && item.id === 17));
  });

  browserTest('popup reopening reflects an already-enabled collection', async page => {
    await popup(page, videoUrl(b), [true]);
    await expectStatus(page, '已启用');
    assert.equal(await button(page, '已启用').isEnabled(), false);
    assert.equal(await page.evaluate(() => injections.length), 1);
  });

  browserTest('popup enables standalone list routes', async page => {
    await popup(page, listUrl(c).replace('/list/', '/en/list/'), [false, null, true]);
    await button(page, '启用').click();
    await expectStatus(page, '已启用');
  });

  browserTest('localized video pages can activate and keep the same collection order', async page => {
    await page.goto(videoUrl(b).replace('/video/', '/zh-Hans/video/'));
    assert.equal(await activate(page), true);
    await button(page, '倒序').click();
    await button(page, '下一集').click();
    await page.waitForURL(videoUrl(a));
    assert.deepEqual(await order(page), [d, c, b, a]);
  });
});

test('manifest keeps only temporary tab and scripting permissions', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.permissions.sort(), ['activeTab', 'scripting']);
  for (const key of ['host_permissions', 'optional_host_permissions', 'background', 'web_accessible_resources']) {
    assert.ok(!(key in manifest));
  }
  await readFile(path.join(root, manifest.action.default_popup));
  await readFile(path.join(root, manifest.icons['128']));
});
