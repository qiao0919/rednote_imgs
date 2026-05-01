/**
 * 小红薯图集收藏夹 - background service worker
 *
 * 协议：
 *   {type: 'RNC_SAVE', dataUrl, filename}  -> 把 data URL 保存到 filename
 *   {type: 'RNC_STATS', saved, noteUrl}    -> 累加统计
 */

const downloadDataUrl = (dataUrl, filename) => {
  return new Promise((resolve) => {
    try {
      chrome.downloads.download(
        {
          url: dataUrl,
          filename,
          conflictAction: 'uniquify',
          saveAs: false
        },
        (downloadId) => {
          const err = chrome.runtime.lastError;
          if (err || !downloadId) {
            resolve({ ok: false, error: (err && err.message) || 'no download id' });
          } else {
            resolve({ ok: true, downloadId });
          }
        }
      );
    } catch (e) {
      resolve({ ok: false, error: (e && e.message) || String(e) });
    }
  });
};

const recordStats = async (saved, noteUrl) => {
  try {
    const data = await chrome.storage.local.get(['totalSaved']);
    const totalSaved = (data.totalSaved || 0) + (saved || 0);
    await chrome.storage.local.set({
      totalSaved,
      lastNote: noteUrl || '',
      lastSaved: saved || 0,
      lastTime: Date.now()
    });
  } catch (_) { /* ignore */ }
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'RNC_SAVE') {
    if (!msg.dataUrl || !msg.filename) {
      sendResponse({ ok: false, error: 'missing dataUrl or filename' });
      return; // 同步回，已经回复
    }
    downloadDataUrl(msg.dataUrl, msg.filename).then(
      (r) => { try { sendResponse(r); } catch (_) {} },
      (e) => {
        try { sendResponse({ ok: false, error: (e && e.message) || String(e) }); } catch (_) {}
      }
    );
    return true; // 异步回复
  }

  if (msg.type === 'RNC_STATS') {
    recordStats(msg.saved, msg.noteUrl).then(
      () => { try { sendResponse({ ok: true }); } catch (_) {} },
      () => { try { sendResponse({ ok: false }); } catch (_) {} }
    );
    return true;
  }

  // 未知 type 不接管
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ totalSaved: 0 });
});
