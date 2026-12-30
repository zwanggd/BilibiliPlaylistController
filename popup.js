document.addEventListener('DOMContentLoaded', async () => {
  const button = document.getElementById('permissionBtn');
  const description = document.querySelector('.description');
  const setStatus = (label, detail, disabled = false) => {
    button.textContent = label;
    button.disabled = disabled;
    description.textContent = detail;
  };
  const showActive = () => setStatus('已启用', '当前播放列表已启用。', true);

  document.getElementById('donateBtn').addEventListener('click', () => {
    document.getElementById('qrContainer').classList.toggle('show');
  });

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url ? new URL(tab.url) : null;
    const pathname = url?.pathname.replace(/^\/[a-z]{2}(?:-[A-Za-z]{2,4})?\//, '/');
    const supportedPath = pathname && (/^\/video\/(?:BV[A-Za-z0-9]{10}|av\d+)\/?$/.test(pathname)
      || /^\/list\/[\w-]+\/?$/.test(pathname));
    if (tab?.id == null || url?.origin !== 'https://www.bilibili.com' || !supportedPath) {
      setStatus('不可用', '当前标签页不是 B 站视频或播单页。', true);
      return;
    }

    const run = async injection => (await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      ...injection
    }))[0]?.result;

    button.addEventListener('click', async () => {
      setStatus('正在启用…', '正在检查播放列表。', true);
      try {
        await run({ files: ['content.js'] });
        const ready = await run({ func: () => window.bilibiliPlaylistController?.activate() });
        if (ready) showActive();
        else setStatus('重试', '未找到完整且可用的播放列表。');
      } catch {
        setStatus('重试', '无法启用。页面可能已切换或禁止访问。');
      }
    });

    try {
      if (await run({ func: () => window.bilibiliPlaylistController?.isActive() })) {
        showActive();
        return;
      }
    } catch {
      // A status check can race with navigation. The enable action can retry.
    }
    setStatus('启用', '当前页尚未启用。');
  } catch {
    setStatus('不可用', '无法读取当前标签页。', true);
  }
});
