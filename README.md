# Bilibili Playlist Controller / 哔哩哔哩合集播放控制

[Chrome Web Store](https://chromewebstore.google.com/detail/daboeggiphdhiiacmbkbmacfehomkhom) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/giopnhjlmcholpmjbcdcmpndifgefich) · [反馈 / Issues](https://github.com/zwanggd/BilibiliPlaylistController/issues)

## 中文

为 B 站网页端合集和独立播单提供倒序、随机、重置，以及上一集和下一集。

1. 打开合集中的任意视频，或进入 B 站的独立播单播放页。
2. 点击浏览器工具栏里的扩展图标，再点击「启用」。
3. 在右侧合集标题下选择排序方式。要按新顺序连播，在 B 站播放器里选择「自动切集」。

随机顺序从当前视频开始，其余条目各播放一次。合集内仍按 B 站原顺序播放各分 P，到最后一 P 才切换到自定义顺序里的下一条。独立播单需加载完整才可启用。排序仅在当前标签页有效；扩展不收集数据，播单分页由 B 站原页面处理。

## English

Reverse, shuffle, or reset a Bilibili collection or standalone playlist and move between videos.

1. Open a video in a collection or open a standalone playlist player.
2. Open the extension from the browser toolbar and choose **Enable**.
3. Find the controls under the collection title. Keep Bilibili's automatic episode switching enabled to play the reordered list continuously.

Shuffle starts from the playing video and visits each remaining entry once. Parts play in their original order within each video. A standalone playlist must load completely before it can be reordered. Changes stay in the current tab, and pagination uses Bilibili's own page. The extension does not collect data.

## Development

```sh
npm ci
npm test
npx playwright-core install chromium
npm run test:extension
npm run test:live
```

`npm test` runs against locally installed Chrome and Edge. Set `BPC_TEST_BROWSERS=chrome` or `BPC_TEST_BROWSERS=msedge` to run one browser. `test:extension` loads the real manifest and popup in a temporary Chromium profile. `test:live` runs the content script on public Bilibili pages without signing in; optionally set `BPC_LIVE_BROWSER=chrome` or `BPC_LIVE_BROWSER=msedge`. See [TESTING.md](TESTING.md) for the live-site checklist.

### Contact / 联系方式

[Personal website / 个人主页](https://zwanggd.github.io/personal-website/) · [Email](mailto:wang306257598@gmail.com)
