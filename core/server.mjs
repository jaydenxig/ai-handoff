// 本地服务：只在本机 127.0.0.1 上开一个小网页 + 接口。
// 浏览器插件、档案柜网页、手机都通过它读写同一份档案。
//
// 安全：
// - 默认只听 127.0.0.1，局域网连不上。
// - 网页发来的请求必须是同源或来自浏览器插件，别的网站读不到你的档案。
// - Host 头必须是 localhost，防 DNS 重绑定。
// - 打开“手机访问”后才听局域网，而且要带密钥。

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { VERSION, repoRoot } from './lib/paths.mjs';
import { parseProject } from './lib/format.mjs';
import { normKey } from './lib/text.mjs';
import { tr } from './lib/i18n.mjs';
import { discoverLocalSources, discoverLocalSummary } from './lib/discover.mjs';
import { detectCliAgents, buildOrganizePrompt, runCliOrganize } from './lib/organize.mjs';
import { handleRpc } from './mcp.mjs';

const WEB_DIR = path.join(repoRoot, 'core', 'web');
const EXT_DIR = path.join(repoRoot, 'extension');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  return out;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function readCookie(req, name) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie || '');
  return m ? decodeURIComponent(m[1]) : '';
}

const EXT_ORIGIN_RE = /^(chrome-extension|moz-extension|extension|safari-web-extension):/i;

export function isLocalHostHeader(host) {
  const h = String(host || '')
    .toLowerCase()
    .replace(/:\d+$/, '')
    .replace(/^\[|\]$/g, '');
  return h === '127.0.0.1' || h === 'localhost' || h === '::1';
}

/** 这个请求能不能碰档案？ */
export function checkAccess(req, cfg, url) {
  const host = String(req.headers.host || '').toLowerCase();
  const origin = req.headers.origin;
  if (origin) {
    let o;
    try {
      o = new URL(origin);
    } catch {
      return { ok: false, why: 'bad-origin' };
    }
    const fromExtension = EXT_ORIGIN_RE.test(o.protocol);
    const sameOrigin = o.host.toLowerCase() === host;
    if (!fromExtension && !sameOrigin) return { ok: false, why: 'cross-origin' };
  }
  const site = req.headers['sec-fetch-site'];
  if (site === 'cross-site' && !(origin && EXT_ORIGIN_RE.test(origin))) {
    return { ok: false, why: 'cross-site' };
  }
  if (isLocalHostHeader(host)) return { ok: true, local: true };
  if (!cfg.lan?.enabled) return { ok: false, why: 'lan-off' };
  const token = url.searchParams.get('t') || readCookie(req, 'ht');
  if (safeEqual(token, cfg.lan.token)) return { ok: true, local: false, setCookie: !!url.searchParams.get('t') };
  return { ok: false, why: 'need-token' };
}

function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const data = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': isBuf || typeof body === 'string' ? headers['Content-Type'] || 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(data);
}

async function readJson(req, limit = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error('内容太大'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('不是合法的 JSON'), { status: 400 });
  }
}

function openPath(p) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  spawn(cmd, [p], { detached: true, stdio: 'ignore' }).unref();
}

/** 档案文件夹里最新的修改时间，网页靠它知道要不要刷新 */
function dataRevision(store) {
  let max = 0;
  const bump = (f) => {
    try {
      max = Math.max(max, fs.statSync(f).mtimeMs);
    } catch {}
  };
  bump(store.profileFile);
  bump(store.configFile);
  bump(store.projectsDir);
  try {
    for (const f of fs.readdirSync(store.projectsDir)) bump(path.join(store.projectsDir, f));
  } catch {}
  return Math.round(max);
}

