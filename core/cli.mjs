#!/usr/bin/env node
// 交接单命令行：handoff <命令>
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { VERSION, dataDir, appHome, DEFAULT_PORT } from './lib/paths.mjs';

const [cmd = 'help', ...args] = process.argv.slice(2);
const has = (flag) => args.includes(flag);

const HELP = `交接单 ${VERSION} —— 让每个 AI 接上你的进度

用法：handoff <命令>

  start            启动后台服务（装好后会开机自动启动，一般不用手动跑）
  status           看看服务在不在跑
  open             打开档案柜（在浏览器里管理你的交接单）
  copy [项目名]     把开场包复制到剪贴板，去任意 AI 里粘贴
  save             把剪贴板（或管道输入）里的交接块存进去
  import           用本机已装的 AI CLI 自动去重整理旧记忆文件
  mcp              以 MCP 连接器方式运行（给 AI 软件调用）
  setup            装好后的初始化：开机自启、接入 AI 软件（加 --no-auto-import 跳过自动整理）
  uninstall        卸载（档案默认保留，加 --purge 连档案一起删）
  path             显示档案文件夹位置
  version          版本号
`;

function port() {
  if (Number(process.env.HANDOFF_PORT)) return Number(process.env.HANDOFF_PORT);
  try {
    return new Store().config().port || DEFAULT_PORT;
  } catch {
    return DEFAULT_PORT;
  }
}

async function health(p = port()) {
  try {
    const r = await fetch(`http://127.0.0.1:${p}/api/health`, { signal: AbortSignal.timeout(1500) });
    const j = await r.json();
    return j.app === 'ai-handoff' ? j : null;
  } catch {
    return null;
  }
}

