// playerHandler.js - Final Robust Version

if (window.playerHandlerInjected) {
    console.log('[PlayerHandler Arm] Already injected.');
  } else {
    window.playerHandlerInjected = true;
    console.log('[PlayerHandler Arm] Injecting...');
  
    /**
     * This is the core function that communicates with our content script "brain".
     * It now uses a robust, multi-layered approach to get the current video ID.
     * @param {'next' | 'prev'} direction - The desired navigation direction.
     */
    function handleNavigation(direction) {
      let currentBvid = null;
  
      // --- NEW: Robust BVID Detection with Fallbacks ---
      // Method 1: Get from URL (Most Reliable)
      try {
          const urlMatch = window.location.href.match(/video\/(BV[a-zA-Z0-9]+)/);
          if (urlMatch && urlMatch[1]) {
              currentBvid = urlMatch[1];
          }
      } catch(e) { console.error('[插件手臂] 从URL获取BVID时出错:', e); }
  
      // Method 2: Fallback to player API if URL fails
      if (!currentBvid) {
          try {
              const mediaInfo = window.player?.getMediaInfo();
              if (mediaInfo?.bvid) {
                  currentBvid = mediaInfo.bvid;
              }
          } catch(e) { console.error('[插件手臂] 从player API获取BVID时出错:', e); }
      }
  
      // Method 3: Fallback to active DOM element if API also fails
      if (!currentBvid) {
          try {
              const activeItem = document.querySelector(".video-pod__item[data-scrolled='true'], .video-pod__item.active, .video-section-list-item.active");
              if (activeItem?.dataset?.key) {
                   currentBvid = activeItem.dataset.key;
              }
          } catch(e) { console.error('[插件手臂] 从DOM获取BVID时出错:', e); }
      }
      // --- End of New Logic ---
  
      if (!currentBvid) {
        console.error('[插件手臂] 致命错误：无法通过任何方式获取当前视频的BVID。导航失败。');
        return;
      }
      
      console.log(`[插件手臂] 成功获取到当前 BVID: ${currentBvid}`);
  
      // 1. Listen for the response from the "brain" (content.js)
      window.addEventListener('BiliNextVideoResponse', (e) => {
        const { bvid: nextBvid } = e.detail;
        if (nextBvid) {
          console.log(`[插件手臂] 大脑回应: 播放 ${nextBvid}。正在调用 player.reload...`);
          // Use the official API to load the video, without touching history
          if (window.player && typeof window.player.reload === 'function') {
              window.player.reload({ bvid: nextBvid });
          } else {
              console.error('[插件手臂] window.player.reload 不可用!');
          }
        }
      }, { once: true }); // Use { once: true } to ensure this listener only runs once per request
  
      // 2. Dispatch an event to ask the "brain" for the correct next video
      console.log('[插件手臂] 正在向大脑请求下一个视频...');
      const requestEvent = new CustomEvent('BiliGetNextVideo', {
        detail: { currentBvid, direction }
      });
      window.dispatchEvent(requestEvent);
    }
  
    // --- [后面的 overridePlayerNavigation 和 initialize 函数保持不变] ---
    function overridePlayerNavigation() {
      if (!window.player) return;
  
      // Override player's internal methods
      window.player.next = () => { handleNavigation('next'); return false; };
      window.player.prev = () => { handleNavigation('prev'); return false; };
  
      // Override player's UI button clicks
      const prevButton = document.querySelector('.bpx-player-ctrl-prev');
      const nextButton = document.querySelector('.bpx-player-ctrl-next');
      if (prevButton && !prevButton.dataset.handlerAttached) {
        prevButton.dataset.handlerAttached = 'true';
        prevButton.onclick = (e) => { e.preventDefault(); e.stopPropagation(); handleNavigation('prev'); };
      }
      if (nextButton && !nextButton.dataset.handlerAttached) {
        nextButton.dataset.handlerAttached = 'true';
        nextButton.onclick = (e) => { e.preventDefault(); e.stopPropagation(); handleNavigation('next'); };
      }
      
      // Override video ended event for autoplay
      const videoElement = document.querySelector("video");
      if (videoElement && !videoElement.dataset.endedHandlerAttached) {
        videoElement.dataset.endedHandlerAttached = 'true';
        videoElement.removeEventListener("ended", window.biliAutoplayHandler);
        window.biliAutoplayHandler = () => handleNavigation('next');
        videoElement.addEventListener("ended", window.biliAutoplayHandler);
      }
    }
  
    // Continuously check for the player and apply overrides
    setInterval(overridePlayerNavigation, 1000);
    console.log('[插件手臂] 导航拦截器已启动。');
  }