import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parseBlocks, parseProfileBlocks } from '../lib/block.mjs';
import { mergeBlock } from '../lib/merge.mjs';
import { parseProject, getField, serializeProject } from '../lib/format.mjs';
import { matchProject, buildContext, summarize } from '../lib/context.mjs';
import { Store } from '../lib/store.mjs';
import { isNearDuplicate } from '../lib/text.mjs';
import { tr } from '../lib/i18n.mjs';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-test-'));

test('认出标准交接块', () => {
  const text = `好的，定价我建议 99 元。\n\n【交接单】副业计划书\n进度：第二章写完\n下一步：写定价\n卡点：无\n定了的事：目标客户是宝妈；不做直播\n\n还有别的问题随时问我。`;
  const [b, ...rest] = parseBlocks(text);
  assert.equal(rest.length, 0);
  assert.equal(b.name, '副业计划书');
  assert.equal(b.progress, '第二章写完');
  assert.equal(b.next, '写定价');
  assert.equal(b.blockersNone, true);
  assert.deepEqual(b.decisions, ['目标客户是宝妈', '不做直播']);
});

test('认出加粗、列表、项目名另起一行、半角冒号', () => {
  const text = `**【交接单】**\n- **项目**：店铺改版\n- **进度:** 首页做完\n- **下一步**： 改详情页\n- **定了的事**：\n  - 主色用砖红\n  - 不放轮播图`;
  const [b] = parseBlocks(text);
  assert.equal(b.name, '店铺改版');
  assert.equal(b.progress, '首页做完');
  assert.equal(b.next, '改详情页');
  assert.deepEqual(b.decisions, ['主色用砖红', '不放轮播图']);
});

test('英文交接块', () => {
  const [b] = parseBlocks('[HANDOFF] Landing page\nProgress: hero done\nNext: pricing table\nBlockers: none\nDecisions: no carousel; dark mode later');
  assert.equal(b.name, 'Landing page');
  assert.equal(b.progress, 'hero done');
  assert.equal(b.blockersNone, true);
  assert.deepEqual(b.decisions, ['no carousel', 'dark mode later']);
});

test('开场包里的模板（占位符）不会被当成交接块', () => {
  for (const lang of ['zh', 'en']) {
    assert.deepEqual(parseBlocks(tr(lang).rulesPaste), []);
  }
  const ctx = buildContext({ profileMd: '# 关于我\n我是谁', projects: [], mode: 'overview' });
  assert.deepEqual(parseBlocks(ctx), []);
});

test('一段话里有两个交接块', () => {
  const blocks = parseBlocks('【交接单】A项目\n进度：一\n\n【交接单】B项目\n进度：二\n下一步：三');
  assert.deepEqual(blocks.map((b) => b.name), ['A项目', 'B项目']);
  assert.equal(blocks[1].next, '三');
});

test('代码块结尾和后面的正文不会混进来', () => {
  const [b] = parseBlocks('```\n【交接单】小说\n进度：第三章\n```\n下一步：这一行不属于交接块');
  assert.equal(b.progress, '第三章');
  assert.equal(b.next, undefined);
});

test('合并：新建、替换、定了的事去重累加、没变化不写', () => {
  const r1 = mergeBlock(null, { name: '小说', progress: '第一章', decisions: ['主角叫阿青'] }, { source: '豆包' });
  assert.equal(r1.created, true);
  const d1 = parseProject(r1.md);
  assert.equal(getField(d1, 'progress'), '第一章');

  const r2 = mergeBlock(r1.md, { name: '小说', progress: '第二章', next: '写反派', decisions: ['主角叫阿青', '结局是开放式'] }, { source: 'DeepSeek' });
  assert.equal(r2.changed, true);
  const d2 = parseProject(r2.md);
  assert.equal(getField(d2, 'progress'), '第二章');
  assert.equal(getField(d2, 'decisions'), '- 主角叫阿青\n- 结局是开放式');
  assert.match(getField(d2, 'log').split('\n')[0], /DeepSeek：第二章 → 下一步：写反派/);

  const r3 = mergeBlock(r2.md, { name: '小说', progress: '第二章', decisions: ['主角叫阿青'] }, { source: 'Kimi' });
  assert.equal(r3.changed, false);
});

