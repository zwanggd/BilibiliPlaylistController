# Playback Regression Checklist

## Feedback and scope

| Source | Observed feedback | Test implication |
| --- | --- | --- |
| [Chrome reviews](https://chromewebstore.google.com/detail/daboeggiphdhiiacmbkbmacfehomkhom/reviews) | 5.0 from 10 ratings, no public written reviews shown | No reported defect to prioritize |
| Edge Partner Center | 6 reviews; reported random repeats in 100+ entries, reverse autoplay leaving the collection, skipping the next part, missing video-list support, and an older intermittent playback failure | Test a complete 127-entry permutation, cross-section navigation and safe stopping, multipart boundaries, standalone pagination, and native fallback |
| [Bilibili script discussion](https://www.bilibili.com/video/BV1Q2XRYyETJ/) | Another script's users reported interrupted playback and missing controls from Play All | Test playback completion, duplicate events, and entry from Play All |
| [Bilibili multi-part discussion](https://www.bilibili.com/video/BV1eCE8zgECV/) | Users reported playback skipping parts in some native clients | Don't intercept navigation through multi-part entries |

The Bilibili comments are related scenarios, not bug reports about this extension.

## Automated

The Chrome and Edge suites use fixtures based on live collection and standalone playlist markup. They cover 127 unique entries across four sections, reverse autoplay that cannot hand off to recommendations, real media completion, native P1 -> P2 -> P3 progression, cross-section first-part selection, failed navigation recovery, two-way playlist pagination, and incomplete-list fallback. The Chromium extension smoke test checks that the real unpacked extension loads and the popup runs.

Shuffle keeps the playing entry first and uses Fisher-Yates with Web Crypto and rejection sampling for the remaining entries. Tests exhaust all six permutations for a three-entry tail, check rejection of a biased draw, and verify varied first picks and complete queues using real browser randomness.

The optional `npm run test:live` injects the content script into public Bilibili pages. It exercises natural video completion, the final P of a 68-entry collection with only 35 entries shown in the current section, and standalone playlist pagination. The live playlist reported 209 total entries but exposed 197 playable rows after both pagination ends were reached. The live test checks every playable row, not the raw header count. The unrelated, intermittent playback failure in the old review was not reproduced.

## Live-site check before publishing

Use an unpacked build in both browsers. The published builds do not include the local changes.

1. Open [this four-video collection](https://space.bilibili.com/298737064/lists?sid=6028081) and choose Play All. This entry point was observed to open the standard `/video/` player with the expected collection sidebar. Also enter by opening [an individual video](https://www.bilibili.com/video/BV1Q2XRYyETJ/).
2. Enable the extension and reopen the popup. Check that the control bar is visible once, including with a narrow sidebar, and the popup reports the active collection.
3. Reverse, shuffle, and reset using mouse and keyboard. Verify the active video and playback position stay unchanged during sorting. Verify Next and Previous change the title, URL, and active row together, and the list order remains intact.
4. Start from a middle episode with automatic switching enabled. Let it finish and verify one transition in the reordered list. Repeat at the last reordered episode (no transition), with Pause after playback, and with Loop.
5. Open [the 68-entry, six-section collection](https://www.bilibili.com/video/BV1mEKJzYEuP/). Verify a multipart title reaches P2, then try from its last part and check that the next shuffled entry opens even if it is in another section. A standalone multi-part video without a collection should stay native.
6. Open a [standalone playlist with more than one loaded page](https://www.bilibili.com/list/ml48130444?oid=117339060180858&bvid=BV1gBas6KEjx). Start in the middle and enable. Check that both sides load before the controls appear and that reverse, shuffle, reset, and autoplay work within the same list.
7. Navigate to a different collection, then reload. Confirm no order leaks between collections and a full reload requires manual activation again.