export function createHandler({ store, status = {}, onConfigChange = () => {}, log = () => {} }) {
  const seen = { extension: 0, extensionVersion: '', browser: '' };

  const routes = {
    'GET /api/health': () => ({ ok: true, app: 'ai-handoff', version: VERSION }),

    'GET /api/rev': () => ({ rev: dataRevision(store) }),

    'GET /api/state': (_b, ctx) => {
      const cfg = store.config();
      const port = ctx.port;
      return {
        version: VERSION,
        rev: dataRevision(store),
        dataDir: store.dir,
        extensionDir: EXT_DIR,
        platform: process.platform,
        local: ctx.local,
        config: {
          lang: cfg.lang,
          autoInject: cfg.autoInject,
          fallback: cfg.fallback,
          clipboardWatch: cfg.clipboardWatch,
          notify: cfg.notify,
          lan: { enabled: cfg.lan.enabled, ...(ctx.local ? { token: cfg.lan.token } : {}) },
        },
        lanUrls: ctx.local && cfg.lan.enabled ? lanAddresses().map((a) => `http://${a}:${port}/?t=${cfg.lan.token}`) : [],
        extension: { lastSeen: seen.extension, version: seen.extensionVersion, browser: seen.browser },
        clipboard: status.clipboard || { running: false },
        mcp: status.mcp || null,
        profile: store.readProfile(),
        profileEmpty: store.profileIsEmpty(),
        profileHistoryCount: store.history('关于我').filter((h) => h.tag === 'before').length,
        projects: store.listProjects().map(({ mtime, ...p }) => p),
      };
    },

    'GET /api/project': (_b, ctx) => {
      const p = store.findProject(ctx.url.searchParams.get('name') || '');
      if (!p) throw Object.assign(new Error('找不到这个项目'), { status: 404 });
      const doc = parseProject(p.md, p.name);
      const log = (doc.sections.find((s) => s.key === 'log')?.body || '')
        .split('\n')
        .map((l) => l.replace(/^\s*[-*]\s*/, '').trim())
        .filter(Boolean);
      const extraSections = doc.sections.filter((s) => !s.key && s.body.trim()).map((s) => ({ title: s.title, body: s.body }));
      const { mtime, ...rest } = p;
      return { ...rest, log, extraSections, history: store.history(p.name).filter((h) => h.tag !== 'undone').slice(0, 10) };
    },

    'PUT /api/project': (b) => {
      const oldName = String(b.name || '');
      const md = String(b.md || '');
      const newName = parseProject(md, oldName).name.trim();
      if (!newName) throw Object.assign(new Error('第一行要写项目名（# 项目名）'), { status: 400 });
      const old = store.findProject(oldName);
      if (old && normKey(old.name) !== normKey(newName)) {
        if (store.findProject(newName) && normKey(store.findProject(newName).name) === normKey(newName)) {
          throw Object.assign(new Error('已经有同名项目了'), { status: 409 });
        }
        store.writeProject(newName, md, { backup: false });
        store.deleteProject(old.name);
      } else {
        store.writeProject(old ? old.name : newName, md);
      }
      return { ok: true, name: newName };
    },

    'POST /api/project/new': (b) => ({ ok: true, name: store.createProject(b.name) }),
    'POST /api/project/archive': (b) => (store.setArchived(b.name, !!b.archived), { ok: true }),
    'POST /api/project/delete': (b) => (store.deleteProject(b.name), { ok: true }),
    'POST /api/undo': (b) => ({ ok: true, ...store.undo(b.name) }),

    'PUT /api/profile': (b) => (store.writeProfile(String(b.md ?? '')), { ok: true }),

    'POST /api/context': (b) =>
      store.context({
        mode: b.mode || 'auto',
        project: b.project,
        text: b.text || '',
        channel: 'paste',
        divider: b.divider !== false,
        position: b.position === 'after' ? 'after' : 'before',
      }),

    'POST /api/match': (b) => ({ project: store.match(String(b.text || '')) }),

    'POST /api/capture': (b) => {
      const r = store.capture(String(b.text || ''), String(b.source || '').slice(0, 20));
      if (r.profile?.changed || r.results.some((x) => x.changed)) status.onCaptured?.(r, b.source);
      return r;
    },

    'GET /api/migrate-prompt': (_b, ctx) => {
      const lang = store.config().lang;
      if (ctx.local && ctx.url.searchParams.get('withLocal') === '1') {
        const sources = discoverLocalSources();
        if (sources.length) return { prompt: buildOrganizePrompt(sources, lang, { includeWebMemory: true }), withLocal: true };
      }
      return { prompt: tr(lang).migratePrompt, withLocal: false };
    },

    'GET /api/discover': (_b, ctx) => {
      if (!ctx.local) throw Object.assign(new Error('只能在电脑上读取本机文件'), { status: 403 });
      const { sources, deduped } = discoverLocalSummary();
      const cliAgents = detectCliAgents().map(({ id, name }) => ({ id, name }));
      return { sources, deduped, cliAgents };
    },

    'GET /api/organize-prompt': (_b, ctx) => {
      if (!ctx.local) throw Object.assign(new Error('只能在电脑上生成本机整理指令'), { status: 403 });
      const sources = discoverLocalSources();
      if (!sources.length) throw Object.assign(new Error('电脑里没有找到旧 AI 背景文件'), { status: 404 });
      return { prompt: buildOrganizePrompt(sources, store.config().lang) };
    },

    'POST /api/organize-local': async (b, ctx) => {
      if (!ctx.local) throw Object.assign(new Error('只能在电脑上调用本机 AI 整理'), { status: 403 });
      const sources = discoverLocalSources();
      if (!sources.length) throw Object.assign(new Error('电脑里没有找到旧 AI 背景文件'), { status: 404 });
      const r = await runCliOrganize({ store, sources, lang: store.config().lang, agentId: b?.agentId });
      if (!r.ok) {
        const msg =
          r.reason === 'no-cli'
            ? '没找到本机 AI 命令行（claude / gemini / codex / qwen）'
            : r.reason === 'timeout'
              ? `${r.agent || '本机 AI'} 整理超时了，可以点「交给网页 AI 整理」`
              : `${r.agent || '本机 AI'} 整理失败，可以点「预览并导入」或「交给网页 AI 整理」`;
        throw Object.assign(new Error(msg), { status: 422 });
      }
      return r;
    },

    'POST /api/import-local': (b, ctx) => {
      if (!ctx.local) throw Object.assign(new Error('只能在电脑上导入本机文件'), { status: 403 });
      const items = Array.isArray(b.items) ? b.items : [];
      return { ok: true, ...store.updateProfileItems(items, '本地导入') };
    },

    'PUT /api/config': (b) => {
      const before = store.config();
      const cfg = store.setConfig(b || {});
      onConfigChange(before, cfg);
      return { ok: true };
    },

    'POST /api/ping': (b) => {
      seen.extension = Date.now();
      seen.extensionVersion = String(b.version || '').slice(0, 20);
      seen.browser = String(b.browser || '').slice(0, 40);
      const cfg = store.config();
      return {
        ok: true,
        version: VERSION,
        autoInject: cfg.autoInject,
        fallback: cfg.fallback,
        lang: cfg.lang,
        profileEmpty: store.profileIsEmpty(),
        projectCount: store.listProjects().filter((p) => !p.archived).length,
      };
    },

    'POST /api/open-folder': (b, ctx) => {
      if (!ctx.local) throw Object.assign(new Error('只能在电脑上打开'), { status: 403 });
      openPath(b.which === 'extension' ? EXT_DIR : store.dir);
      return { ok: true };
    },
  };

  return async function handler(req, res, port) {
    const url = new URL(req.url, 'http://localhost');
    const cfg = store.config();

    // 远程连接器（进阶用法）：/mcp/<密钥>，任何 Host 都行，但密钥必须对
    const mcpMatch = /^\/mcp\/([A-Za-z0-9]+)\/?$/.exec(url.pathname);
    if (mcpMatch) {
      if (!safeEqual(mcpMatch[1], cfg.mcpToken)) return send(res, 404, { error: 'not found' });
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' }, { Allow: 'POST' });
      try {
        const msg = await readJson(req);
        const out = await handleRpc(msg, { store, source: 'connector' });
        if (out == null) return send(res, 202, '');
        return send(res, 200, out);
      } catch (e) {
        return send(res, e.status || 500, { error: e.message });
      }
    }

    const access = checkAccess(req, cfg, url);
    if (!access.ok) {
      if (access.why === 'need-token' || access.why === 'lan-off') {
        return send(res, 403, '<meta charset="utf-8"><p style="font:16px system-ui;padding:2em">请在电脑上打开交接单，扫「手机访问」里的二维码进来。</p>', {
          'Content-Type': 'text/html; charset=utf-8',
        });
      }
      return send(res, 403, { error: 'forbidden' });
    }
    const extraHeaders = {};
    if (access.setCookie) {
      extraHeaders['Set-Cookie'] = `ht=${encodeURIComponent(cfg.lan.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`;
    }
    if (req.headers.origin && EXT_ORIGIN_RE.test(req.headers.origin)) {
      extraHeaders['Access-Control-Allow-Origin'] = req.headers.origin;
      extraHeaders['Vary'] = 'Origin';
    }
    if (req.method === 'OPTIONS') {
      return send(res, 204, '', { ...extraHeaders, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Content-Type' });
    }

    if (url.pathname.startsWith('/api/')) {
      const route = routes[`${req.method} ${url.pathname}`];
      if (!route) return send(res, 404, { error: 'not found' }, extraHeaders);
      try {
        const body = req.method === 'GET' ? {} : await readJson(req);
        const out = await route(body, { url, local: access.local, port });
        return send(res, 200, out, extraHeaders);
      } catch (e) {
        if (!e.status) log(`[api] ${req.method} ${url.pathname}: ${e.stack || e.message}`);
        return send(res, e.status || 400, { error: e.message }, extraHeaders);
      }
    }

    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    if (access.setCookie) {
      return send(res, 302, '', { ...extraHeaders, Location: '/' });
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '/m') rel = '/index.html';
    const file = path.normalize(path.join(WEB_DIR, rel));
    if (!file.startsWith(WEB_DIR + path.sep)) return send(res, 404, 'not found');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'not found');
      send(res, 200, data, {
        ...extraHeaders,
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
        'X-Frame-Options': 'DENY',
      });
    });
  };
}

