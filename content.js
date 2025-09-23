
if (window.bilibiliPlaylistManagerInjected) {
  console.log('Bilibili Playlist Manager: Script already injected. Exiting.');
} else {
  window.bilibiliPlaylistManagerInjected = true;
  console.log('Bilibili Playlist Manager: Script injected for the first time.');

  class BilibiliPlaylistManager {
    constructor() {
      this.internalPlaylist = null;
      this.originalInternalOrder = null;
      this.buttonsAdded = false;
      this.init();
    }

    init() {
      // 1. Get the playlist data using the background script method
      chrome.runtime.sendMessage({ action: "getBilibiliPlaylist" }, (response) => {
        if (response && response.success) {
          this.setup(response.data);
        } else {
          console.error('[插件大脑] 获取播放列表失败:', response?.error);
        }
      });
    }

    setup(playlistData) {
      console.log(`[插件大脑] 已拿到播放列表，共 ${playlistData.length} 个视频。`);
      this.internalPlaylist = playlistData;
      this.originalInternalOrder = JSON.parse(JSON.stringify(playlistData));
      
      this.waitForHeaderAndAddButtons();
      this.injectPlayerHandler(); // Inject the "arm"
      this.listenForRequests(); // Listen for requests from the "arm"
    }

    // This function injects our interceptor script
    injectPlayerHandler() {
        const script = document.createElement('script');
        script.src = chrome.runtime.getURL('playerHandler.js');
        (document.head || document.documentElement).appendChild(script);
        script.onload = () => script.remove();
        console.log('[插件大脑] 已注入 playerHandler.js 作为手臂。');
    }

    // This function listens for messages from playerHandler.js
    listenForRequests() {
      window.addEventListener('BiliGetNextVideo', (e) => {
        const { currentBvid, direction } = e.detail;
        console.log(`[插件大脑] 手臂请求: 从 ${currentBvid} 播放 ${direction === 'next' ? '下一个' : '上一个'}`);
        
        const currentIndex = this.internalPlaylist.findIndex(v => v.bvid === currentBvid);
        let nextIndex = -1;

        if (direction === 'next' && currentIndex < this.internalPlaylist.length - 1) {
          nextIndex = currentIndex + 1;
        } else if (direction === 'prev' && currentIndex > 0) {
          nextIndex = currentIndex - 1;
        }

        if (nextIndex !== -1) {
          const nextVideo = this.internalPlaylist[nextIndex];
          // Send the correct BVID back to the arm
          const responseEvent = new CustomEvent('BiliNextVideoResponse', { detail: { bvid: nextVideo.bvid } });
          window.dispatchEvent(responseEvent);
        } else {
          console.log('[插件大脑] 没有更多视频了。');
        }
      });
    }

    waitForHeaderAndAddButtons() {
        const interval = setInterval(() => {
            const header = document.querySelector('.video-pod__header .header-top .left');
            if (header && !document.querySelector('.playlist-controls')) {
                clearInterval(interval);
                this.addControlButtons();
                // Update the DOM to match the initial playlist order
                this.updateDOMBasedOnData();
            }
        }, 500);
    }

    getPlaylistContainer() {
        return document.querySelector('.video-pod__list') || document.querySelector('.video-section-list');
    }

    getPlaylistItems() {
        return document.querySelectorAll('.video-pod__list .video-pod__item, .video-section-list .video-section-list-item');
    }

    updateDOMBasedOnData() {
        const playlistContainer = this.getPlaylistContainer();
        if (!playlistContainer) {
            console.error('[插件] 找不到播放列表容器，无法更新DOM。');
            return;
        }
        console.log('[插件] 正在根据新的内部数据顺序更新DOM...');
        
        const domItemsMap = new Map();
        this.getPlaylistItems().forEach(item => {
            const bvid = item.getAttribute('data-key');
            if (bvid) domItemsMap.set(bvid, item);
        });

        this.internalPlaylist.forEach(videoData => {
            const domItem = domItemsMap.get(videoData.bvid);
            if (domItem) playlistContainer.appendChild(domItem);
        });
        console.log('[插件] DOM更新完毕。');
    }

    reversePlaylist() {
      if (!this.internalPlaylist) return;
      this.internalPlaylist.reverse();
      this.updateDOMBasedOnData();
      console.log('[插件] 内部播放列表已反转!');
    }

    shufflePlaylist() {
      if (!this.internalPlaylist) return;
      // Fisher-Yates shuffle algorithm
      for (let i = this.internalPlaylist.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.internalPlaylist[i], this.internalPlaylist[j]] = [this.internalPlaylist[j], this.internalPlaylist[i]];
      }
      this.updateDOMBasedOnData();
      console.log('[插件] 内部播放列表已随机化!');
    }

    resetPlaylist() {
      if (!this.internalPlaylist || !this.originalInternalOrder) return;
      // Use splice to modify the original array in place, restoring the backup
      this.internalPlaylist.splice(0, this.internalPlaylist.length, ...this.originalInternalOrder);
      this.updateDOMBasedOnData();
      console.log('[插件] 内部播放列表已重置!');
    }
    
    // --- UI and Button Creation Functions ---
    addControlButtons() {
        const header = document.querySelector('.video-pod__header .header-top .left');
        if (!header || document.querySelector('.playlist-controls')) return;

        const controlsContainer = document.createElement('div');
        controlsContainer.className = 'playlist-controls';
        controlsContainer.style.cssText = 'display: inline-flex; align-items: center; margin-left: 12px; gap: 8px;';

        const reverseBtn = this.createControlButton('reverseBtn', '倒序', this.reversePlaylist.bind(this));
        controlsContainer.appendChild(reverseBtn);

        const shuffleBtn = this.createControlButton('shuffleBtn', '随机', this.shufflePlaylist.bind(this));
        controlsContainer.appendChild(shuffleBtn);

        const resetBtn = this.createControlButton('resetBtn', '重置', this.resetPlaylist.bind(this));
        controlsContainer.appendChild(resetBtn);

        header.appendChild(controlsContainer);
        this.buttonsAdded = true;
    }

    createControlButton(id, text, action) {
        const button = document.createElement('div');
        button.className = 'view-mode';
        button.innerHTML = `<svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" style="width: 20px; height: 20px;">${this.getIconSvg(id)}</svg><span style="margin-left: 3px;">${text}</span>`;
        button.style.cssText = `display: inline-flex; align-items: center; cursor: pointer; color: #61666d; font-size: 11px; padding: 0 6px; height: 22px;`;
        button.addEventListener('mouseover', () => button.style.color = '#00a1d6');
        button.addEventListener('mouseout', () => button.style.color = '#61666d');
        button.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            action();
        });
        return button;
    }

    getIconSvg(buttonId) {
        const icons = {
            reverseBtn: '<path fill="currentColor" d="M7 7h10v3l5-4-5-4v3H5v6h2V7zm10 10H7v-3l-5 4 5 4v-3h12v-6h-2v4z"/>',
            shuffleBtn: '<path fill="currentColor" d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/>',
            resetBtn: '<path fill="currentColor" d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/>'
        };
        return icons[buttonId] || '';
    }
  }

  // Initialize the manager
  new BilibiliPlaylistManager();
}