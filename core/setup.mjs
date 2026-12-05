// 装好之后的初始化：建档案文件夹、开机自启、接入 AI 软件（MCP）、打开档案柜。
// 原则：
// - 只改已经装了的软件；改之前先备份；看不懂的配置文件一个字都不碰。
// - 卸载时把自己加的东西拿掉，档案默认留着。
// - 测试时设 HANDOFF_HOME（假的家目录）+ HANDOFF_NO_EXEC=1（不调用任何外部命令），绝不碰真实环境。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { Store } from './lib/store.mjs';
import { discoverLocalSources } from './lib/discover.mjs';
import { detectCliAgents, runCliOrganize } from './lib/organize.mjs';
import { VERSION, DEFAULT_PORT, homeDir, appHome, dataDir, repoRoot } from './lib/paths.mjs';

const NAME = 'ai-handoff';
const LABEL = 'com.ai-handoff.core';
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const NO_EXEC = process.env.HANDOFF_NO_EXEC === '1';

let EN = false;
const L = (zh, en) => (EN ? en : zh);
const say = (s = '') => console.log(s);

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
const tilde = (p) => (p.startsWith(homeDir()) ? `~${p.slice(homeDir().length)}` : p);
const exists = (p) => {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
};

function run(cmd, args, opts = {}) {
  if (NO_EXEC) return { status: 0, stdout: '', stderr: '', skipped: true };
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 20000, ...opts });
  return { status: r.status ?? (r.error ? -1 : 0), stdout: r.stdout || '', stderr: r.stderr || String(r.error?.message || '') };
}
function which(cmd) {
  if (NO_EXEC) return null;
  const r = spawnSync(IS_WIN ? 'where' : 'sh', IS_WIN ? [cmd] : ['-c', `command -v ${cmd}`], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? String(r.stdout).split(/\r?\n/)[0].trim() || null : null;
}

// ---------- 怎么启动自己 ----------
const cliPath = path.join(repoRoot, 'core', 'cli.mjs');
function launcherPath() {
  const p = path.join(appHome(), 'bin', IS_WIN ? 'handoff.cmd' : 'handoff');
  return exists(p) ? p : null;
}
/** 给开机自启、AI 软件用的启动命令（用绝对路径，不依赖 PATH） */
function selfCommand(sub) {
  const launcher = launcherPath();
  if (launcher && !IS_WIN) return { command: launcher, args: [sub] };
  const node = process.env.HANDOFF_NODE || process.execPath;
  return { command: node, args: [cliPath, sub] };
}

// ---------- 服务在不在跑 ----------
async function health(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1200) });
    const j = await r.json();
    return j.app === NAME ? j : null;
  } catch {
    return null;
  }
}
const pidFile = () => path.join(appHome(), 'core.pid');

/** 停掉正在跑的旧服务（升级时要换成新代码） */
async function stopRunning(port) {
  if (NO_EXEC) return;
  let pid = 0;
  try {
    pid = Number(fs.readFileSync(pidFile(), 'utf8').trim());
  } catch {}
  if (!pid || !(await health(port))) return;
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return;
  }
  for (let i = 0; i < 25 && (await health(port)); i++) await new Promise((r) => setTimeout(r, 200));
}

// ---------- 开机自启 ----------
function plistXml(cmd, logFile) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const args = [cmd.command, ...cmd.args].map((a) => `    <string>${esc(a)}</string>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>LANG</key>
    <string>en_US.UTF-8</string>
    <key>PATH</key>
    <string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StandardOutPath</key>
  <string>${esc(logFile)}</string>
  <key>StandardErrorPath</key>
  <string>${esc(logFile)}</string>
</dict>
</plist>
`;
}