test('用户自己加的段落在合并后保留', () => {
  const md = '# 小说\n\n## 背景\n这是我自己写的背景\n\n## 进度\n\n第一章\n';
  const r = mergeBlock(md, { name: '小说', progress: '第二章' }, {});
  assert.match(r.md, /## 背景\n\n这是我自己写的背景/);
  assert.equal(getField(parseProject(r.md), 'progress'), '第二章');
  assert.equal(serializeProject(parseProject(r.md)), r.md);
});

test('从用户的话里猜项目', () => {
  const projects = [
    { name: '副业计划书', keywords: ['宝妈'], archived: false },
    { name: '店铺改版', keywords: [], archived: false },
    { name: '旧项目', keywords: [], archived: true },
  ];
  assert.equal(matchProject('继续写我的副业计划', projects), '副业计划书');
  assert.equal(matchProject('给宝妈的定价怎么定', projects), '副业计划书');
  assert.equal(matchProject('详情页还是用店铺改版那套风格', projects), '店铺改版');
  assert.equal(matchProject('今天天气怎么样', projects), null);
  assert.equal(matchProject('旧项目还要吗', projects), null);
});

test('Store：自动新建、更新、撤销、开场包', () => {
  const dir = tmpDir();
  const s = new Store(dir).ensure();
  assert.ok(fs.existsSync(path.join(dir, 'profile.md')));

  const r1 = s.capture('【交接单】副业计划书\n进度：第一章\n下一步：写第二章', '豆包');
  assert.deepEqual(r1.results, [{ project: '副业计划书', created: true, changed: true }]);

  const r2 = s.capture('【交接单】副业计划书\n进度：第二章写完\n下一步：写定价', 'Kimi');
  assert.equal(r2.results[0].created, false);
  assert.equal(s.findProject('副业计划书').progress, '第二章写完');

  s.undo('副业计划书');
  assert.equal(s.findProject('副业计划书').progress, '第一章');

  s.undo('副业计划书');
  assert.equal(s.findProject('副业计划书'), null, '最早是自动新建的，再撤销就删掉');
  s.undo('副业计划书');
  assert.equal(s.findProject('副业计划书').progress, '第一章', '删掉的还能找回来');

  s.writeProfile('# 关于我\n\n<!-- 提示 -->\n我是做跨境电商的\n');
  const auto = s.context({ mode: 'auto', text: '副业计划的定价怎么定' });
  assert.equal(auto.mode, 'project');
  assert.equal(auto.project, '副业计划书');
  assert.match(auto.text, /【关于我】\n我是做跨境电商的/);
  assert.doesNotMatch(auto.text, /提示/);
  assert.match(auto.text, /【项目：副业计划书】/);
  assert.match(auto.text, /进度：第一章/);

  const ov = s.context({ mode: 'auto', text: '今天天气' });
  assert.equal(ov.mode, 'overview');
  assert.match(ov.text, /· 副业计划书：第一章 → 下一步：写第二章/);

  s.setConfig({ fallback: 'none' });
  assert.equal(s.context({ mode: 'auto', text: '今天天气' }).text, '');
});

test('Store：项目名模糊对上已有项目，不会重复新建', () => {
  const s = new Store(tmpDir()).ensure();
  s.capture('【交接单】副业计划书\n进度：一', 'A');
  s.capture('【交接单】「副业计划书」\n进度：二', 'B');
  s.capture('【交接单】副业计划\n进度：三', 'C');
  const list = s.listProjects();
  assert.equal(list.length, 1);
  assert.equal(list[0].progress, '三');
});

test('Store：文件名里的非法字符不影响项目名', () => {
  const s = new Store(tmpDir()).ensure();
  s.capture('【交接单】A/B 测试: 首页\n进度：做了一半', 'X');
  const [p] = s.listProjects();
  assert.equal(p.name, 'A/B 测试: 首页');
  assert.ok(!p.file.includes('/'));
});

test('summarize 读出概要', () => {
  const r = mergeBlock(null, { name: '小说', progress: '第一章', next: '第二章', decisions: ['A', 'B'] }, { source: '豆包', now: new Date(2026, 11, 5, 9, 3) });
  const s = summarize(r.md);
  assert.equal(s.updatedAt, '2026-12-05 09:03');
  assert.equal(s.source, '豆包');
  assert.deepEqual(s.decisions, ['A', 'B']);
});

test('代码块带行号也能认出交接块（千问的样子）', () => {
  const text = '1\n【交接单】店铺首页改版\n\n2\n进度：首屏方案确认可行\n\n3\n下一步：详情页模板\n\n4\n卡点：无\n\n5\n定了的事：首屏单图加卖点';
  const [b] = parseBlocks(text);
  assert.equal(b.name, '店铺首页改版');
  assert.equal(b.progress, '首屏方案确认可行');
  assert.equal(b.next, '详情页模板');
  assert.equal(b.blockersNone, true);
  assert.deepEqual(b.decisions, ['首屏单图加卖点']);
  const [c] = parseBlocks('1【交接单】副业\n2进度：写完第三章\n3下一步：定价');
  assert.equal(c.name, '副业');
  assert.equal(c.progress, '写完第三章');
  assert.equal(c.next, '定价');
});

test('parseProfileBlocks：认出【关于我】与 [ABOUT ME]，跳过开场包和占位符', () => {
  const ctx = buildContext({ profileMd: '# 关于我\n- 我在做跨境电商\n', projects: [], mode: 'overview' });
  assert.deepEqual(parseProfileBlocks(ctx), [], '开场包本身里的【关于我】不得被误抓');

  const mixed = `${ctx}\n\n好的，记住啦：\n\`\`\`\n【关于我】\n- 职业：独立开发者\n- 沟通偏好：先给结论再给步骤\n- <新背景或偏好>\n\n【交接单】新项目\n进度：起步\n\`\`\``;
  assert.deepEqual(parseProfileBlocks(mixed), ['职业：独立开发者', '沟通偏好：先给结论再给步骤']);

  assert.deepEqual(parseProfileBlocks('1\n[ABOUT ME]\n2 - Runs an indie studio\n3 - Prefers concise bullets'), [
    'Runs an indie studio',
    'Prefers concise bullets',
  ]);
});

test('Store：同时捕获【关于我】和多个项目，支持键更新与撤销', () => {
  const s = new Store(tmpDir()).ensure();
  assert.equal(s.profileIsEmpty(), true);

  const r1 = s.capture(
    `【关于我】
- 职业：跨境电商卖家
- 回答先给结论

【交接单】选品手册
进度：刚起步
下一步：调研家居品类

【交接单】短视频脚本
进度：第一集大纲完成`,
    '豆包',
  );
  assert.equal(r1.profile.changed, true);
  assert.equal(r1.results.length, 2);
  assert.equal(s.profileIsEmpty(), false);
  assert.match(s.readProfile(), /职业：跨境电商卖家/);

  // 同键更新 + 去重追加
  const r2 = s.capture(`【关于我】\n- 职业：AI 创业与内容创作者\n- 回答先给结论\n- 不懂复杂代码`, 'DeepSeek');
  assert.equal(r2.profile.changed, true);
  assert.deepEqual(r2.profile.updated, ['职业：AI 创业与内容创作者']);
  assert.deepEqual(r2.profile.added, ['不懂复杂代码']);
  assert.doesNotMatch(s.readProfile(), /跨境电商卖家/);
  assert.match(s.readProfile(), /AI 创业与内容创作者/);

  // 撤销「关于我」回到上一个版本
  const u = s.undo('__profile__');
  assert.equal(u.profile, true);
  assert.match(s.readProfile(), /跨境电商卖家/);

  // 近义/包含句去重：更完整的一句替换旧句，不再重复追加
  assert.equal(isNearDuplicate('请始终使用简体中文与我交流', '始终使用简体中文交流'), true);
  const s2 = new Store(tmpDir()).ensure();
  s2.updateProfileItems(['请用简体中文回复', '先给结论再解释原因']);
  const dup = s2.updateProfileItems(['请用简体中文回复']);
  assert.equal(dup.changed, false);
  const upg = s2.updateProfileItems(['回答先给结论再解释原因，善用类比']);
  assert.equal(upg.changed, true);
  assert.equal(upg.updated.length, 1);
  assert.equal(upg.added.length, 0);
});
