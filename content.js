// Helper function for debouncing - move to top
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Global state for manual activation
let isActivated = false;
let activationButton = null;

// Check if we're on a valid Bilibili page
function isValidBilibiliPage() {
    return window.location.hostname.includes('bilibili.com') && 
           window.location.pathname.includes('/video/');
}

// Check if there's a playlist on current page
function hasPlaylist() {
    return document.querySelector('.video-pod__list') || 
           document.querySelector('.video-section-list');
}

// Create activation button
function createActivationButton() {
    if (activationButton || !isValidBilibiliPage() || !hasPlaylist()) return;

    // Wait for a good place to put the button - prioritize playlist header
    const targetArea = document.querySelector('.video-pod__header .header-top .left') ||
                      document.querySelector('.video-pod__header .header-top') ||
                      document.querySelector('.video-pod__header');
    
    if (!targetArea) {
        console.log('[PlaylistManager] No suitable place for activation button found yet');
        return;
    }

    activationButton = document.createElement('div');
    activationButton.className = 'playlist-activation-btn';
    activationButton.style.cssText = `
        display: inline-flex;
        align-items: center;
        margin-left: 12px;
        padding: 4px 12px;
        background: linear-gradient(135deg, #00a1d6, #0084c7);
        color: white;
        border-radius: 16px;
        font-size: 12px;
        cursor: pointer;
        transition: all 0.3s ease;
        user-select: none;
        box-shadow: 0 2px 4px rgba(0,161,214,0.3);
    `;
    
    activationButton.innerHTML = `
        <svg style="width: 14px; height: 14px; margin-right: 4px;" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
        </svg>
        启用播放列表控制
    `;

    // Hover effects
    activationButton.addEventListener('mouseenter', () => {
        activationButton.style.transform = 'translateY(-1px)';
        activationButton.style.boxShadow = '0 4px 8px rgba(0,161,214,0.4)';
    });
    
    activationButton.addEventListener('mouseleave', () => {
        activationButton.style.transform = 'translateY(0)';
        activationButton.style.boxShadow = '0 2px 4px rgba(0,161,214,0.3)';
    });

    // Click handler
    activationButton.addEventListener('click', activateExtension);

    // Insert the button in the most appropriate place
    if (targetArea.classList.contains('left')) {
        // If it's the .left container, append directly
        targetArea.appendChild(activationButton);
    } else if (targetArea.querySelector('.left')) {
        // If it contains a .left element, append to that
        targetArea.querySelector('.left').appendChild(activationButton);
    } else {
        // Otherwise append to the target area itself
        targetArea.appendChild(activationButton);
    }

    console.log('[PlaylistManager] Activation button created');
}

// Activate the extension
async function activateExtension() {
    try {
        if (isActivated) {
            console.log('[PlaylistManager] Already activated');
            return;
        }

        // Update button to show loading state
        if (activationButton) {
            activationButton.innerHTML = `
                <svg style="width: 14px; height: 14px; margin-right: 4px; animation: spin 1s linear infinite;" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12,4V2A10,10 0 0,0 2,12H4A8,8 0 0,1 12,4Z" />
                </svg>
                激活中...
            `;
            activationButton.style.pointerEvents = 'none';
        }

        console.log('[PlaylistManager] Activating extension...');
        
        // Initialize the playlist manager
        if (!window.playlistManager) {
            window.playlistManager = new BilibiliPlaylistManager();
        }
        
        // Manually activate the playlist manager
        window.playlistManager.activate();

        isActivated = true;

        // Update button to show activated state
        if (activationButton) {
            activationButton.innerHTML = `
                <svg style="width: 14px; height: 14px; margin-right: 4px;" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                </svg>
                已启用
            `;
            activationButton.style.background = '#52c41a';
            activationButton.style.pointerEvents = 'none';
        }

        console.log('[PlaylistManager] Extension activated successfully');

    } catch (error) {
        console.error('[PlaylistManager] Activation failed:', error);
        
        // Show error and reset button
        if (activationButton) {
            activationButton.innerHTML = `
                <svg style="width: 14px; height: 14px; margin-right: 4px;" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                </svg>
                激活失败，点击重试
            `;
            activationButton.style.background = '#ff4d4f';
            activationButton.style.pointerEvents = 'auto';
        }
    }
}

// Enhanced DOM ready detection
function whenDOMReady(callback) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', callback);
    } else {
        callback();
    }
}

