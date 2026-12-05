import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { discoverLocalSources, extractItemsFromMarkdown } from '../lib/discover.mjs';

test('extractItemsFromMarkdown：提取有效条目并过滤代码块和敏感信息', () => {
  const md = `---
title: test
---
# 个人设定
<!-- 注释忽略 -->
- 我是经济学硕士，现在全职做 AI 产品
- 回答风格：先给结论，多用类比
- OPENAI_API_KEY=sk-1234567890abcdef12345
- github_token: ghp_abcdefghijklmnopqrstuvwxyz123456
\`\`\`bash
echo "secret command"
\`\`\`
`;
  const items = extractItemsFromMarkdown(md);
  assert.deepEqual(items, ['我是经济学硕士，现在全职做 AI 产品', '回答风格：先给结论，多用类比']);
});

test('discoverLocalSources：只读扫描假家目录中的 AI 规则文件且不改动源文件', () => {
  const prevHome = process.env.HANDOFF_HOME;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-discover-'));
  process.env.HANDOFF_HOME = home;
  try {
    const claudeDir = path.join(home, '.claude');
    const codexDir = path.join(home, '.codex');
    const agyRulesDir = path.join(home, '.gemini', 'config', 'plugins', 'me', 'rules');
    fs.mkdirSync(claudeDir, { recursive: true });
    fs.mkdirSync(codexDir, { recursive: true });
    fs.mkdirSync(agyRulesDir, { recursive: true });

    const claudeFile = path.join(claudeDir, 'CLAUDE.md');
    const claudeContent = '# 全局规则\n- 全程用简体中文沟通\n- sk-proj-secret1234567890\n';
    fs.writeFileSync(claudeFile, claudeContent);

    fs.writeFileSync(path.join(codexDir, 'AGENTS.md'), '- 提交代码前必须先跑测试\n');
    fs.writeFileSync(path.join(agyRulesDir, 'AGENTS.md'), '- 修改任何脚本都要先在隔离目录验证\n');

    const sources = discoverLocalSources();
    assert.equal(sources.length, 3);
    assert.ok(sources.some((s) => s.source === 'Claude Code' && s.items.includes('全程用简体中文沟通')));
    assert.ok(sources.some((s) => s.source === 'Codex' && s.items.includes('提交代码前必须先跑测试')));
    assert.ok(sources.some((s) => s.source === 'Antigravity' && s.items.includes('修改任何脚本都要先在隔离目录验证')));

    // 敏感行不得被提取，原文件一字未动
    const allItems = sources.flatMap((s) => s.items);
    assert.ok(!allItems.some((x) => x.includes('sk-proj')));
    assert.equal(fs.readFileSync(claudeFile, 'utf8'), claudeContent);
  } finally {
    if (prevHome === undefined) delete process.env.HANDOFF_HOME;
    else process.env.HANDOFF_HOME = prevHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
