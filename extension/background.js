// 交接单 · 后台
// 网页里的内容脚本不能直接连本机服务，统一由这里转发。
// 本机服务没开时：开场包用上次缓存的；抓到的交接块先排队，服务回来后补存。

const CORE = 'http://127.0.0.1:17171';
const VERSION = chrome.runtime.getManifest().version;

async function core(path, body, method) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch(CORE + path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

const store = {
  get: (k) => chrome.storage.local.get(k).then((o) => o[k]),
  set: (k, v) => chrome.storage.local.set({ [k]: v }),
};

function browserName() {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Chrome\//.test(ua)) return 'Chrome';
  return 'Browser';
}

let lastPing = 0;
let lastSettings = null;
async function hello(force) {
  if (!force && lastSettings && Date.now() - lastPing < 30000) return lastSettings;
  try {
    const r = await core('/api/ping', { version: VERSION, browser: browserName() });
    lastPing = Date.now();
    lastSettings = {
      online: true,
      autoInject: r.autoInject,
      fallback: r.fallback,
      lang: r.lang,
      profileEmpty: !!r.profileEmpty,
      projectCount: Number(r.projectCount || 0),
    };
    await store.set('settings', lastSettings);
    flushQueue();
  } catch {
    const cached = await store.get('settings');
    const ctx = await store.get('ctx:overview');
    lastSettings = { ...(cached || { autoInject: true, fallback: 'overview', lang: 'zh', profileEmpty: false, projectCount: 0 }), online: false, cached: !!ctx };
    lastPing = Date.now() - 25000; // 离线时 5 秒后再试
  }
  return lastSettings;
}

async function flushQueue() {
  const q = (await store.get('queue')) || [];
  if (!q.length) return;
  const rest = [];
  for (const item of q) {
    try {
      await core('/api/capture', item);
    } catch {
      rest.push(item);
    }
  }
  await store.set('queue', rest);
}

async function getContext(msg) {
  const body = { mode: msg.mode || 'auto', project: msg.project, text: msg.text || '', position: msg.position || 'before', divider: msg.position !== 'after' };
  try {
    const r = await core('/api/context', body);
    if (r.mode === 'overview' || r.mode === 'profile') await store.set(`ctx:${r.mode}:${body.position}`, r);
    if (r.mode === 'overview' && body.position === 'after') await store.set('ctx:overview', true);
    return r;
  } catch {
    const fallback = (await store.get(`ctx:overview:${body.position}`)) || (await store.get(`ctx:profile:${body.position}`));
    return fallback ? { ...fallback, offline: true } : null;
  }
}

async function ensureOffscreen() {
  if (chrome.offscreen.hasDocument && (await chrome.offscreen.hasDocument())) return;
  try {
    await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['CLIPBOARD'], justification: '把开场包复制到剪贴板' });
  } catch (e) {
    if (!String(e.message).includes('single offscreen')) throw e;
  }
}

async function copy(text) {
  await ensureOffscreen();
  const r = await chrome.runtime.sendMessage({ type: 'offscreen-copy', text });
  return !!r?.ok;
}

async function handle(msg) {
  switch (msg?.type) {
    case 'hello':
      return hello(!!msg.force);
    case 'migratePrompt':
      try {
        return await core('/api/migrate-prompt?withLocal=1');
      } catch {
        return null;
      }
    case 'undoProfile':
      try {
        return await core('/api/undo', { name: '__profile__' });
      } catch {
        return null;
      }
    case 'context':
      return getContext(msg);
    case 'match':
      try {
        return await core('/api/match', { text: msg.text || '' });
      } catch {
        return { project: null };
      }
    case 'capture': {
      const item = { text: String(msg.text || '').slice(0, 20000), source: msg.source || '' };
      try {
        return await core('/api/capture', item);
      } catch {
        const q = (await store.get('queue')) || [];
        q.push(item);
        await store.set('queue', q.slice(-50));
        return { queued: true, results: [] };
      }
    }
    case 'undo':
      try {
        return await core('/api/undo', { name: msg.name });
      } catch {
        return null;
      }
    case 'projects':
      try {
        const s = await core('/api/state');
        return { projects: s.projects.map((p) => ({ name: p.name, archived: p.archived })), config: s.config };
      } catch {
        return null;
      }
    case 'setConfig':
      try {
        await core('/api/config', msg.patch, 'PUT');
        return await hello(true);
      } catch {
        return null;
      }
    case 'openApp':
      chrome.tabs.create({ url: CORE + '/' });
      return true;
    case 'copy':
      return copy(String(msg.text || ''));
    case 'copyContext': {
      const r = await getContext({ mode: msg.project ? 'project' : 'overview', project: msg.project, position: 'before' });
      if (!r?.text) return { ok: false };
      return { ok: await copy(r.text), project: r.project };
    }
    default:
      return undefined;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'offscreen-copy') return false; // 交给 offscreen 页面处理
  handle(msg).then(sendResponse, () => sendResponse(null));
  return true;
});

// 全局快捷键：在任何软件里按一下，把开场包放进剪贴板
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'copy-context') return;
  const r = await handle({ type: 'copyContext' });
  const zh = (lastSettings?.lang || 'zh') !== 'en';
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: zh ? '交接单' : 'Handoff',
    message: r?.ok
      ? zh
        ? '开场包已复制，去对话框里粘贴就行'
        : 'Context copied — paste it into the chat'
      : zh
        ? '复制失败：交接单没在运行？'
        : 'Copy failed — is Handoff running?',
  });
});

chrome.runtime.onInstalled.addListener(() => hello(true));
chrome.runtime.onStartup.addListener(() => hello(true));
