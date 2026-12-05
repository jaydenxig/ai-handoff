// 文本小工具：时间戳、归一化、切分条目、安全文件名。

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** 2026-12-05 14:30 */
export function nowStamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 2026-12-05_14-30-07-123，用在备份文件名里，能按字典序排序 */
export function fileStamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}-${pad(d.getMilliseconds(), 3)}`;
}

/** 去掉空白和标点后转小写，用来比较两个名字是不是同一个 */
export function normKey(s) {
  return String(s ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

/** 相邻两字的集合，用来做中文的模糊匹配 */
export function bigrams(s) {
  const t = normKey(s);
  const out = new Set();
  if (t.length === 1) out.add(t);
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

/** 判断两句话是不是意思几乎重复（完全相同、包含或字词高度重合） */
export function isNearDuplicate(a, b, threshold = 0.62) {
  const na = normKey(a);
  const nb = normKey(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 6 && nb.length >= 6 && (na.includes(nb) || nb.includes(na))) return true;
  const ba = bigrams(na);
  const bb = bigrams(nb);
  if (!ba.size || !bb.size) return false;
  let inter = 0;
  for (const x of ba) if (bb.has(x)) inter++;
  const union = ba.size + bb.size - inter || 1;
  const minSize = Math.min(ba.size, bb.size);
  if (minSize >= 4 && inter / minSize >= 0.72) return true;
  return inter / union >= threshold;
}

export function truncate(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/** 去掉首尾的空行 */
export function trimBlankLines(lines) {
  let a = 0;
  let b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b);
}

const LIST_MARK = /^\s*(?:[-*•·]|\d+[.)、]|[（(]\d+[)）])\s*/;

/** 把“一行一条”或“用；隔开”的文字拆成条目 */
export function splitItems(s) {
  const out = [];
  for (const line of String(s ?? '').split('\n')) {
    const stripped = line.replace(LIST_MARK, '').trim();
    if (!stripped) continue;
    for (const part of stripped.split(/[；;]\s*/)) {
      const p = part.trim().replace(/[。.]$/, '');
      if (p) out.push(p);
    }
  }
  return out;
}

export function formatList(items) {
  return items.map((x) => `- ${x}`).join('\n');
}

/** 项目名 → 文件名。只换掉各系统都不允许的字符，中文原样保留。 */
export function safeFileName(name) {
  let s = String(name ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  if (!s) s = '未命名';
  if (s.length > 60) s = s.slice(0, 60);
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = `_${s}`;
  return s;
}

/** HTML 注释里写的是给人看的提示，送给 AI 前去掉 */
export function stripComments(s) {
  return String(s ?? '').replace(/<!--[\s\S]*?-->/g, '');
}
