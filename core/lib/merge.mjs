// 把一个交接块合并进项目文件。
// 进度 / 下一步 / 卡点：用新的替换旧的（它们描述的是“现在”）。
// 定了的事、关键词：只往上加，不删（删由人来做）。
// 记录：每次合并记一行，最新的在最上面，最多留 30 行。

import {
  parseProject,
  serializeProject,
  newProjectDoc,
  getField,
  setField,
  setMeta,
  getMeta,
  keywordsOf,
} from './format.mjs';
import { nowStamp, normKey, splitItems, formatList, truncate } from './text.mjs';
import { tr } from './i18n.mjs';

const LOG_KEEP = 30;

export function mergeBlock(md, block, { source = '', lang = 'zh', name, now = new Date() } = {}) {
  const t = tr(lang);
  const created = !md;
  const doc = md ? parseProject(md, name || block.name) : newProjectDoc(name || block.name, lang);
  let changed = created;

  const replace = (key, value) => {
    if (value == null) return;
    if (getField(doc, key).trim() !== value.trim()) {
      setField(doc, key, value, lang);
      changed = true;
    }
  };

  replace('progress', block.progress);
  replace('next', block.next);
  if (block.blockersNone) replace('blockers', t.none);
  else replace('blockers', block.blockers);

  if (block.decisions?.length) {
    const have = splitItems(getField(doc, 'decisions'));
    const seen = new Set(have.map(normKey));
    const added = block.decisions.filter((d) => {
      const k = normKey(d);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (added.length) {
      setField(doc, 'decisions', formatList([...have, ...added]), lang);
      changed = true;
    }
  }

  if (block.keywords?.length) {
    const have = keywordsOf(doc);
    const seen = new Set(have.map(normKey));
    const add = block.keywords.filter((k) => !seen.has(normKey(k)));
    if (add.length) {
      setMeta(doc, 'keywords', [...have, ...add].join(', '), lang);
      changed = true;
    }
  }

  if (!changed) return { md, changed: false, created: false, name: doc.name };

  const stamp = nowStamp(now);
  const src = source || t.sourceUnknown;
  setMeta(doc, 'updated', `${stamp} · ${src}`, lang);
  if (!getMeta(doc, 'status')) setMeta(doc, 'status', lang === 'en' ? 'active' : '进行中', lang);

  const parts = [];
  if (block.progress) parts.push(truncate(block.progress, 60));
  if (block.next) parts.push(`→ ${t.nextShort}：${truncate(block.next, 40)}`.replace('：', lang === 'en' ? ': ' : '：'));
  if (!parts.length && block.decisions?.length) parts.push(truncate(block.decisions.join(t.sep), 60));
  if (block.notes) parts.push(`（${truncate(block.notes, 40)}）`);
  const line = `- ${stamp} ${src}：${parts.join(' ')}`;
  const oldLog = getField(doc, 'log')
    .split('\n')
    .filter((l) => l.trim());
  setField(doc, 'log', [line, ...oldLog].slice(0, LOG_KEEP).join('\n'), lang);

  return { md: serializeProject(doc), changed: true, created, name: doc.name };
}
