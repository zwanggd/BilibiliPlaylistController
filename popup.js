// popup.js (Final Perfected Version)

document.addEventListener('DOMContentLoaded', async function() {
  // --- Get elements from your HTML structure ---
  const permissionBtn = document.getElementById('permissionBtn');
  const donateBtn = document.getElementById('donateBtn');
  const qrContainer = document.getElementById('qrContainer');
  const descriptionElement = document.querySelector('.description');

  // --- Donation Button Logic (No changes) ---
  donateBtn.addEventListener('click', () => {
    qrContainer.classList.toggle('show');
  });

  // --- Finalized Permission and Injection Logic ---

  const bilibili_permissions = {
    origins: ['*://*.bilibili.com/*']
  };

  // Get the current active tab to check its status
  let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  // 1. Initial Setup: Check if we are on the right page and set the button state.
  if (!tab || !tab.url || !tab.url.includes('bilibili.com/video/')) {
    permissionBtn.disabled = true;
    permissionBtn.textContent = '❌ 不可用';
    descriptionElement.innerHTML = '请在Bilibili视频播放页<br>打开此面板以启用功能。';
    return; // Stop if not on a valid page
  }

  // ------------------- 新增的检查逻辑 -------------------
  // 检查脚本是否已经被注入
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => window.bilibiliPlaylistManagerInjected, // 这个函数会在页面上执行
  });

  // executeScript 返回一个数组，我们取第一个结果
  if (results && results[0] && results[0].result === true) {
    // 如果脚本已注入，直接显示成功状态
    permissionBtn.disabled = true;
    permissionBtn.textContent = '✅ 已启用';
    descriptionElement.innerHTML = '功能已在当前页面生效。<br>请在视频标题旁查看控制按钮。';
    return; // 结束逻辑，不再添加点击事件
  }
  // ------------------- 检查逻辑结束 -------------------

  // 如果脚本未注入，则设置按钮为可点击状态
  permissionBtn.disabled = false;
  permissionBtn.textContent = '点击此按钮以授权/启动注入';


  // 2. Add a SINGLE click listener to the button. This handles ALL cases.
  permissionBtn.addEventListener('click', async () => {
    permissionBtn.disabled = true; // Disable button during operation

    try {
      // First, check if we already have permission.
      const hasPermission = await chrome.permissions.contains(bilibili_permissions);

      if (hasPermission) {
        // If we already have it, just inject the script.
        permissionBtn.textContent = '注入中...';
        await injectContentScript(tab.id);
      } else {
        // If we don't have it, request it first.
        permissionBtn.textContent = '请求授权...';
        const granted = await chrome.permissions.request(bilibili_permissions);
        if (granted) {
          // If permission is granted, then inject the script.
          permissionBtn.textContent = '注入中...';
          await injectContentScript(tab.id);
        } else {
          // If permission is denied, re-enable the button and show an error.
          permissionBtn.disabled = false;
          permissionBtn.textContent = '⚠️ 授权失败';
          descriptionElement.textContent = '您拒绝了授权，功能无法启用。';
        }
      }
    } catch (e) {
      console.error('Operation failed:', e);
      permissionBtn.disabled = false;
      permissionBtn.textContent = '❌ 发生错误';
      descriptionElement.textContent = '操作失败，请刷新页面重试。';
    }
  });

  // Helper function to inject the content script
  async function injectContentScript(tabId) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ['content.js']
      });
      permissionBtn.textContent = '✅ 已启用';
      descriptionElement.innerHTML = '功能已成功注入！<br>请在视频标题旁查看控制按钮。';
    } catch (e) {
      console.error('Script injection failed:', e);
      // Re-enable the button if injection fails so the user can try again.
      permissionBtn.disabled = false;
      permissionBtn.textContent = '❌ 注入失败';
      descriptionElement.innerHTML = '脚本注入失败。<br>请刷新页面后重试。';
    }
  }
});