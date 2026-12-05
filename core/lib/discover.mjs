// 严格只读发现本机已有 AI 工具的设定/记忆文件，供用户在档案柜里预览并一键导入。
// 原则：绝不写入、修改或删除任何外部源文件；自动过滤含密钥/令牌的敏感行。
import fs from 'node:fs';
import path from 'node:path';
import { homeDir } from './paths.mjs';
import { normKey, stripComments, isNearDuplicate } from './text.mjs';

const MAX_FILE_BYTES = 512 * 1024;
const MAX_ITEMS_PER_FILE = 25;
const SENSITIVE_RE = /(?:sk-[a-z0-9]{10,}|gh[opsu]_[a-z0-9]{10,}|xox[baprs]-[a-z0-9-]+|api[_-]?key|secret|password|passwd|private[_-]?key|token\s*[:=])/i;

function safeStat(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function tilde(p) {
  const h = homeDir();
  return p.startsWith(h) ? `~${p.slice(h.length)}` : p;
}

/** 从 Markdown 文件中提取适合放进「关于我」的简短条目 */
export function extractItemsFromMarkdown(md) {
  let s = stripComments(String(md ?? '').replace(/\r\n?/g, '\n'));
  // 去掉 YAML frontmatter 与围栏代码块
  s = s.replace(/^---\n[\s\S]*?\n---\n?/, '');
  s = s.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '');

  const items = [];
  const seen = new Set();
  for (const rawLine of s.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || /^[-*_]{3,}$/.test(line) || line.startsWith('|') || line.startsWith('>')) continue;
    if (SENSITIVE_RE.test(line)) continue;

    let clean = line
      .replace(/^\s*(?:[-*•·]|\d+[.)、])\s+/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();

    if (clean.length < 6 || clean.length > 180) continue;
    // 跳过纯路径/纯命令/纯占位符
    if (/^[~/.][\w./-]+$/.test(clean) || /^<[^>]+>$/.test(clean)) continue;
    const k = normKey(clean);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    items.push(clean);
    if (items.length >= MAX_ITEMS_PER_FILE) break;
  }
  return items;
}

function collectCandidateFiles() {
  const h = homeDir();
  const out = [];
  const addFile = (id, source, label, file) => {
    const st = safeStat(file);
    if (st && st.isFile() && st.size > 0 && st.size <= MAX_FILE_BYTES) {
      out.push({ id, source, label, file, mtimeMs: st.mtimeMs });
    }
  };

  addFile('claude-md', 'Claude Code', 'Claude Code 全局记忆', path.join(h, '.claude', 'CLAUDE.md'));

  // ~/.claude/projects/*/memory/MEMORY.md（取最近修改的 3 个）
  const claudeMem = [];
  for (const d of safeReaddir(path.join(h, '.claude', 'projects'))) {
    if (!d.isDirectory()) continue;
    const f = path.join(h, '.claude', 'projects', d.name, 'memory', 'MEMORY.md');
    const st = safeStat(f);
    if (st && st.isFile() && st.size > 0 && st.size <= MAX_FILE_BYTES) {
      claudeMem.push({ id: `claude-mem-${d.name}`, source: 'Claude 记忆库', label: `Claude 记忆库（${d.name.slice(-18)}）`, file: f, mtimeMs: st.mtimeMs });
    }
  }
  out.push(...claudeMem.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 3));

  addFile('codex-agents', 'Codex', 'Codex 全局设定', path.join(h, '.codex', 'AGENTS.md'));
  addFile('codex-inst', 'Codex', 'Codex 指令', path.join(h, '.codex', 'instructions.md'));
  addFile('gemini-md', 'Gemini CLI', 'Gemini CLI 记忆', path.join(h, '.gemini', 'GEMINI.md'));
  addFile('gemini-agents', 'Gemini CLI', 'Gemini 全局设定', path.join(h, '.gemini', 'AGENTS.md'));

  // ~/.gemini/config/plugins/*/rules/*.md（最多 3 个）
  const agyRules = [];
  for (const p of safeReaddir(path.join(h, '.gemini', 'config', 'plugins'))) {
    if (!p.isDirectory()) continue;
    const rdir = path.join(h, '.gemini', 'config', 'plugins', p.name, 'rules');
    for (const f of safeReaddir(rdir)) {
      if (!f.isFile() || !f.name.endsWith('.md')) continue;
      const full = path.join(rdir, f.name);
      const st = safeStat(full);
      if (st && st.size > 0 && st.size <= MAX_FILE_BYTES) {
        agyRules.push({ id: `agy-${p.name}-${f.name}`, source: 'Antigravity', label: `Antigravity 规则（${p.name}）`, file: full, mtimeMs: st.mtimeMs });
      }
    }
  }
  out.push(...agyRules.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 3));

  addFile('qwen-md', 'Qwen Code', 'Qwen Code 记忆', path.join(h, '.qwen', 'QWEN.md'));

  // ~/.cursor/rules/*.md|*.mdc（最多 3 个）
  const cursorRules = [];
  const cdir = path.join(h, '.cursor', 'rules');
  for (const f of safeReaddir(cdir)) {
    if (!f.isFile() || (!f.name.endsWith('.md') && !f.name.endsWith('.mdc'))) continue;
    const full = path.join(cdir, f.name);
    const st = safeStat(full);
    if (st && st.size > 0 && st.size <= MAX_FILE_BYTES) {
      cursorRules.push({ id: `cursor-${f.name}`, source: 'Cursor', label: `Cursor 规则（${f.name}）`, file: full, mtimeMs: st.mtimeMs });
    }
  }
  out.push(...cursorRules.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 3));

  return out;
}

/** 扫描本机已有 AI 工具规则文件并跨文件去重，返回 { sources, deduped } */
export function discoverLocalSummary() {
  const raw = [];
  for (const c of collectCandidateFiles()) {
    let items = [];
    try {
      const md = fs.readFileSync(c.file, 'utf8');
      if (md.includes('\u0000')) continue;
      items = extractItemsFromMarkdown(md);
    } catch {
      continue;
    }
    if (!items.length) continue;
    raw.push({
      id: c.id,
      source: c.source,
      label: c.label,
      displayPath: tilde(c.file),
      items,
    });
  }

  // 跨文件近似句去重：遇到近义或包含句时保留更完整的一条
  const globalItems = [];
  const dedupedGroups = raw.map((g) => ({ ...g, items: [] }));
  let deduped = 0;
  for (let sIdx = 0; sIdx < raw.length; sIdx++) {
    for (const item of raw[sIdx].items) {
      const dup = globalItems.find((g) => isNearDuplicate(item, g.text, 0.68));
      if (dup) {
        deduped++;
        if (item.length > dup.text.length + 2) {
          dup.text = item;
          dedupedGroups[dup.sourceIdx].items[dup.itemIdx] = item;
        }
        continue;
      }
      const itemIdx = dedupedGroups[sIdx].items.length;
      dedupedGroups[sIdx].items.push(item);
      globalItems.push({ text: item, sourceIdx: sIdx, itemIdx });
    }
  }

  const sources = dedupedGroups
    .filter((g) => g.items.length > 0)
    .map((g) => ({ ...g, count: g.items.length }));
  return { sources, deduped };
}

/** 扫描本机已有 AI 工具规则文件，返回去重后的非空列表 */
export function discoverLocalSources() {
  return discoverLocalSummary().sources;
}
