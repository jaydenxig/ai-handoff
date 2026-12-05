// 后台不能直接碰剪贴板，借这个看不见的页面复制
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'offscreen-copy') return false;
  const ta = document.getElementById('t');
  ta.value = msg.text || '';
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {}
  sendResponse({ ok });
  return false;
});
