// 项目文件的格式：普通 Markdown，人能直接打开改。
//
// # 副业计划书
//
// - 关键词：副业, 计划书
// - 状态：进行中
// - 更新：2026-12-05 14:30 · 豆包
//
// ## 进度
// ## 下一步
// ## 卡点
// ## 定了的事
// ## 记录
//
// 用户自己加的段落（比如 “## 背景”）原样保留。

import { trimBlankLines } from './text.mjs';

export const SECTION_TITLES = {
  progress: ['进度', 'Progress'],
  next: ['下一步', 'Next'],
  blockers: ['卡点', 'Blockers'],
  decisions: ['定了的事', 'Decisions'],
  log: ['记录', 'Log'],
};
const ORDER = ['progress', 'next', 'blockers', 'decisions', 'log'];

export const META_LABELS = {
  keywords: ['关键词', 'Keywords'],
  status: ['状态', 'Status'],
  updated: ['更新', 'Updated'],
};

export const STATUS = {
  active: ['进行中', 'active'],
  archived: ['已归档', 'archived'],
};

const li = (lang) => (lang === 'en' ? 1 : 0);

function keyOfTitle(title) {
  const t = title.trim().toLowerCase();
  for (const [k, names] of Object.entries(SECTION_TITLES)) {
    if (names.some((n) => n.toLowerCase() === t)) return k;
  }
  return null;
}

function keyOfMeta(label) {
  const t = label.trim().toLowerCase();
  for (const [k, names] of Object.entries(META_LABELS)) {
    if (names.some((n) => n.toLowerCase() === t)) return k;
  }
  return null;
}

export function parseProject(md, fallbackName = '') {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const doc = { name: fallbackName, meta: [], preamble: [], sections: [] };
  let cur = null;
  let sawH1 = false;
  for (const line of lines) {
    if (!cur && !sawH1) {
      const h1 = /^#\s+(.+?)\s*#*\s*$/.exec(line);
      if (h1) {
        doc.name = h1[1].trim();
        sawH1 = true;
        continue;
      }
    }
    const h2 = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (h2) {
      cur = { title: h2[1].trim(), key: keyOfTitle(h2[1]), lines: [] };
      doc.sections.push(cur);
      continue;
    }
    if (cur) {
      cur.lines.push(line);
      continue;
    }
    const m = /^\s*(?:[-*>]\s*)?([^\s：:#][^：:]{0,15}?)\s*[：:]\s*(.*)$/.exec(line);
    const mk = m && keyOfMeta(m[1]);
    if (mk && !doc.meta.some((x) => x.key === mk)) {
      doc.meta.push({ key: mk, label: m[1].trim(), value: m[2].trim() });
    } else {
      doc.preamble.push(line);
    }
  }
  for (const s of doc.sections) {
    s.body = trimBlankLines(s.lines).join('\n');
    delete s.lines;
  }
  doc.preamble = trimBlankLines(doc.preamble);
  return doc;
}

export function serializeProject(doc) {
  const out = [`# ${doc.name}`, ''];
  if (doc.meta.length) {
    for (const m of doc.meta) out.push(`- ${m.label}：${m.value}`);
    out.push('');
  }
  if (doc.preamble.length) out.push(...doc.preamble, '');
  for (const s of doc.sections) {
    out.push(`## ${s.title}`, '');
    if (s.body.trim()) out.push(s.body.trim(), '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

export function newProjectDoc(name, lang = 'zh') {
  const i = li(lang);
  return {
    name,
    meta: [
      { key: 'keywords', label: META_LABELS.keywords[i], value: '' },
      { key: 'status', label: META_LABELS.status[i], value: STATUS.active[i] },
      { key: 'updated', label: META_LABELS.updated[i], value: '' },
    ],
    preamble: [],
    sections: ORDER.map((k) => ({ title: SECTION_TITLES[k][i], key: k, body: '' })),
  };
}

export function getField(doc, key) {
  const s = doc.sections.find((x) => x.key === key);
  return s ? s.body : '';
}

export function setField(doc, key, body, lang = 'zh') {
  let s = doc.sections.find((x) => x.key === key);
  if (!s) {
    s = { title: SECTION_TITLES[key][li(lang)], key, body: '' };
    const myRank = ORDER.indexOf(key);
    const at = doc.sections.findIndex((x) => x.key && ORDER.indexOf(x.key) > myRank);
    if (at === -1) doc.sections.push(s);
    else doc.sections.splice(at, 0, s);
  }
  s.body = body;
}

export function getMeta(doc, key) {
  const m = doc.meta.find((x) => x.key === key);
  return m ? m.value : '';
}

export function setMeta(doc, key, value, lang = 'zh') {
  let m = doc.meta.find((x) => x.key === key);
  if (!m) {
    m = { key, label: META_LABELS[key][li(lang)], value: '' };
    doc.meta.push(m);
  }
  m.value = value;
}

export function isArchived(doc) {
  return /归档|archiv|完结|done/i.test(getMeta(doc, 'status'));
}

export function keywordsOf(doc) {
  return getMeta(doc, 'keywords')
    .split(/[,，、;；\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** “2026-12-05 14:30 · 豆包” → { at, source } */
export function parseUpdated(value) {
  const [at, ...rest] = String(value ?? '').split('·');
  return { at: (at || '').trim(), source: rest.join('·').trim() };
}
