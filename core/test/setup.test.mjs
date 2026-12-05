import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = path.join(ROOT, 'core', 'cli.mjs');

function appSupportDir(home, ...parts) {
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', ...parts);
  if (process.platform === 'win32') return path.join(home, 'AppData', 'Roaming', ...parts);
  return path.join(home, '.config', ...parts);
}

function runCli(home, args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, HANDOFF_HOME: home, HANDOFF_NO_EXEC: '1' },
    encoding: 'utf8',
  });
}

test('setup：自动接入 Cursor/Trae/Trae CN、修改前备份、跳过坏 JSON，uninstall 清理干净且保留档案', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-setup-'));
  try {
    const cursorDir = path.join(home, '.cursor');
    const cursorFile = path.join(cursorDir, 'mcp.json');
    fs.mkdirSync(cursorDir, { recursive: true });
    fs.writeFileSync(cursorFile, JSON.stringify({ mcpServers: { other: { command: 'echo', args: ['hi'] } } }, null, 2));

    const traeDir = appSupportDir(home, 'Trae', 'User');
    const traeFile = path.join(traeDir, 'mcp.json');
    fs.mkdirSync(traeDir, { recursive: true });

    const traeCnDir = appSupportDir(home, 'Trae CN', 'User');
    const traeCnFile = path.join(traeCnDir, 'mcp.json');
    fs.mkdirSync(traeCnDir, { recursive: true });

    const windsurfDir = path.join(home, '.codeium', 'windsurf');
    const windsurfFile = path.join(windsurfDir, 'mcp_config.json');
    fs.mkdirSync(windsurfDir, { recursive: true });
    const badRaw = '{ broken json !!!';
    fs.writeFileSync(windsurfFile, badRaw);

    const r = runCli(home, ['setup', '--no-autostart', '--no-open']);
    assert.equal(r.status, 0, r.stderr);

    const cursorCfg = JSON.parse(fs.readFileSync(cursorFile, 'utf8'));
    assert.ok(cursorCfg.mcpServers['ai-handoff'], 'Cursor 应写入 ai-handoff');
    assert.deepEqual(cursorCfg.mcpServers.other, { command: 'echo', args: ['hi'] }, '原有 MCP 项必须保留');
    const cursorBaks = fs.readdirSync(cursorDir).filter((f) => f.startsWith('mcp.json.bak-ai-handoff-'));
    assert.equal(cursorBaks.length, 1, '修改已有配置前应生成备份');

    const traeCfg = JSON.parse(fs.readFileSync(traeFile, 'utf8'));
    assert.ok(traeCfg.mcpServers['ai-handoff'], 'Trae 应写入 ai-handoff');

    const traeCnCfg = JSON.parse(fs.readFileSync(traeCnFile, 'utf8'));
    assert.ok(traeCnCfg.mcpServers['ai-handoff'], 'Trae CN 应写入 ai-handoff');

    assert.equal(fs.readFileSync(windsurfFile, 'utf8'), badRaw, '坏 JSON 配置文件必须原封不动');
    assert.match(r.stdout, /Windsurf/);

    const dataDir = path.join(home, 'AI-Handoff');
    assert.ok(fs.existsSync(path.join(dataDir, 'profile.md')), '应建好档案目录');

    const u = runCli(home, ['uninstall']);
    assert.equal(u.status, 0, u.stderr);

    const cursorAfter = JSON.parse(fs.readFileSync(cursorFile, 'utf8'));
    assert.equal(cursorAfter.mcpServers['ai-handoff'], undefined, 'uninstall 应移除 ai-handoff');
    assert.deepEqual(cursorAfter.mcpServers.other, { command: 'echo', args: ['hi'] }, 'uninstall 不得删掉其他 MCP');
    assert.equal(JSON.parse(fs.readFileSync(traeFile, 'utf8')).mcpServers['ai-handoff'], undefined);
    assert.equal(JSON.parse(fs.readFileSync(traeCnFile, 'utf8')).mcpServers['ai-handoff'], undefined);
    assert.ok(fs.existsSync(path.join(dataDir, 'profile.md')), '默认卸载应保留档案');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
