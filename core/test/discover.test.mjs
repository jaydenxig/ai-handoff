import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { discoverLocalSources, discoverLocalSummary, extractItemsFromMarkdown } from '../lib/discover.mjs';
import { buildOrganizePrompt, runCliOrganize } from '../lib/organize.mjs';
import { Store } from '../lib/store.mjs';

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

    // 跨文件近似句合并测试
    fs.writeFileSync(path.join(home, '.gemini', 'GEMINI.md'), '- 全程用简体中文沟通，回答先给结论\n- 我在做跨境电商家居项目\n');
    const summary = discoverLocalSummary();
    assert.ok(summary.deduped >= 1, '应至少合并一条跨文件近义重复句');
    const mergedAll = summary.sources.flatMap((s) => s.items);
    assert.equal(mergedAll.filter((x) => x.includes('简体中文')).length, 1, '近义中文只保留更全的一条');
    assert.ok(mergedAll.some((x) => x.includes('全程用简体中文沟通，回答先给结论')));

    const prompt = buildOrganizePrompt(summary.sources, 'zh', { includeWebMemory: true });
    assert.match(prompt, /语义去重/);
    assert.match(prompt, /【关于我】/);
  } finally {
    if (prevHome === undefined) delete process.env.HANDOFF_HOME;
    else process.env.HANDOFF_HOME = prevHome;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('runCliOrganize：用模拟本机 AI CLI 语义去重并拆项目入库，超时安全兜底', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-org-'));
  const prevBin = process.env.HANDOFF_TEST_AI_BIN;
  try {
    const cliScript = path.join(dir, 'fake-ai.mjs');
    fs.writeFileSync(
      cliScript,
      `#!${process.execPath}
let stdin = '';
process.stdin.on('data', c => stdin += c);
process.stdin.on('end', () => {
  if (stdin.includes('TRIGGER_TIMEOUT')) return setTimeout(() => {}, 5000);
  console.log(\`整理好了：\\n\\n\\\`\\\`\\\`\\n【关于我】\\n- AI 创业者，账号「赢政用AI」\\n- 回答先给结论\\n\\n【交接单】选品小助手\\n进度：已完成初版\\n下一步：上线内测\\n\\n【交接单】财经动画\\n进度：第二集脚本定稿\\n\\\`\\\`\\\`\`);
});
`,
    );
    fs.chmodSync(cliScript, 0o755);
    process.env.HANDOFF_TEST_AI_BIN = cliScript;

    const store = new Store(path.join(dir, 'data')).ensure();
    const sources = [{ id: 'c', source: 'Claude Code', label: 'Claude', displayPath: '~/.claude/CLAUDE.md', items: ['我是AI创业者', '在做选品小助手'] }];
    const r = await runCliOrganize({ store, sources, lang: 'zh', timeoutMs: 5000 });
    assert.equal(r.ok, true);
    assert.equal(r.profile.changed, true);
    assert.equal(r.results.length, 2);
    assert.match(store.readProfile(), /赢政用AI/);
    assert.ok(store.findProject('选品小助手'));
    assert.ok(store.findProject('财经动画'));

    const timeoutRes = await runCliOrganize({
      store,
      sources: [{ id: 't', source: 'T', label: 'T', displayPath: '~/t.md', items: ['TRIGGER_TIMEOUT'] }],
      timeoutMs: 200,
    });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.reason, 'timeout');
  } finally {
    if (prevBin === undefined) delete process.env.HANDOFF_TEST_AI_BIN;
    else process.env.HANDOFF_TEST_AI_BIN = prevBin;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
