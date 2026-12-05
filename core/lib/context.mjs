// 拼“开场包”：开新对话时塞给 AI 的那段话。
// 原则：短。AI 只需要知道“我是谁、做到哪、下一步”，历史记录不送。

import { parseProject, getField, isArchived, keywordsOf, getMeta, parseUpdated } from './format.mjs';
import { stripComments, normKey, bigrams, truncate, splitItems } from './text.mjs';
import { tr } from './i18n.mjs';

const PROFILE_MAX = 2000;
const FIELD_MAX = 600;
const DECISIONS_MAX = 12;
const OVERVIEW_MAX = 8;

export function profileBody(profileMd) {
  const body = stripComments(profileMd)
    .replace(/\r\n?/g, '\n')
    .replace(/^#\s+.*$/m, '')
    .trim();
  return body.length > PROFILE_MAX ? body.slice(0, PROFILE_MAX) + '…' : body;
}

/** 项目的摘要信息，供列表、匹配、概览用 */
export function summarize(md, fallbackName) {
  const doc = parseProject(md, fallbackName);
  const upd = parseUpdated(getMeta(doc, 'updated'));
  return {
    name: doc.name,
    archived: isArchived(doc),
    keywords: keywordsOf(doc),
    progress: getField(doc, 'progress'),
    next: getField(doc, 'next'),
    blockers: getField(doc, 'blockers'),
    decisions: splitItems(getField(doc, 'decisions')),
    updatedAt: upd.at,
    source: upd.source,
  };
}

/** 从用户要说的话里猜他在聊哪个项目。猜不出返回 null。 */
export function matchProject(text, projects) {
  const t = normKey(text);
  if (!t) return null;
  const tb = bigrams(text);
  let best = null;
  for (const p of projects) {
    if (p.archived) continue;
    let score = 0;
    const nk = normKey(p.name);
    if (nk.length >= 2 && t.includes(nk)) score += 10 + nk.length;
    for (const kw of p.keywords || []) {
      const k = normKey(kw);
      if (k.length >= 2 && t.includes(k)) score += 4 + k.length;
    }
    const bg = bigrams(p.name);
    if (bg.size >= 2) {
      let hit = 0;
      for (const b of bg) if (tb.has(b)) hit++;
      const ratio = hit / bg.size;
      if (ratio >= 0.5) score += Math.round(ratio * 8);
    }
    if (score > 0 && (!best || score > best.score)) best = { name: p.name, score };
  }
  return best && best.score >= 4 ? best.name : null;
}

function fieldLines(p, t) {
  const out = [];
  const clip = (s) => (s.length > FIELD_MAX ? s.slice(0, FIELD_MAX) + '…' : s);
  if (p.progress) out.push(`${t.labels.progress}：${clip(p.progress)}`);
  if (p.next) out.push(`${t.labels.next}：${clip(p.next)}`);
  if (p.blockers) out.push(`${t.labels.blockers}：${clip(p.blockers)}`);
  if (p.decisions?.length) out.push(`${t.labels.decisions}：${p.decisions.slice(-DECISIONS_MAX).join(t.sep)}`);
  return out.map((l) => (t === tr('en') ? l.replace('：', ': ') : l));
}

/**
 * @param {object} o
 * @param {string} o.profileMd
 * @param {Array} o.projects  summarize() 的结果
 * @param {'project'|'overview'|'profile'|'rules'|'none'} o.mode
 * @param {string} [o.project]
 * @param {'paste'|'mcp'} [o.channel]
 * @param {boolean} [o.divider]  末尾加“以下是我这次要说的”
 * @param {'before'|'after'} [o.position]  放在用户的话前面（手动粘贴）还是后面（插件自动加）
 */
export function buildContext({ profileMd = '', projects = [], mode = 'overview', project, lang = 'zh', channel = 'paste', divider = true, position = 'before' }) {
  if (mode === 'none') return '';
  const t = tr(lang);
  const parts = [];
  const profile = mode === 'rules' ? '' : profileBody(profileMd);
  const active = projects.filter((p) => !p.archived);

  let projectPart = '';
  if (mode === 'project') {
    const p = projects.find((x) => normKey(x.name) === normKey(project));
    if (p) {
      const head = t.project(p.name) + (p.updatedAt ? t.updated(p.updatedAt, p.source) : '');
      const lines = fieldLines(p, t);
      projectPart = [head, ...(lines.length ? lines : [lang === 'en' ? '(nothing recorded yet)' : '（还没有记录）'])].join('\n');
    }
  } else if (mode === 'overview' && active.length) {
    const list = [...active]
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, OVERVIEW_MAX)
      .map((p) => {
        let s = `· ${p.name}`;
        const bits = [];
        if (p.progress) bits.push(truncate(p.progress, 80));
        if (p.next) bits.push(`${t.nextShort}：${truncate(p.next, 60)}`);
        if (bits.length) s += (lang === 'en' ? ': ' : '：') + bits.join(' → ');
        return lang === 'en' ? s.replace(/：/g, ': ') : s;
      });
    projectPart = [t.overview, ...list].join('\n');
  }

  const hasData = profile || projectPart;
  const after = position === 'after' && channel === 'paste';
  if (after) parts.push(hasData ? t.introAfter : t.introAfterEmpty);
  else parts.push(hasData ? t.intro : t.introEmpty);
  if (profile) parts.push(`${t.profile}\n${profile}`);
  if (projectPart) parts.push(projectPart);
  parts.push(channel === 'mcp' ? t.rulesMcp : t.rulesPaste);
  if (divider && channel === 'paste' && !after) parts.push(t.divider);
  return parts.join('\n\n');
}
