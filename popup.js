/* 读取 storage 里的统计信息并填充到 popup */

(async () => {
  try {
    const data = await chrome.storage.local.get(['totalSaved', 'lastNote', 'lastSaved']);
    const total = data.totalSaved || 0;
    const last  = data.lastSaved || 0;
    const note  = data.lastNote || '';

    document.getElementById('total').textContent = total;
    document.getElementById('last').textContent  = last ? `${last} 张` : '—';

    if (note) {
      const wrap = document.getElementById('lastLinkWrap');
      const a = document.getElementById('lastLink');
      a.href = note;
      a.textContent = note;
      wrap.style.display = '';
    }
  } catch (e) {
    console.warn('popup load failed', e);
  }
})();
