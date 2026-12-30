const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require('playwright-core');

test('real MV3 manifest loads and the actual extension popup runs', { timeout: 20000 }, async () => {
  const root = path.resolve(__dirname, '..');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`]
  });
  try {
    const [page] = context.pages();
    await page.goto('chrome://extensions/');
    const extension = page.locator('extensions-item').filter({ hasText: '哔哩哔哩合集视频倒序/随机播放' });
    await extension.waitFor({ timeout: 4000 });
    const id = await extension.getAttribute('id');
    assert.match(id, /^[a-p]{32}$/);
    await page.goto(`chrome-extension://${id}/popup.html`);
    await page.getByRole('button', { name: '不可用', exact: true }).waitFor({ timeout: 4000 });
    assert.equal(await page.evaluate(() => chrome.runtime.getManifest().manifest_version), 3);
    assert.match(await page.getByRole('status').innerText(), /当前标签页不是 B 站视频或播单页/);
  } finally {
    await context.close();
  }
});