function macPlistPath() {
  return path.join(homeDir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
}
function linuxUnitPath() {
  return path.join(process.env.XDG_CONFIG_HOME && !process.env.HANDOFF_HOME ? process.env.XDG_CONFIG_HOME : path.join(homeDir(), '.config'), 'systemd', 'user', `${NAME}.service`);
}
function winStartupPath() {
  const appData = process.env.HANDOFF_HOME ? path.join(homeDir(), 'AppData', 'Roaming') : process.env.APPDATA || path.join(homeDir(), 'AppData', 'Roaming');
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', `${NAME}.vbs`);
}
const uid = () => (typeof process.getuid === 'function' ? process.getuid() : 0);

function installAutostart() {
  const cmd = selfCommand('start');
  const logDir = path.join(appHome(), 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  if (IS_MAC) {
    const p = macPlistPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    run('launchctl', ['bootout', `gui/${uid()}/${LABEL}`]);
    fs.writeFileSync(p, plistXml(cmd, path.join(logDir, 'core.log')));
    let r = run('launchctl', ['bootstrap', `gui/${uid()}`, p]);
    if (r.status !== 0) r = run('launchctl', ['load', '-w', p]);
    return { ok: r.status === 0, where: p, detail: r.stderr.trim() };
  }
  if (IS_WIN) {
    const p = winStartupPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const q = (s) => `""${s}""`;
    const line = [cmd.command, ...cmd.args].map(q).join(' ');
    // Windows 脚本宿主只认 ANSI 或带 BOM 的 UTF-16，用户名是中文时必须用后者
    const vbs = `' AI Handoff - start the local service at login\r\nCreateObject("WScript.Shell").Run "${line}", 0, False\r\n`;
    fs.writeFileSync(p, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(vbs, 'utf16le')]));
    if (!NO_EXEC) spawn(cmd.command, cmd.args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return { ok: true, where: p };
  }
  // Linux：优先 systemd 用户服务，没有就用桌面环境的自启动
  const unit = linuxUnitPath();
  const execLine = [cmd.command, ...cmd.args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
  if (NO_EXEC || which('systemctl')) {
    fs.mkdirSync(path.dirname(unit), { recursive: true });
    fs.writeFileSync(unit, `[Unit]\nDescription=AI Handoff (交接单) local service\n\n[Service]\nExecStart=${execLine}\nRestart=on-failure\nRestartSec=10\nEnvironment=LANG=C.UTF-8\n\n[Install]\nWantedBy=default.target\n`);
    run('systemctl', ['--user', 'daemon-reload']);
    const r = run('systemctl', ['--user', 'enable', '--now', `${NAME}.service`]);
    if (r.status === 0) return { ok: true, where: unit };
  }
  const desktop = path.join(homeDir(), '.config', 'autostart', `${NAME}.desktop`);
  fs.mkdirSync(path.dirname(desktop), { recursive: true });
  fs.writeFileSync(desktop, `[Desktop Entry]\nType=Application\nName=AI Handoff\nExec=${execLine}\nX-GNOME-Autostart-enabled=true\nNoDisplay=true\n`);
  if (!NO_EXEC) spawn(cmd.command, cmd.args, { detached: true, stdio: 'ignore' }).unref();
  return { ok: true, where: desktop };
}

function removeAutostart() {
  const removed = [];
  if (IS_MAC) {
    run('launchctl', ['bootout', `gui/${uid()}/${LABEL}`]);
    if (exists(macPlistPath())) {
      fs.rmSync(macPlistPath());
      removed.push(macPlistPath());
    }
  } else if (IS_WIN) {
    if (exists(winStartupPath())) {
      fs.rmSync(winStartupPath());
      removed.push(winStartupPath());
    }
  } else {
    if (exists(linuxUnitPath())) {
      run('systemctl', ['--user', 'disable', '--now', `${NAME}.service`]);
      fs.rmSync(linuxUnitPath());
      run('systemctl', ['--user', 'daemon-reload']);
      removed.push(linuxUnitPath());
    }
    const desktop = path.join(homeDir(), '.config', 'autostart', `${NAME}.desktop`);
    if (exists(desktop)) {
      fs.rmSync(desktop);
      removed.push(desktop);
    }
  }
  return removed;
}

// ---------- 接入 AI 软件（MCP） ----------
function appSupport(...parts) {
  if (IS_MAC) return path.join(homeDir(), 'Library', 'Application Support', ...parts);
  if (IS_WIN) return path.join(process.env.HANDOFF_HOME ? path.join(homeDir(), 'AppData', 'Roaming') : process.env.APPDATA || path.join(homeDir(), 'AppData', 'Roaming'), ...parts);
  return path.join(homeDir(), '.config', ...parts);
}

/** 用 JSON 配置文件接入的软件：只在软件装了（文件夹存在）时才动 */
function jsonTargets() {
  return [
    { id: 'claude-desktop', name: L('Claude 桌面版', 'Claude Desktop'), dir: appSupport('Claude'), file: appSupport('Claude', 'claude_desktop_config.json') },
    { id: 'cursor', name: 'Cursor', dir: path.join(homeDir(), '.cursor'), file: path.join(homeDir(), '.cursor', 'mcp.json') },
    { id: 'windsurf', name: 'Windsurf', dir: path.join(homeDir(), '.codeium', 'windsurf'), file: path.join(homeDir(), '.codeium', 'windsurf', 'mcp_config.json') },
    { id: 'trae', name: 'Trae', dir: appSupport('Trae', 'User'), file: appSupport('Trae', 'User', 'mcp.json') },
    { id: 'trae-cn', name: 'Trae CN', dir: appSupport('Trae CN', 'User'), file: appSupport('Trae CN', 'User', 'mcp.json') },
    { id: 'gemini-cli', name: 'Gemini CLI', dir: path.join(homeDir(), '.gemini'), file: path.join(homeDir(), '.gemini', 'settings.json') },
    { id: 'qwen-code', name: 'Qwen Code', dir: path.join(homeDir(), '.qwen'), file: path.join(homeDir(), '.qwen', 'settings.json') },
  ];
}

function backup(file) {
  if (!exists(file)) return null;
  const b = `${file}.bak-${NAME}-${stamp()}`;
  fs.copyFileSync(file, b);
  return b;
}

function readJson(file) {
  if (!exists(file)) return { data: {} };
  const raw = fs.readFileSync(file, 'utf8');
  if (!raw.trim()) return { data: {} };
  try {
    const data = JSON.parse(raw.replace(/^﻿/, ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'not-object' };
    return { data };
  } catch {
    return { error: 'parse' };
  }
}

function registerJson(t, entry) {
  if (!exists(t.dir)) return { status: 'absent' };
  const { data, error } = readJson(t.file);
  if (error) return { status: 'skipped', reason: L('配置文件格式看不懂，没敢动', "config file isn't plain JSON, left untouched") };
  if (data.mcpServers != null && (typeof data.mcpServers !== 'object' || Array.isArray(data.mcpServers))) return { status: 'skipped', reason: L('配置文件格式看不懂，没敢动', "unexpected config shape, left untouched") };
  const cur = data.mcpServers?.[NAME];
  if (cur && JSON.stringify(cur) === JSON.stringify(entry)) return { status: 'same' };
  const bak = backup(t.file);
  data.mcpServers = { ...(data.mcpServers || {}), [NAME]: entry };
  fs.writeFileSync(t.file, JSON.stringify(data, null, 2) + '\n');
  return { status: cur ? 'updated' : 'added', backup: bak };
}

function unregisterJson(t) {
  const { data, error } = readJson(t.file);
  if (error || !data.mcpServers?.[NAME]) return false;
  backup(t.file);
  delete data.mcpServers[NAME];
  fs.writeFileSync(t.file, JSON.stringify(data, null, 2) + '\n');
  return true;
}

// Codex 用 TOML：只在我们自己标记的那一段里改
const TOML_BEGIN = `# >>> ${NAME} >>>`;
const TOML_END = `# <<< ${NAME} <<<`;
const codexFile = () => path.join(homeDir(), '.codex', 'config.toml');
const tomlStr = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
function stripTomlBlock(raw) {
  const re = new RegExp(`\\n?${TOML_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${TOML_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`, 'g');
  return raw.replace(re, '\n').replace(/\n{3,}/g, '\n\n');
}
function registerCodex(entry) {
  const dir = path.dirname(codexFile());
  if (!exists(dir)) return { status: 'absent' };
  const raw = exists(codexFile()) ? fs.readFileSync(codexFile(), 'utf8') : '';
  const block = `${TOML_BEGIN}\n[mcp_servers.${NAME}]\ncommand = ${tomlStr(entry.command)}\nargs = [${entry.args.map(tomlStr).join(', ')}]\n${TOML_END}\n`;
  if (raw.includes(block)) return { status: 'same' };
  const rest = stripTomlBlock(raw);
  if (new RegExp(`^\\s*\\[mcp_servers\\.(${NAME}|"${NAME}")\\]`, 'm').test(rest)) return { status: 'skipped', reason: L('你自己配过同名的，没动', 'already configured by you, left untouched') };
  const bak = backup(codexFile());
  const had = raw.includes(TOML_BEGIN);
  fs.writeFileSync(codexFile(), `${rest.replace(/\s*$/, '')}${rest.trim() ? '\n\n' : ''}${block}`);
  return { status: had ? 'updated' : 'added', backup: bak };
}
function unregisterCodex() {
  if (!exists(codexFile())) return false;
  const raw = fs.readFileSync(codexFile(), 'utf8');
  if (!raw.includes(TOML_BEGIN)) return false;
  backup(codexFile());
  fs.writeFileSync(codexFile(), stripTomlBlock(raw).replace(/\s*$/, '\n'));
  return true;
}

// Claude Code：用它自己的命令行加，最稳
function registerClaudeCode(entry) {
  const bin = which('claude');
  if (!bin) return { status: 'absent' };
  const list = run(bin, ['mcp', 'get', NAME]);
  if (list.status === 0 && list.stdout.includes(entry.command)) return { status: 'same' };
  if (list.status === 0) run(bin, ['mcp', 'remove', NAME, '--scope', 'user']);
  const r = run(bin, ['mcp', 'add', '--scope', 'user', NAME, '--', entry.command, ...entry.args]);
  return r.status === 0 ? { status: list.status === 0 ? 'updated' : 'added' } : { status: 'skipped', reason: (r.stderr || r.stdout).trim().split('\n')[0] };
}
function unregisterClaudeCode() {
  const bin = which('claude');
  if (!bin) return false;
  return run(bin, ['mcp', 'remove', NAME, '--scope', 'user']).status === 0;
}

function registerAll() {
  const entry = selfCommand('mcp');
  const results = [];
  for (const t of jsonTargets()) results.push({ name: t.name, ...registerJson(t, entry) });
  results.push({ name: 'Codex', ...registerCodex(entry) });
  results.push({ name: 'Claude Code', ...registerClaudeCode(entry) });
  return results;
}

// ---------- 浏览器插件 ----------
function browsers() {
  if (IS_MAC) {
    const apps = [
      ['Google Chrome', 'chrome://extensions'],
      ['Microsoft Edge', 'edge://extensions'],
      ['Brave Browser', 'brave://extensions'],
      ['Arc', 'chrome://extensions'],
    ];
    return apps.filter(([a]) => exists(`/Applications/${a}.app`) || exists(path.join(homeDir(), 'Applications', `${a}.app`))).map(([app, url]) => ({ app, url }));
  }
  return [];
}

function openUrl(u) {
  if (NO_EXEC) return;
  const c = IS_MAC ? ['open', [u]] : IS_WIN ? ['cmd', ['/c', 'start', '', u]] : ['xdg-open', [u]];
  try {
    spawn(c[0], c[1], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch {}
}

// ---------- 对外：setup / uninstall ----------
export async function setup({ mcp = true, autostart = true, open = true, autoImport = true, lang } = {}) {
  const store = new Store().ensure();
  if (lang) store.setConfig({ lang });
  EN = store.config().lang === 'en';
  const port = Number(process.env.HANDOFF_PORT) || store.config().port || DEFAULT_PORT;
  const extDir = path.join(repoRoot, 'extension');

  say();
  say(L(`交接单 ${VERSION} —— 安装收尾`, `AI Handoff ${VERSION} — finishing setup`));
  say('');
  say(L(`① 档案文件夹：${tilde(dataDir())}`, `① Your handoff files: ${tilde(dataDir())}`));
  say(L('   里面全是普通文字文件，可以直接打开改。', '   Plain text files — open and edit them any time.'));

  // 后台服务
  const before = await health(port);
  if (before && before.version !== VERSION) await stopRunning(port);
  if (autostart) {
    const r = installAutostart();
    if (r.ok) say(L(`② 后台服务：已设为开机自动启动（${tilde(r.where)}）`, `② Background service: starts automatically at login (${tilde(r.where)})`));
    else say(L(`② 后台服务：设置开机自启没成功（${r.detail || '未知原因'}），每次用之前运行 handoff start`, `② Background service: couldn't set up autostart (${r.detail || 'unknown'}). Run \`handoff start\` before use`));
  } else if (!NO_EXEC && !(await health(port))) {
    const cmd = selfCommand('start');
    spawn(cmd.command, cmd.args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    say(L('② 后台服务：已启动（没设开机自启，重启电脑后要运行 handoff start）', '② Background service: started (no autostart — run `handoff start` after a reboot)'));
  }
  let up = null;
  for (let i = 0; i < 30 && !NO_EXEC && !(up = await health(port)); i++) await new Promise((r) => setTimeout(r, 200));
  if (!NO_EXEC) say(up ? L(`   现在正在运行：http://127.0.0.1:${port}`, `   Running now: http://127.0.0.1:${port}`) : L('   ⚠ 还没跑起来，稍等几秒或运行 handoff start 看看报错', "   ⚠ Not running yet — wait a few seconds or run `handoff start` to see the error"));

  // AI 软件
  if (mcp) {
    const res = registerAll();
    const ok = res.filter((r) => ['added', 'updated', 'same'].includes(r.status));
    const skipped = res.filter((r) => r.status === 'skipped');
    say(ok.length ? L(`③ 已接入：${ok.map((r) => r.name).join('、')}（重启这些软件后生效）`, `③ Connected: ${ok.map((r) => r.name).join(', ')} (restart them to take effect)`) : L('③ 没找到装好的 AI 桌面软件 / 编程工具，跳过（以后装了再运行 handoff setup）', '③ No AI desktop apps / coding tools found — skipped (run `handoff setup` again after installing one)'));
    for (const r of skipped) say(L(`   · ${r.name}：${r.reason}`, `   · ${r.name}: ${r.reason}`));
    const baks = res.filter((r) => r.backup).map((r) => tilde(r.backup));
    if (baks.length) say(L(`   改之前的配置已备份：${baks.join('；')}`, `   Previous configs backed up: ${baks.join('; ')}`));
  }

  // 自动借本机已登录 CLI AI 整理旧记忆（仅当档案为空且不是测试空跑模式时执行）
  if (!NO_EXEC && autoImport && store.profileIsEmpty() && !store.listProjects().length) {
    const sources = discoverLocalSources();
    const agents = detectCliAgents();
    if (sources.length && agents.length) {
      say(L(`   发现 ${sources.length} 份本机 AI 背景文件，正在借 ${agents[0].name} 自动去重整理（最多等 45 秒）……`, `   Found ${sources.length} local AI note(s) — organizing with ${agents[0].name} (up to 45s)…`));
      const org = await runCliOrganize({ store, sources, lang: store.config().lang });
      if (org.ok) {
        const pCount = org.results.filter((x) => x.changed).length;
        say(L(`   ✓ ${org.agent} 已自动建档：${org.profile?.changed ? '更新了「关于我」' : ''}${pCount ? `并拆出 ${pCount} 个项目` : ''}`, `   ✓ Organized via ${org.agent}: ${org.profile?.changed ? 'updated "About me"' : ''}${pCount ? ` + ${pCount} project(s)` : ''}`));
      } else {
        say(L('   · 本机 AI 整理未完成，打开档案柜后可随时一键导入', '   · Skipped auto-organize for now — you can import anytime in the Handoff page'));
      }
    }
  }

  // 浏览器插件
  say(L('④ 最后一步：装浏览器插件（网页版豆包、Kimi、千问、DeepSeek、元宝、ChatGPT、Gemini… 自动带上、自动存）', '④ Last step: install the browser extension (auto-attach and auto-save on web AIs)'));
  const bs = browsers();
  const extUrl = bs[0]?.url || 'chrome://extensions';
  say(L(`   1. 浏览器地址栏打开 ${extUrl}${bs.length > 1 ? `（${bs.map((b) => `${b.app}：${b.url}`).join('，')}）` : ''}`, `   1. Open ${extUrl} in your browser`));
  say(L('   2. 打开「开发者模式」（Edge 在左下角，Chrome 在右上角）', '   2. Turn on "Developer mode"'));
  say(L(`   3. 点「加载解压缩的扩展」，选这个文件夹：`, '   3. Click "Load unpacked" and choose this folder:'));
  say(`      ${extDir}`);
  say(L('   （档案柜里也有这几步，还有「打开插件文件夹」按钮）', '   (The Handoff page shows these steps too, with an "Open extension folder" button)'));
  say();
  say(L('桌面软件里用：按 Ctrl/⌘ + Shift + 1 复制开场包再粘贴；手机上用：档案柜 → 设置 → 手机访问。', 'Desktop apps: press Ctrl/⌘ + Shift + 1 to copy, then paste. Phone: Handoff page → Settings → Phone access.'));
  say(L('卸载：handoff uninstall（档案会留着）', 'Uninstall: `handoff uninstall` (your files are kept)'));
  say();
  if (open && up) openUrl(`http://127.0.0.1:${port}/`);
}

export async function uninstall({ purge = false } = {}) {
  let store = null;
  try {
    store = new Store();
    EN = store.config().lang === 'en';
  } catch {}
  const port = Number(process.env.HANDOFF_PORT) || store?.config().port || DEFAULT_PORT;

  say(L('正在卸载交接单……', 'Uninstalling AI Handoff…'));
  const auto = removeAutostart();
  if (auto.length) say(L(`· 已取消开机自启`, '· Autostart removed'));
  await stopRunning(port);

  const gone = [];
  for (const t of jsonTargets()) if (unregisterJson(t)) gone.push(t.name);
  if (unregisterCodex()) gone.push('Codex');
  if (unregisterClaudeCode()) gone.push('Claude Code');
  if (gone.length) say(L(`· 已从这些软件里移除：${gone.join('、')}`, `· Removed from: ${gone.join(', ')}`));

  // 命令行入口和程序本身
  const link = path.join(homeDir(), '.local', 'bin', IS_WIN ? 'handoff.cmd' : 'handoff');
  try {
    if (fs.lstatSync(link).isSymbolicLink() && fs.readlinkSync(link).startsWith(appHome())) fs.rmSync(link);
  } catch {}
  if (exists(appHome()) && path.resolve(repoRoot).startsWith(path.resolve(appHome()))) {
    fs.rmSync(appHome(), { recursive: true, force: true });
    say(L(`· 已删除程序：${tilde(appHome())}`, `· Removed program files: ${tilde(appHome())}`));
  }

  if (purge && exists(dataDir())) {
    const trash = path.join(homeDir(), '.Trash');
    if (IS_MAC && exists(trash)) {
      const dest = path.join(trash, `AI-Handoff-${stamp()}`);
      fs.renameSync(dataDir(), dest);
      say(L(`· 档案已移到废纸篓：${tilde(dest)}`, `· Your files were moved to the Trash: ${tilde(dest)}`));
    } else {
      fs.rmSync(dataDir(), { recursive: true, force: true });
      say(L(`· 档案已删除：${tilde(dataDir())}`, `· Your files were deleted: ${tilde(dataDir())}`));
    }
  } else if (exists(dataDir())) {
    say(L(`· 档案留着：${tilde(dataDir())}（不要了可以直接删掉这个文件夹）`, `· Your files are kept at ${tilde(dataDir())} (delete the folder if you don't need it)`));
  }
  say(L('· 浏览器插件请在浏览器的扩展管理页里手动移除。', '· Remove the browser extension from your browser\'s extensions page.'));
  say(L('卸载完成。', 'Done.'));
}
