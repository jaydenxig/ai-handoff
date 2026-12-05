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

import { splitItems, normKey } from './text.mjs';

const START = /(?:【\s*交接单\s*】|\[\s*交接单\s*\]|【\s*handoff\s*】|\[\s*handoff\s*\])/i;
const END = /^\s*(?:【\s*\/\s*交接单\s*】|\[\s*\/\s*(?:交接单|handoff|关于我|about\s+me)\s*\]|```+|~~~+)\s*$/i;
const PROFILE_START = /(?:【\s*关于我(?:更新)?\s*】|\[\s*关于我(?:更新)?\s*\]|【\s*about\s+me\s*】|\[\s*about\s+me\s*\])/i;
const CTX_INTRO = /(?:以下是我的「交接单」|Below is my Handoff sheet|我在用「交接单」|I use Handoff)/i;
const CTX_RULE_END = /(?:——以下是我这次要说的——|— my message starts here —)/i;
const CTX_RULE_LINE = /(?:【规矩】|\[Rule\]|如果这次聊天让某个项目|If this chat makes real progress|格式如下|Format\s*\(|如果聊出了我新的|If we establish new|<项目名>|<project name>|<新背景或偏好>|<new background)/i;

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

/** 剔除随开场包发送出去的那段「关于我」与模板，避免误抓回来 */
function stripInjectedContext(lines) {
  const out = [];
  let skipping = false;
  let sawRule = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!skipping && CTX_INTRO.test(line)) {
      skipping = true;
      sawRule = false;
      continue;
    }
    if (skipping) {
      if (CTX_RULE_END.test(line)) {
        skipping = false;
        continue;
      }
      if (/【规矩】|\[Rule\]/i.test(line)) sawRule = true;
      if (sawRule && !line.trim() && i + 1 < lines.length && !CTX_RULE_LINE.test(lines[i + 1]) && !PROFILE_START.test(lines[i + 1]) && !START.test(lines[i + 1])) {
        skipping = false;
        continue;
      }
      if (sawRule && !CTX_RULE_LINE.test(line) && /^```/.test(line.trim())) {
        skipping = false;
        out.push(line);
        continue;
      }
      if (sawRule && i === lines.length - 1) {
        skipping = false;
      }
      continue;
    }
    out.push(line);
  }
  return out;
}

/**
 * 从文字里找出【关于我】/ [ABOUT ME] 块并提取干净条目。
 * @returns {string[]}
 */
export function parseProfileBlocks(text) {
  const lines = stripInjectedContext(String(text ?? '').replace(/\r\n?/g, '\n').split('\n'));
  const items = [];
  const seen = new Set();
  const pushItem = (raw) => {
    let s = String(raw ?? '')
      .replace(/^\s*\d{1,4}\s*(?=[-•*·]|\*\*|__)/, '')
      .replace(/^\s*(?:[-*•·]|\d+[.)、])\s+/, '')
      .trim();
    s = s.replace(/^(?:\*\*|__)\s*/, '').replace(/\s*(?:\*\*|__)$/, '').trim();
    if (!s) return;
    if (PLACEHOLDER.test(s) || /<[^>]{1,30}>|＜[^＞]{1,30}＞/.test(s)) return;
    if (NONE.test(s)) return;
    const clean = s.slice(0, 200);
    const k = normKey(clean);
    if (!k || seen.has(k)) return;
    seen.add(k);
    items.push(clean);
  };

  for (let i = 0; i < lines.length; i++) {
    const m = PROFILE_START.exec(lines[i]);
    if (!m) continue;
    const inline = lines[i].slice(m.index + m[0].length).replace(/^[\s:：\-—]+/, '').trim();
    if (inline && !/^```/.test(inline)) pushItem(inline);

    let blank = 0;
    let j = i + 1;
    for (; j < lines.length && j < i + 45; j++) {
      const line = lines[j];
      if (END.test(line)) break;
      if (START.test(line) || PROFILE_START.test(line)) {
        j--;
        break;
      }
      if (!line.trim()) {
        blank++;
        if (blank >= 2) break;
        continue;
      }
      if (LINE_NO.test(line)) continue;
      blank = 0;
      const trimmed = line.replace(LEADING_NO, '').trim();
      if (/^\s*(?:[-*•·]|\d+[.)、])\s+/.test(trimmed) || items.length < 40) {
        pushItem(trimmed);
      }
    }
    i = j;
  }
  return items;
}