/** 启动服务。打开/关闭手机访问时会换监听地址。 */
export function startServer({ store, port, status, onConfigChange, log = console.log }) {
  const handler = createHandler({
    store,
    status,
    log,
    onConfigChange: (before, after) => {
      if (before.lan.enabled !== after.lan.enabled) relisten(after.lan.enabled);
      onConfigChange?.(before, after);
    },
  });
  let server = null;

  function listen(lan) {
    return new Promise((resolve, reject) => {
      const s = http.createServer((req, res) => {
        handler(req, res, port).catch((e) => {
          log(`[server] ${e.stack || e.message}`);
          try {
            send(res, 500, { error: 'internal error' });
          } catch {}
        });
      });
      s.on('error', reject);
      s.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
        server = s;
        resolve(s);
      });
    });
  }

  // 等当前这个请求的回复发出去，再换监听地址；正在进行的连接让它自然结束
  function relisten(lan) {
    const old = server;
    if (!old) return;
    setTimeout(() => {
      old.close();
      old.closeIdleConnections?.();
      const attempt = (left) =>
        listen(lan)
          .then(() => log(`[server] 改为监听 ${lan ? '局域网' : '仅本机'}`))
          .catch((e) => {
            if (left > 0) setTimeout(() => attempt(left - 1), 100);
            else log(`[server] 换监听地址失败：${e.message}`);
          });
      setTimeout(() => attempt(20), 30);
    }, 60);
  }

  return listen(!!store.config().lan.enabled);
}