class BilibiliPlaylistManager {
  constructor() {
    this.originalOrder = [];
    this.buttonsAdded = false;
    // Don't auto-init, wait for manual activation
    console.log('[PlaylistManager] Instance created, waiting for manual initialization');
  }

  // Manual initialization method
  activate() {
    if (this.buttonsAdded) {
      console.log('[PlaylistManager] Already activated');
      return;
    }
    console.log('[PlaylistManager] Starting manual activation...');
    this.init();
  }

  init() {
    console.log('[PlaylistManager] Starting initialization...');
    
    // Create separate observers for playlist and header
    this.playlistObserver = new MutationObserver((mutations) => {
      const playlist = document.querySelector('.video-pod__list');
      if (playlist && !this.originalOrder.length) {
        console.log('[PlaylistManager] Playlist detected, saving original order');
        this.saveOriginalOrder();
        this.setupVideoNavigation();
      }
    });

    this.headerObserver = new MutationObserver((mutations) => {
      const header = document.querySelector('.video-pod__header .header-top .left');
      if (header && !document.querySelector('.playlist-controls')) {
        console.log('[PlaylistManager] Header detected, adding control buttons');
        this.addControlButtons();
      }
    });

    // Wait a bit for page to stabilize before observing
    setTimeout(() => {
      // Observe only specific parts of the DOM
      const playlistContainer = document.querySelector('.video-pod');
      if (playlistContainer) {
          console.log('[PlaylistManager] Setting up playlist observer');
          this.playlistObserver.observe(playlistContainer, {
              childList: true,
              subtree: true
          });
      }

      const headerContainer = document.querySelector('.video-pod__header');
      if (headerContainer) {
          console.log('[PlaylistManager] Setting up header observer');
          this.headerObserver.observe(headerContainer, {
              childList: true,
              subtree: true
          });
      }
    }, 200);

    const self = this;
    let attempts = 0;
    const maxAttempts = 15; // Increase max attempts
    
    const intervalId = setInterval(() => {
        attempts++;
        const playlist = document.querySelector('.video-pod__list');
        const header = document.querySelector('.video-pod__header .header-top .left');

        if (playlist && !self.originalOrder.length) {
            console.log('[PlaylistManager] Found playlist, saving order');
            self.saveOriginalOrder();
            self.setupVideoNavigation();
        }

        if (header && !document.querySelector('.playlist-controls')) {
            console.log('[PlaylistManager] Found header, adding buttons');
            self.addControlButtons();
        }

        if ((self.originalOrder.length && self.buttonsAdded) || attempts >= maxAttempts) {
            console.log(`[PlaylistManager] Setup complete or max attempts reached (${attempts}/${maxAttempts})`);
            clearInterval(intervalId);
        }
    }, 1000);

    this.startMonitoring();
  }

  startMonitoring() {
    this.domObserver = new MutationObserver((mutations) => {
        const header = document.querySelector('.video-pod__header .header-top .left');
        if (header && !document.querySelector('.playlist-controls')) {
            console.log('[PlaylistManager] 检测到header变化，补充按钮');
            this.addControlButtons();
        }
    });
    

    this.domObserver.observe(document.body, {
        childList: true,
        subtree: true
    });
  }

  setupVideoNavigation() {
    // Inject the external script file
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('playerHandler.js');
    script.type = 'text/javascript';
    (document.head || document.documentElement).appendChild(script);
    script.onload = () => script.remove();
  }

  shouldShowControls() {
    // Check for the header-bottom element which only exists in video lists
    const headerBottom = document.querySelector('.video-pod__header .header-bottom');
    
    // If header-bottom exists, it's a video list (not a video selection)
    return !!headerBottom;
  }

  addControlButtons() {
    const header = document.querySelector('.video-pod__header .header-top .left');
    if (!header || this.buttonsAdded) return;

    // Check if we should show controls
    if (!this.shouldShowControls()) {
      console.log("Video selection detected, not showing playlist controls");
      return;
    }

    // Create container for our buttons
    const controlsContainer = document.createElement('div');
    controlsContainer.className = 'playlist-controls';
    controlsContainer.style.cssText = 'display: inline-flex; align-items: center; margin-left: 12px; gap: 8px;';

    // Add reverse button
    const reverseBtn = this.createControlButton('reverseBtn', '倒序', this.reversePlaylist.bind(this));
    controlsContainer.appendChild(reverseBtn);

    // Add shuffle button
    const shuffleBtn = this.createControlButton('shuffleBtn', '随机', this.shufflePlaylist.bind(this));
    controlsContainer.appendChild(shuffleBtn);

    // Add reset button
    const resetBtn = this.createControlButton('resetBtn', '重置', this.resetPlaylist.bind(this));
    controlsContainer.appendChild(resetBtn);

    // Add the controls to the header
    header.appendChild(controlsContainer);
    this.buttonsAdded = true;
  }

