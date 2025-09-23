// background.js (v1.1 - Added onInstalled listener for debugging)

// This listener fires when the extension is first installed or updated.
chrome.runtime.onInstalled.addListener(() => {
    console.log("Bilibili Playlist Extension: Background script installed and running.");
  });
  
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "getBilibiliPlaylist") {
      const tabId = sender.tab.id;
  
      if (!tabId) {
        console.error("Could not get tab ID from sender.");
        sendResponse({ success: false, error: "Invalid sender tab ID." });
        return;
      }
  
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        world: 'MAIN',
        func: () => window.__INITIAL_STATE__?.availableVideoList
      }, (injectionResults) => {
        if (chrome.runtime.lastError) {
          console.error("Scripting execution failed: ", chrome.runtime.lastError.message);
          sendResponse({ success: false, error: `Scripting Error: ${chrome.runtime.lastError.message}` });
          return;
        }
        
        const playlistData = injectionResults?.[0]?.result;
        
        if (playlistData && Array.isArray(playlistData) && playlistData.length > 0) {
          sendResponse({ success: true, data: playlistData });
        } else {
          sendResponse({ success: false, error: "Could not find valid playlist data in the main world." });
        }
      });
  
      return true;
    }
  });