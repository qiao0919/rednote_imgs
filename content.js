/**
 * 小红薯图集收藏夹 - content script
 *
 * 在小红书笔记页注入悬浮按钮：
 *  - 点击后扫描笔记轮播图
 *  - 用页面 fetch() 直接拉到图片字节（绕开 CDN 防盗链）
 *  - 转成 data URL 后交给 background 用 chrome.downloads 保存
 */

(() => {
  const NOTE_URL_REGEX = /xiaohongshu\.com\/(explore|discovery\/item|user\/profile\/[^/]+\/)([0-9a-zA-Z]+)/;

  // —— 工具函数 ————————————————————————————————

  const isNotePage = () => {
    if (NOTE_URL_REGEX.test(location.href)) return true;
    return !!document.querySelector('.note-container, #noteContainer, [class*="noteContainer"]');
  };

  const getNoteUrl = () => {
    const m = location.href.match(NOTE_URL_REGEX);
    if (m) return `https://www.xiaohongshu.com/explore/${m[2]}`;
    const idEl = document.querySelector('[note-id], [data-note-id]');
    if (idEl) {
      const id = idEl.getAttribute('note-id') || idEl.getAttribute('data-note-id');
      return `https://www.xiaohongshu.com/explore/${id}`;
    }
    return location.href.split('?')[0];
  };

  const urlToFilenameStem = (url) => {
    return url
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '')
      .replace(/[\/?&=#:]+/g, '_')
      .replace(/[^\w.\-]+/g, '_')
      .replace(/_+/g, '_');
  };

  const mimeToExt = (mime) => {
    if (!mime) return null;
    const m = mime.toLowerCase();
    if (m.includes('jpeg')) return 'jpg';
    if (m.includes('png'))  return 'png';
    if (m.includes('webp')) return 'webp';
    if (m.includes('gif'))  return 'gif';
    if (m.includes('avif')) return 'avif';
    if (m.includes('heic')) return 'heic';
    if (m.includes('bmp'))  return 'bmp';
    return null;
  };

  const guessExtFromUrl = (url) => {
    try {
      const u = new URL(url, location.href);
      const m = u.pathname.toLowerCase().match(/\.(jpe?g|png|webp|gif|avif|heic|bmp)(?:$|\?)/);
      if (m) return m[1] === 'jpeg' ? 'jpg' : m[1];
    } catch (_) { /* ignore */ }
    return 'jpg';
  };

  /**
   * 升级到原图。腾讯/七牛/阿里云的图像处理参数都剥掉，其他参数保留。
   * 返回 [优先 URL, 原始 URL] 数组，依次尝试。
   */
  const upgradeImageUrl = (url) => {
    if (!url) return [url];
    let upgraded = null;
    try {
      const u = new URL(url, location.href);
      u.pathname = u.pathname.replace(/!.*$/, '');
      const keep = [];
      for (const [k, v] of u.searchParams.entries()) {
        if (/^image(view2|mogr2|view|info)/i.test(k)) continue;
        if (/^x-oss-process/i.test(k)) continue;
        keep.push([k, v]);
      }
      u.search = '';
      keep.forEach(([k, v]) => u.searchParams.append(k, v));
      upgraded = u.toString();
    } catch (_) { /* ignore */ }
    return upgraded && upgraded !== url ? [upgraded, url] : [url];
  };

  const collectNoteImages = () => {
    const urls = new Set();

    const containerSelectors = [
      '.note-container',
      '#noteContainer',
      '[class*="noteContainer"]',
      '.note-content',
      '.note-slider',
      '[class*="noteSlider"]',
      '.swiper-container',
      '[class*="swiperContainer"]'
    ];

    let scope = document;
    for (const sel of containerSelectors) {
      const el = document.querySelector(sel);
      if (el) { scope = el; break; }
    }

    const considerUrl = (raw) => {
      if (!raw) return;
      if (!/^https?:/i.test(raw)) return;
      if (/avatar|emoji|sticker|badge|logo/i.test(raw)) return;
      // 排除前端静态资源（按钮、图标等 UI 素材）
      if (/picasso-static|fe-platform|fe-static|\/static\//i.test(raw)) return;
      urls.add(raw);
    };

    // <img>
    scope.querySelectorAll('img').forEach(img => {
      if (img.naturalWidth && img.naturalWidth > 0 && img.naturalWidth < 200) return;
      considerUrl(img.currentSrc);
      considerUrl(img.src);
      considerUrl(img.dataset && img.dataset.src);
      considerUrl(img.dataset && img.dataset.original);
      // srcset 选最大
      if (img.srcset) {
        const best = img.srcset.split(',')
          .map(s => s.trim().split(/\s+/))
          .filter(p => p[0])
          .sort((a, b) => (parseFloat(b[1]) || 1) - (parseFloat(a[1]) || 1))[0];
        if (best) considerUrl(best[0]);
      }
    });

    // <picture><source srcset="...">
    scope.querySelectorAll('picture source').forEach(s => {
      if (!s.srcset) return;
      const best = s.srcset.split(',')
        .map(t => t.trim().split(/\s+/))
        .filter(p => p[0])
        .sort((a, b) => (parseFloat(b[1]) || 1) - (parseFloat(a[1]) || 1))[0];
      if (best) considerUrl(best[0]);
    });

    // background-image 兜底
    if (urls.size === 0) {
      scope.querySelectorAll('.swiper-slide, [class*="swiper-slide"]').forEach(slide => {
        const bg = getComputedStyle(slide).backgroundImage;
        const m = bg && bg.match(/url\(["']?(https?:[^)"']+)/);
        if (m) considerUrl(m[1]);
      });
    }

    return Array.from(urls);
  };

  // —— 取图（在页面上下文内 fetch，自带正确的 Referer / Cookie） ————

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('FileReader error'));
    r.readAsDataURL(blob);
  });

  /** 下载一张图：先试升级版 URL，失败回退原始 URL。返回 {dataUrl, mime} 或抛错 */
  const fetchImage = async (rawUrl) => {
    const candidates = upgradeImageUrl(rawUrl);
    let lastErr = null;
    for (const url of candidates) {
      try {
        // credentials 必须是 omit：xhscdn 返回 ACAO:*，带 cookie 时浏览器会拒读响应
        const resp = await fetch(url, { credentials: 'omit', mode: 'cors', cache: 'force-cache' });
        if (!resp.ok) { lastErr = new Error(`HTTP ${resp.status}`); continue; }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        const blob = await resp.blob();
        // 校验：必须是图片，且不是个错误小文件
        const okType = ct.startsWith('image/') || blob.type.startsWith('image/');
        if (!okType && blob.size < 1024) {
          lastErr = new Error(`bad content-type: ${ct || blob.type}`);
          continue;
        }
        const mime = blob.type || ct || 'image/jpeg';
        const dataUrl = await blobToDataUrl(blob);
        return { dataUrl, mime, sourceUrl: url, size: blob.size };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('fetch failed');
  };

  // —— UI ————————————————————————————————

  let toastTimer = null;
  const showToast = (msg, type = 'info', sticky = false) => {
    let toast = document.getElementById('rednote-collector-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'rednote-collector-toast';
      document.body.appendChild(toast);
    }
    toast.className = `rnc-toast rnc-toast-${type} rnc-toast-show`;
    toast.textContent = msg;
    clearTimeout(toastTimer);
    if (!sticky) {
      toastTimer = setTimeout(() => toast.classList.remove('rnc-toast-show'), 2400);
    }
  };

  const handleCollect = async (btn) => {
    if (btn.dataset.busy === '1') return;

    if (!isNotePage()) {
      showToast('🌸 请先打开一篇小红书笔记哦～', 'warn');
      return;
    }

    const images = collectNoteImages();
    if (images.length === 0) {
      showToast('🥺 没找到图片，再翻一翻这篇笔记？', 'warn');
      return;
    }

    const noteUrl = getNoteUrl();
    const stem = urlToFilenameStem(noteUrl);
    const total = images.length;
    const padWidth = String(total).length;

    console.log('[小红薯收藏夹] 准备下载', { noteUrl, count: total, images });

    btn.dataset.busy = '1';
    btn.classList.add('rnc-btn-busy');
    showToast(`✨ 找到 ${total} 张图，正在下载～`, 'info', true);

    let saved = 0;
    let failed = 0;
    const errors = [];

    for (let i = 0; i < total; i++) {
      const url = images[i];
      const idx = String(i + 1).padStart(padWidth, '0');
      try {
        const { dataUrl, mime, sourceUrl, size } = await fetchImage(url);
        const ext = mimeToExt(mime) || guessExtFromUrl(sourceUrl) || 'jpg';
        const filename = `rednote_imgs/${stem}_${idx}.${ext}`;
        console.log(`[小红薯收藏夹] (${i + 1}/${total}) ${size}B ${mime} -> ${filename}`);
        const r = await chrome.runtime.sendMessage({
          type: 'RNC_SAVE',
          dataUrl,
          filename
        });
        if (r && r.ok) saved++;
        else { failed++; errors.push((r && r.error) || 'save failed'); }
      } catch (e) {
        failed++;
        errors.push(e.message || String(e));
        console.warn('[小红薯收藏夹] 下载失败', url, e);
      }
      showToast(`💗 已下载 ${saved + failed}/${total}`, 'info', true);
    }

    // 写一笔统计到后台 storage
    try {
      await chrome.runtime.sendMessage({
        type: 'RNC_STATS',
        saved,
        noteUrl
      });
    } catch (_) { /* ignore */ }

    btn.dataset.busy = '0';
    btn.classList.remove('rnc-btn-busy');

    if (failed === 0) {
      showToast(`🎉 已收藏 ${saved} 张图到 rednote_imgs`, 'ok');
    } else if (saved > 0) {
      showToast(`⚠️ 收藏 ${saved}/${total}，${failed} 张失败：${errors[0]}`, 'warn');
    } else {
      showToast(`😢 全部失败：${errors[0] || '未知错误'}`, 'err');
    }
  };

  const injectButton = () => {
    if (document.getElementById('rednote-collector-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'rednote-collector-btn';
    btn.type = 'button';
    btn.title = '一键收藏这篇笔记的全部图片';
    btn.innerHTML = `
      <span class="rnc-btn-emoji">🍓</span>
      <span class="rnc-btn-text">收藏图集</span>
      <span class="rnc-btn-spark">✨</span>
    `;
    btn.addEventListener('click', () => handleCollect(btn));
    document.body.appendChild(btn);
  };

  const updateButtonVisibility = () => {
    const btn = document.getElementById('rednote-collector-btn');
    if (!btn) return;
    btn.style.display = isNotePage() ? '' : 'none';
  };

  // —— 启动 ————————————————————————————————

  const start = () => {
    injectButton();
    updateButtonVisibility();

    let lastHref = location.href;
    const onChange = () => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        updateButtonVisibility();
      }
    };

    const mo = new MutationObserver(() => {
      onChange();
      if (!document.getElementById('rednote-collector-btn')) injectButton();
      updateButtonVisibility();
    });
    mo.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('popstate', onChange);
    window.addEventListener('hashchange', onChange);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
