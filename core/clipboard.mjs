// “复制即保存”：盯着剪贴板，复制到含交接块的文字就自动存。
// 只认带【交接单】/ [HANDOFF] 标记的文字，别的内容看一眼就丢，不存、不记、不上传。

import { execFile, spawn } from 'node:child_process';

const MARK = /【\s*(?:交接单|关于我(?:更新)?)\s*】|\[\s*(?:交接单|handoff|关于我(?:更新)?|about\s+me)\s*\]/i;

// macOS 的 pbpaste/pbcopy 按 LANG 决定编码；开机自启时没有 LANG，中文会变成问号
const ENV = { ...process.env, LANG: /utf-?8/i.test(process.env.LANG || '') ? process.env.LANG : 'en_US.UTF-8' };

function which(cmd) {
  return new Promise((resolve) => {
    execFile(process.platform === 'win32' ? 'where' : 'which', [cmd], (err, out) => resolve(err ? null : String(out).split('\n')[0].trim()));
  });
}

function pollReader(cmd, args) {
  return () =>
    new Promise((resolve) => {
      execFile(cmd, args, { timeout: 3000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8', env: ENV }, (err, out) => resolve(err ? null : out));
    });
}

const WIN_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
$last = $null
while ($true) {
  Start-Sleep -Milliseconds 1000
  $t = [System.Windows.Forms.Clipboard]::GetText()
  if ($t -ne $last) {
    $last = $t
    if ($t) { [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))) } else { [Console]::Out.WriteLine('-') }
    [Console]::Out.Flush()
  }
}`;

/**
 * @param {{onText:(text:string)=>void, log?:Function, intervalMs?:number}} o
 * @returns {Promise<{running:boolean, method:string, stop:()=>void}>}
 */
export async function startClipboardWatch({ onText, log = () => {}, intervalMs = 1000 }) {
  let last = null;
  let first = true;
  const handle = (txt) => {
    if (txt == null) return;
    if (first) {
      // 启动时剪贴板里已有的内容不算
      first = false;
      last = txt;
      return;
    }
    if (txt === last) return;
    last = txt;
    if (MARK.test(txt)) {
      try {
        onText(txt);
      } catch (e) {
        log(`[clipboard] ${e.message}`);
      }
    }
  };

  if (process.platform === 'win32') {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', WIN_SCRIPT], { windowsHide: true });
    let buf = '';
    ps.stdout.setEncoding('utf8');
    ps.stdout.on('data', (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        handle(line === '-' ? '' : Buffer.from(line, 'base64').toString('utf8'));
      }
    });
    ps.on('error', (e) => log(`[clipboard] PowerShell 启动失败：${e.message}`));
    return { running: true, method: 'powershell', stop: () => ps.kill() };
  }

  let read;
  let method;
  if (process.platform === 'darwin') {
    read = pollReader('pbpaste', []);
    method = 'pbpaste';
  } else if (await which('wl-paste')) {
    read = pollReader('wl-paste', ['--no-newline']);
    method = 'wl-paste';
  } else if (await which('xclip')) {
    read = pollReader('xclip', ['-o', '-selection', 'clipboard']);
    method = 'xclip';
  } else if (await which('xsel')) {
    read = pollReader('xsel', ['--clipboard', '--output']);
    method = 'xsel';
  } else {
    log('[clipboard] 没找到 wl-paste / xclip / xsel，复制即保存不可用');
    return { running: false, method: 'none', stop: () => {} };
  }

  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      handle(await read());
    } finally {
      busy = false;
    }
  }, intervalMs);
  timer.unref?.();
  handle(await read());
  return { running: true, method, stop: () => clearInterval(timer) };
}

/** 往剪贴板里写字 */
export function writeClipboard(text) {
  return new Promise((resolve, reject) => {
    let cmd;
    let args = [];
    if (process.platform === 'darwin') cmd = 'pbcopy';
    else if (process.platform === 'win32') {
      cmd = 'powershell.exe';
      args = ['-NoProfile', '-NonInteractive', '-STA', '-Command', '$t = [Console]::In.ReadToEnd(); Set-Clipboard -Value $t'];
    } else {
      cmd = 'sh';
      args = ['-c', 'command -v wl-copy >/dev/null && exec wl-copy || command -v xclip >/dev/null && exec xclip -selection clipboard || exec xsel --clipboard --input'];
    }
    const p = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, env: ENV });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`复制失败（${code}）`))));
    p.stdin.end(text, 'utf8');
  });
}