  createControlButton(id, text, action) {
    const button = document.createElement('div');
    button.className = 'view-mode';
    button.setAttribute('data-v-db178646', '');
    button.innerHTML = `
      <svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" style="width: 20px; height: 20px;">
        ${this.getIconSvg(id)}
      </svg>
      <span style="margin-left: 3px;">${text}</span>
    `;

    button.style.cssText = `
      display: inline-flex;
      align-items: center;
      cursor: pointer;
      color: #61666d;
      font-size: 11px;
      padding: 0 6px;
      height: 22px;
    `;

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

  saveOriginalOrder() {
    const items = this.getPlaylistItems();
    this.originalOrder = Array.from(items).map(item => {
      const clone = item.cloneNode(true);
      // Store all important attributes based on playlist type
      const type = this.getPlaylistType();
      
      if (type === 'pod') {
        ['data-key', 'data-scrolled', 'class', 'style'].forEach(attr => {
          if (item.hasAttribute(attr)) {
            clone.setAttribute(attr, item.getAttribute(attr));
          }
        });
      } else if (type === 'section') {
        ['data-key', 'class', 'style', 'data-active'].forEach(attr => {
          if (item.hasAttribute(attr)) {
            clone.setAttribute(attr, item.getAttribute(attr));
          }
        });
      } else {
        // For unknown types, copy all attributes
        Array.from(item.attributes).forEach(attr => {
          clone.setAttribute(attr.name, attr.value);
        });
      }
      
      return clone;
    });
  }

  getPlaylistType() {
    const videoPodList = document.querySelector('.video-pod__list');
    const videoSectionList = document.querySelector('.video-section-list');
    
    if (videoPodList && videoPodList.children.length > 0) {
      return 'pod';
    } else if (videoSectionList && videoSectionList.children.length > 0) {
      return 'section';
    } else {
      // Check for any other list container within video-pod
      const anyList = document.querySelector('.video-pod [class*="list"]');
      return anyList ? 'unknown' : null;
    }
  }

  getPlaylist() {
    const type = this.getPlaylistType();
    if (type === 'pod') {
      return document.querySelector('.video-pod__list');
    } else if (type === 'section') {
      return document.querySelector('.video-section-list');
    } else {
      return document.querySelector('.video-pod [class*="list"]');
    }
  }

  getPlaylistItems() {
    const type = this.getPlaylistType();
    if (type === 'pod') {
      return document.querySelectorAll('.video-pod__list .video-pod__item');
    } else if (type === 'section') {
      return document.querySelectorAll('.video-section-list .video-section-list-item');
    } else {
      return document.querySelectorAll('.video-pod [class*="item"]');
    }
  }

  getActiveItem() {
    const type = this.getPlaylistType();
    if (type === 'pod') {
      return document.querySelector('.video-pod__item[data-scrolled="true"]');
    } else if (type === 'section') {
      return document.querySelector('.video-section-list-item.active') || 
             document.querySelector('.video-section-list-item[data-active="true"]');
    } else {
      // Try all possible active indicators
      return document.querySelector('.video-pod [class*="item"][data-scrolled="true"]') ||
             document.querySelector('.video-pod [class*="item"].active') ||
             document.querySelector('.video-pod [class*="item"][data-active="true"]') ||
             document.querySelector('.video-pod [class*="item"][aria-selected="true"]');
    }
  }

  setActiveItem(item) {
    const type = this.getPlaylistType();
    const items = Array.from(this.getPlaylistItems());
    
    if (type === 'pod') {
      items.forEach(i => i.setAttribute('data-scrolled', i === item ? 'true' : 'false'));
    } else if (type === 'section') {
      items.forEach(i => {
        i.classList.toggle('active', i === item);
        if (i.hasAttribute('data-active')) {
          i.setAttribute('data-active', i === item ? 'true' : 'false');
        }
      });
    } else {
      // Try all possible active indicators
      items.forEach(i => {
        if (i.hasAttribute('data-scrolled')) {
          i.setAttribute('data-scrolled', i === item ? 'true' : 'false');
        }
        i.classList.toggle('active', i === item);
        if (i.hasAttribute('data-active')) {
          i.setAttribute('data-active', i === item ? 'true' : 'false');
        }
        if (i.hasAttribute('aria-selected')) {
          i.setAttribute('aria-selected', i === item ? 'true' : 'false');
        }
      });
    }
  }

  setupClickHandlers(items) {
    const playlistType = this.getPlaylistType();
    
    items.forEach(item => {
      item.style.cursor = 'pointer';
      item.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const videoId = item.getAttribute('data-key');
        if (videoId) {
          // Only update URL for regular playlists, not for video selections
          if (playlistType === 'pod') {
            const newUrl = `https://www.bilibili.com/video/${videoId}`;
            history.replaceState(null, "", newUrl);
          }
          
          if (window.loadNewVideo) {
            await window.loadNewVideo(videoId);
            
            // Update active state
            this.setActiveItem(item);

            // Get the current playlist order
            const currentPlaylist = Array.from(this.getPlaylistItems());
            const currentIndex = currentPlaylist.indexOf(item);
            
            // Set up the next video based on current playlist order
            if (currentIndex !== -1 && currentIndex + 1 < currentPlaylist.length) {
              const nextVideo = currentPlaylist[currentIndex + 1];
              const nextVideoId = nextVideo.getAttribute('data-key');
              
              // Create event with or without URL based on playlist type
              const eventDetail = playlistType === 'pod' 
                ? {
                    nextVideoId: nextVideoId,
                    nextVideoUrl: `https://www.bilibili.com/video/${nextVideoId}`
                  }
                : {
                    nextVideoId: nextVideoId,
                    // Don't include nextVideoUrl for video selections
                  };
              
              document.dispatchEvent(new CustomEvent('updateNextVideo', {
                detail: eventDetail
              }));
            }
            
            // Scroll to the clicked item
            item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
      };
    });
  }

  reversePlaylist() {
    const playlist = this.getPlaylist();
    if (!playlist) return;

    if (window.setPlaylistCustomizing) {
      window.setPlaylistCustomizing(true);
    }

    const items = Array.from(this.getPlaylistItems());
    items.forEach(item => {
      item.setAttribute('data-our-change', 'true');
      item.remove();
    });
    items.reverse().forEach(item => playlist.appendChild(item));

    // Setup click handlers for the reversed items
    this.setupClickHandlers(items);

    if (window.setPlaylistCustomizing) {
      window.setPlaylistCustomizing(false);
    }

    const activeItem = items.find(item => item.getAttribute('data-scrolled') === 'true');
    if (activeItem) {
      activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  shufflePlaylist() {
    const playlist = this.getPlaylist();
    if (!playlist) return;

    if (window.setPlaylistCustomizing) {
      window.setPlaylistCustomizing(true);
    }

    const items = Array.from(this.getPlaylistItems());
    const activeItem = items.find(item => item.getAttribute('data-scrolled') === 'true');
    
    items.forEach(item => {
      item.setAttribute('data-our-change', 'true');
      item.remove();
    });
    
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }

    if (activeItem) {
      const activeIndex = items.indexOf(activeItem);
      if (activeIndex > 0) {
        items.splice(activeIndex, 1);
        items.unshift(activeItem);
      }
    }
    
    items.forEach(item => playlist.appendChild(item));

    // Setup click handlers for the shuffled items
    this.setupClickHandlers(items);

    if (window.setPlaylistCustomizing) {
      window.setPlaylistCustomizing(false);
    }
    
    if (activeItem) {
      activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  resetPlaylist() {
    const playlist = this.getPlaylist();
    if (!playlist) return;

    if (window.setPlaylistCustomizing) {
        window.setPlaylistCustomizing(true);
    }

    // Store current active video ID
    const currentVideoId = this.getActiveItem()?.getAttribute('data-key');

    // Get current items and remove them
    const currentItems = Array.from(this.getPlaylistItems());
    currentItems.forEach(item => item.remove());

    // Create new items from original order while preserving event handlers
    const items = this.originalOrder.map((originalItem, index) => {
        // Find the corresponding current item with the same data-key
        const currentItem = currentItems.find(item => 
            item.getAttribute('data-key') === originalItem.getAttribute('data-key')
        ) || currentItems[index];

        if (currentItem) {
            // Update necessary attributes
            currentItem.setAttribute('data-our-change', 'true');
            
            // Set active state if this is the current video
            if (currentItem.getAttribute('data-key') === currentVideoId) {
                this.setActiveItem(currentItem);
            } else {
                this.setActiveItem(currentItem);
            }

            return currentItem;
        } else {
            // If no current item exists, create a new one
            const newItem = originalItem.cloneNode(true);
            newItem.setAttribute('data-our-change', 'true');
            this.setupClickHandlers([newItem]);
            return newItem;
        }
    });

    // Add items back to playlist
    items.forEach(item => playlist.appendChild(item));

    if (window.setPlaylistCustomizing) {
        window.setPlaylistCustomizing(false);
    }

    const activeItem = this.getActiveItem();
    if (activeItem) {
        activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

// Initialize the activation button system
function initActivationSystem() {
    if (!isValidBilibiliPage()) {
        console.log('[PlaylistManager] Not on valid Bilibili page, skipping');
        return;
    }

    console.log('[PlaylistManager] Setting up activation system...');
    
    // Try to create activation button immediately
    createActivationButton();
    
    // Also set up a periodic check in case the DOM changes
    let attempts = 0;
    const maxAttempts = 10;
    
    const checkInterval = setInterval(() => {
        attempts++;
        
        // Only create button if we have a playlist and no button exists yet
        if (hasPlaylist() && !activationButton) {
            createActivationButton();
        }
        
        if (activationButton || attempts >= maxAttempts) {
            clearInterval(checkInterval);
            console.log(`[PlaylistManager] Activation system setup complete (${attempts}/${maxAttempts})`);
        }
    }, 1000);
}

// Add CSS for spin animation
const style = document.createElement('style');
style.textContent = `
    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }
`;
document.head.appendChild(style);

// Start the activation system when DOM is ready
whenDOMReady(() => {
    setTimeout(initActivationSystem, 500);
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  try {
    // Check if extension is activated
    if (!isActivated || !window.playlistManager) {
      sendResponse({ 
        success: false, 
        error: '扩展未激活，请先点击页面上的"启用播放列表控制"按钮' 
      });
      return true;
    }

    switch (request.action) {
      case 'reverse':
        window.playlistManager.reversePlaylist();
        break;
      case 'shuffle':
        window.playlistManager.shufflePlaylist();
        break;
      case 'reset':
        window.playlistManager.resetPlaylist();
        break;
    }
    sendResponse({ success: true });
  } catch (error) {
    console.error('Error in content script:', error);
    sendResponse({ success: false, error: error.message });
  }
  return true;
});

// Add error handling for video loading
window.loadNewVideo = async function(videoId) {
    try {
        const response = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${videoId}`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        if (data.code === 0 && data.data) {
            const cid = data.data.cid;
            const aid = data.data.aid;
            
            if (window.player) {
                await window.player.reload({
                    bvid: videoId,
                    cid: cid,
                    aid: aid
                });
                return true;
            }
        } else {
            throw new Error(`API error! code: ${data.code}`);
        }
    } catch (error) {
        console.error("Failed to load video:", error);
        // Show user-friendly error message
        const errorMsg = document.createElement('div');
        errorMsg.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 10px 20px;
            background: rgba(255, 0, 0, 0.8);
            color: white;
            border-radius: 4px;
            z-index: 9999;
        `;
        errorMsg.textContent = '视频加载失败，请刷新页面重试 / Video loading failed, please refresh';
        document.body.appendChild(errorMsg);
        setTimeout(() => errorMsg.remove(), 3000);
        return false;
    }
};

// Add cleanup on page unload
window.addEventListener('unload', () => {
    // Clear observers
    if (window.playlistManager) {
        if (window.playlistManager.playlistObserver) window.playlistManager.playlistObserver.disconnect();
        if (window.playlistManager.headerObserver) window.playlistManager.headerObserver.disconnect();    
        if (window.playlistManager.domObserver) window.playlistManager.domObserver.disconnect();
        // Clear intervals
        if (window.playlistManager.setupInterval) {
          clearInterval(window.playlistManager.setupInterval);
        }
    }
}); 