const $ = (id) => document.getElementById(id);
const send = (msg) => new Promise((r) => chrome.runtime.sendMessage(msg, (res) => (void chrome.runtime.lastError, r(res))));

const L = {
  zh: {
    title: '交接单', on: '已连上', off: '没在运行', auto: '新对话自动带上', autoDesc: '发第一句话时接在后面一起发',
    copy: '复制开场包', copied: '已复制，去粘贴吧', open: '打开档案柜',
    offline: '本机的交接单服务没在运行。打开终端运行 <code>handoff start</code>，或重新运行安装命令。',
    hotkey: (k) => `在桌面软件里：按 ${k} 复制开场包`,
  },
  en: {
    title: 'Handoff', on: 'Connected', off: 'Not running', auto: 'Bring into new chats', autoDesc: 'Attached to your first message',
    copy: 'Copy context', copied: 'Copied — paste it', open: 'Open Handoff',
    offline: 'The local Handoff service is not running. Run <code>handoff start</code> in a terminal, or run the installer again.',
    hotkey: (k) => `In desktop apps: press ${k} to copy the context`,
  },
};

async function init() {
  const s = await send({ type: 'hello' });
  const t = L[s?.lang === 'en' ? 'en' : 'zh'];
  $('title').textContent = t.title;
  $('autoLabel').textContent = t.auto;
  $('autoDesc').textContent = t.autoDesc;
  $('copy').textContent = t.copy;
  $('open').textContent = t.open;
  $('status').textContent = s?.online ? t.on : t.off;
  $('status').classList.toggle('on', !!s?.online);
  $('auto').checked = s?.autoInject !== false;
  $('auto').disabled = !s?.online;
  if (!s?.online) {
    $('offline').hidden = false;
    $('offline').innerHTML = t.offline;
  }
  chrome.commands.getAll((cmds) => {
    const c = cmds.find((x) => x.name === 'copy-context');
    const key = c?.shortcut ? `<kbd>${c.shortcut}</kbd>` : '—';
    $('hotkey').innerHTML = t.hotkey(key);
  });
  $('auto').addEventListener('change', async (e) => {
    await send({ type: 'setConfig', patch: { autoInject: e.target.checked } });
  });
  $('copy').addEventListener('click', async () => {
    const r = await send({ type: 'copyContext' });
    $('copy').textContent = r?.ok ? t.copied : t.copy;
    setTimeout(() => ($('copy').textContent = t.copy), 1800);
  });
  $('open').addEventListener('click', () => {
    send({ type: 'openApp' });
    window.close();
  });
}
init();
