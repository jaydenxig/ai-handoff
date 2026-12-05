// 系统通知：复制即保存成功后告诉用户一声。失败就算了，不影响主流程。
import { execFile, spawn } from 'node:child_process';

const asString = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

export function notify(title, body) {
  try {
    if (process.platform === 'darwin') {
      execFile('osascript', ['-e', `display notification ${asString(body)} with title ${asString(title)}`], () => {});
    } else if (process.platform === 'win32') {
      const script = [
        'Add-Type -AssemblyName System.Windows.Forms',
        'Add-Type -AssemblyName System.Drawing',
        '$n = New-Object System.Windows.Forms.NotifyIcon',
        '$n.Icon = [System.Drawing.SystemIcons]::Information',
        '$n.Visible = $true',
        '$n.ShowBalloonTip(4000, $env:HANDOFF_N_TITLE, $env:HANDOFF_N_BODY, "Info")',
        'Start-Sleep -Seconds 5',
        '$n.Dispose()',
      ].join('; ');
      spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        env: { ...process.env, HANDOFF_N_TITLE: title, HANDOFF_N_BODY: body },
        windowsHide: true,
        detached: true,
        stdio: 'ignore',
      }).unref();
    } else {
      execFile('notify-send', [title, body], () => {});
    }
  } catch {}
}
