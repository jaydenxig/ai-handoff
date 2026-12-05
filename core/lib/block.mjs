// 从任意一段文字里找出“交接块”。
//
// 【交接单】副业计划书
// 进度：第二章写完
// 下一步：写定价
// 卡点：无
// 定了的事：目标客户是宝妈；不做直播
//
// AI 写出来的东西五花八门：加粗、列表符号、全角半角冒号、项目名另起一行……
// 这里尽量都认。模板里的占位符（<项目名> 这种）一律不当真。

import { splitItems } from './text.mjs';

const START = /(?:【\s*交接单\s*】|\[\s*交接单\s*\]|【\s*handoff\s*】|\[\s*handoff\s*\])/i;
const END = /^\s*(?:【\s*\/\s*交接单\s*】|\[\s*\/\s*(?:交接单|handoff)\s*\]|```+|~~~+)\s*$/i;

const ALIASES = {
  name: ['项目名称', '项目名', '项目', 'project'],
  progress: ['当前进度', '现在进度', '进展', '进度', 'progress', 'status'],
  next: ['下一步计划', '下一步', '接下来', 'next steps', 'next step', 'next'],
  blockers: ['卡点', '卡在哪', '卡住的地方', '阻碍', '问题', 'blockers', 'blocker', 'blocked'],
  decisions: ['定了的事', '定下的事', '已确定', '已决定', '已定', '决定', 'decisions', 'decided'],
  keywords: ['关键词', 'keywords'],
  notes: ['备注', 'notes', 'note'],
};

const ALIAS_TO_KEY = new Map();
for (const [k, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_TO_KEY.set(a.toLowerCase(), k);
const ALIAS_RE = [...ALIAS_TO_KEY.keys()]
  .sort((a, b) => b.length - a.length)
  .map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const FIELD = new RegExp(
  `^\\s*(?:[-*•·]\\s*)?(?:\\*\\*|__)?\\s*(${ALIAS_RE})\\s*(?:\\*\\*|__)?\\s*[：:]\\s*(?:\\*\\*|__)?\\s*(.*)$`,
  'i',
);

const PLACEHOLDER = /^\s*[<＜〈《][^>＞〉》]*[>＞〉》]\s*$/;
const NONE = /^\s*(无|没有|暂无|none|n\/?a|-|—+)\s*[。.]?\s*$/i;

function cleanValue(v) {
  let s = String(v ?? '').trim();
  s = s.replace(/^(?:\*\*|__)\s*/, '').replace(/\s*(?:\*\*|__)$/, '').trim();
  return s;
}

function cleanName(raw) {
  let s = String(raw ?? '')
    .replace(/[*_`#]/g, '')
    .replace(/^[\s:：\-—·|]+/, '')
    .replace(/^(?:项目名称|项目名|项目|project)\s*[：:]\s*/i, '')
    .trim();
  s = s.replace(/^[「『“"'《【\[]+/, '').replace(/[」』”"'》】\]]+$/, '').trim();
  s = s.replace(/[。.，,：:；;]+$/, '').trim();
  if (PLACEHOLDER.test(s) || /^(项目名|项目名称|project name)$/i.test(s)) return '';
  return s.slice(0, 40);
}

// 有的网站代码块带行号：行号要么单独占一行，要么粘在字段前面（"2进度：…"）
const LINE_NO = /^\s*\d{1,4}\s*$/;
const LEADING_NO = /^\s*\d{1,4}\s*/;

function matchField(line) {
  const m = FIELD.exec(line) || FIELD.exec(line.replace(LEADING_NO, ''));
  if (!m) return null;
  return { key: ALIAS_TO_KEY.get(m[1].toLowerCase()), value: cleanValue(m[2]) };
}

function add(prev, v) {
  if (!v) return prev || '';
  return prev ? `${prev}\n${v}` : v;
}

/**
 * @returns {Array<{name:string, progress?:string, next?:string, blockers?:string, blockersNone?:boolean, decisions?:string[], keywords?:string[], notes?:string}>}
 */
export function parseBlocks(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const m = START.exec(lines[i]);
    if (!m) continue;
    const raw = { name: cleanName(lines[i].slice(m.index + m[0].length)), fields: {} };
    let lastKey = null;
    let blank = 0;
    let j = i + 1;
    for (; j < lines.length && j < i + 80; j++) {
      const line = lines[j];
      if (END.test(line)) break;
      if (START.test(line)) {
        j--;
        break;
      }
      if (!line.trim()) {
        blank++;
        if (blank >= 2) break;
        continue;
      }
      if (LINE_NO.test(line)) continue;
      const f = matchField(line);
      if (f) {
        blank = 0;
        lastKey = f.key;
        if (f.key === 'name') {
          if (!raw.name) raw.name = cleanName(f.value);
        } else {
          raw.fields[f.key] = add(raw.fields[f.key], f.value);
        }
        continue;
      }
      const isListLine = /^\s*(?:[-*•·]|\d+[.)、])\s+/.test(line);
      if (lastKey && lastKey !== 'name' && (blank === 0 || isListLine)) {
        blank = 0;
        raw.fields[lastKey] = add(raw.fields[lastKey], line.trim());
        continue;
      }
      break;
    }
    i = j;
    const b = normalize(raw);
    if (b) blocks.push(b);
  }
  return blocks;
}

function normalize(raw) {
  if (!raw.name) return null;
  const out = { name: raw.name };
  const f = raw.fields;
  for (const k of ['progress', 'next', 'notes']) {
    const v = (f[k] || '').trim();
    if (v && !PLACEHOLDER.test(v)) out[k] = v;
  }
  if (f.blockers) {
    const v = f.blockers.trim();
    if (NONE.test(v)) out.blockersNone = true;
    else if (!PLACEHOLDER.test(v)) out.blockers = v;
  }
  if (f.decisions) {
    const items = splitItems(f.decisions).filter((x) => !PLACEHOLDER.test(x) && !NONE.test(x));
    if (items.length) out.decisions = items;
  }
  if (f.keywords) {
    const kws = f.keywords
      .split(/[,，、;；\s]+/)
      .map((x) => x.trim())
      .filter((x) => x && !PLACEHOLDER.test(x));
    if (kws.length) out.keywords = kws;
  }
  const hasContent = out.progress || out.next || out.blockers || out.blockersNone || out.decisions;
  return hasContent ? out : null;
}