function openUrl(u) {
  const c = process.platform === 'darwin' ? ['open', [u]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : ['xdg-open', [u]];
  spawn(c[0], c[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

async function readStdin() {
  if (process.stdin.isTTY) return null;
  let s = '';
  for await (const c of process.stdin) s += c;
  return s;
}

async function readClipboard() {
  const { execFileSync } = await import('node:child_process');
  try {
    if (process.platform === 'darwin') return execFileSync('pbpaste', { encoding: 'utf8' });
    if (process.platform === 'win32') return execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', 'Get-Clipboard -Raw'], { encoding: 'utf8' });
    return execFileSync('sh', ['-c', 'wl-paste 2>/dev/null || xclip -o -selection clipboard 2>/dev/null || xsel --clipboard --output'], { encoding: 'utf8' });
  } catch {
    return '';
  }
}

async function start() {
  const store = new Store().ensure();
  const cfg = store.config();
  const log = (...a) => console.log(new Date().toISOString(), ...a);
  const { startServer } = await import('./server.mjs');
  const { startClipboardWatch } = await import('./clipboard.mjs');
  const { notify } = await import('./notify.mjs');

  const status = { clipboard: { running: false } };
  let watcher = null;
  const startWatch = async () => {
    if (watcher) return;
    watcher = await startClipboardWatch({
      log,
      onText: (text) => {
        const r = store.capture(text, store.config().lang === 'en' ? 'Clipboard' : '剪贴板');
        const changed = r.results.filter((x) => x.changed);
        const targets = [];
        if (r.profile?.changed) targets.push('「关于我」');
        for (const x of changed) targets.push(`「${x.project}」`);
        if (targets.length && store.config().notify) {
          notify('交接单', `已存进 ${targets.join('、')}${changed.some((x) => x.created) ? '（新项目）' : ''}`);
        }
        if (targets.length) log(`[clipboard] 存进 ${targets.join(', ')}`);
      },
    });
    status.clipboard = { running: watcher.running, method: watcher.method };
  };
  const stopWatch = () => {
    watcher?.stop();
    watcher = null;
    status.clipboard = { running: false };
  };

  cfg.port = port();
  try {
    await startServer({
      store,
      port: cfg.port,
      status,
      log,
      onConfigChange: (before, after) => {
        if (after.clipboardWatch && !before.clipboardWatch) startWatch();
        if (!after.clipboardWatch && before.clipboardWatch) stopWatch();
      },
    });
  } catch (e) {
    if (e.code === 'EADDRINUSE') {
      if (await health(cfg.port)) {
        console.log(`交接单已经在运行了：http://127.0.0.1:${cfg.port}`);
        process.exit(0);
      }
      console.error(`端口 ${cfg.port} 被别的程序占用了。`);
      process.exit(1);
    }
    throw e;
  }
  if (cfg.clipboardWatch) await startWatch();
  log(`交接单 ${VERSION} 已启动：http://127.0.0.1:${cfg.port}  档案在 ${store.dir}`);
  const pidFile = path.join(appHome(), 'core.pid');
  try {
    fs.mkdirSync(appHome(), { recursive: true });
    fs.writeFileSync(pidFile, String(process.pid));
  } catch {}
  const bye = () => {
    stopWatch();
    try {
      if (fs.readFileSync(pidFile, 'utf8').trim() === String(process.pid)) fs.rmSync(pidFile);
    } catch {}
    process.exit(0);
  };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}

async function main() {
  switch (cmd) {
    case 'start':
      return start();

    case 'status': {
      const h = await health();
      if (h) console.log(`✓ 交接单 ${h.version} 正在运行：http://127.0.0.1:${port()}`);
      else console.log('✗ 交接单没在运行。运行 handoff start 启动。');
      console.log(`档案文件夹：${dataDir()}`);
      process.exit(h ? 0 : 1);
    }

    case 'open': {
      const u = `http://127.0.0.1:${port()}/`;
      if (!(await health())) {
        console.log('交接单没在运行，先启动它……');
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'start'], { detached: true, stdio: 'ignore', windowsHide: true });
        child.unref();
        for (let i = 0; i < 20 && !(await health()); i++) await new Promise((r) => setTimeout(r, 200));
      }
      openUrl(u);
      console.log(u);
      return;
    }

    case 'copy': {
      const store = new Store().ensure();
      const name = args.filter((a) => !a.startsWith('--')).join(' ');
      const r = store.context(name ? { mode: 'project', project: name } : { mode: store.config().fallback === 'none' ? 'overview' : store.config().fallback });
      const { writeClipboard } = await import('./clipboard.mjs');
      await writeClipboard(r.text);
      console.log(`已复制开场包${r.project ? `（${r.project}）` : ''}，去任意 AI 里粘贴就行。`);
      return;
    }

    case 'save': {
      const store = new Store().ensure();
      const input = (await readStdin()) ?? (await readClipboard());
      const r = store.capture(input || '', has('--source') ? args[args.indexOf('--source') + 1] : '命令行');
      if (!r.found) {
        console.log('没找到交接块（要有【交接单】或【关于我】开头的那几行）。');
        process.exit(1);
      }
      if (r.profile?.changed) console.log(`✓ 更新「关于我」（新增 ${r.profile.added.length} 条，更新 ${r.profile.updated.length} 条）`);
      for (const x of r.results) console.log(`${x.changed ? (x.created ? '✓ 新建' : '✓ 更新') : '· 没变化'}「${x.project}」`);
      return;
    }

    case 'import': {
      const store = new Store().ensure();
      const { discoverLocalSources } = await import('./lib/discover.mjs');
      const { detectCliAgents, runCliOrganize } = await import('./lib/organize.mjs');
      const sources = discoverLocalSources();
      if (!sources.length) {
        console.log('电脑里没有找到旧 AI 背景文件（CLAUDE.md / AGENTS.md / GEMINI.md 等）。');
        return;
      }
      const agents = detectCliAgents();
      if (!agents.length) {
        console.log(`发现了 ${sources.length} 份背景文件，但没找到 claude / gemini / codex / qwen 命令行。请运行 handoff open 在档案柜中预览导入或交给网页 AI 整理。`);
        return;
      }
      console.log(`正在借 ${agents[0].name} 自动整理去重 ${sources.length} 份文件……`);
      const r = await runCliOrganize({ store, sources, lang: store.config().lang });
      if (!r.ok) {
        console.log(`未能自动整理（${r.reason}），可在档案柜里手动或复制给网页 AI 整理。`);
        process.exit(1);
      }
      if (r.profile?.changed) console.log(`✓ 更新「关于我」（新增 ${r.profile.added.length} 条，更新 ${r.profile.updated.length} 条）`);
      for (const x of r.results) if (x.changed) console.log(`${x.created ? '✓ 新建' : '✓ 更新'}「${x.project}」`);
      return;
    }

    case 'mcp': {
      const { runStdio } = await import('./mcp.mjs');
      return runStdio({ store: new Store().ensure() });
    }

    case 'setup': {
      const { setup } = await import('./setup.mjs');
      return setup({
        mcp: !has('--no-mcp'),
        autostart: !has('--no-autostart'),
        open: !has('--no-open'),
        autoImport: !has('--no-auto-import'),
        lang: has('--en') ? 'en' : undefined,
      });
    }

    case 'uninstall': {
      const { uninstall } = await import('./setup.mjs');
      return uninstall({ purge: has('--purge') });
    }

    case 'path':
      console.log(dataDir());
      return;

    case 'version':
    case '-v':
    case '--version':
      console.log(VERSION);
      return;

    default:
      console.log(HELP);
      if (!['help', '-h', '--help'].includes(cmd)) process.exit(1);
  }
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});

