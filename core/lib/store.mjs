// 档案存储：一个文件夹，里面全是 Markdown。
//
// ~/AI-Handoff/
//   profile.md            关于我
//   projects/*.md         每个项目一张交接单
//   .history/             每次改动前的备份（撤销用）
//   .config.json          设置

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir, DEFAULT_PORT } from './paths.mjs';
import { parseProject, serializeProject, newProjectDoc, setMeta, STATUS } from './format.mjs';
import { parseBlocks, parseProfileBlocks } from './block.mjs';
import { mergeBlock } from './merge.mjs';
import { summarize, buildContext, matchProject } from './context.mjs';
import { safeFileName, fileStamp, normKey, bigrams, stripComments, isNearDuplicate } from './text.mjs';

const HISTORY_KEEP = 30;

export const PROFILE_TEMPLATE = {
  zh: `# 关于我

<!-- 写下你希望每个 AI 都知道的事，几行就够，越具体越好。比如：
- 我是做跨境电商的，主要卖家居用品
- 回答请用中文，先给结论再解释
- 我不懂代码，需要操作的地方请写清楚点哪里
这段灰色的提示不会发给 AI，可以删掉。 -->
`,
  en: `# About me

<!-- Write what every AI should know about you. A few lines is enough. For example:
- I run a small online store selling home goods
- Answer briefly, conclusion first
- I don't code, so spell out where to click
This hint is never sent to the AI. Feel free to delete it. -->
`,
};

export function defaultConfig() {
  return {
    port: DEFAULT_PORT,
    lang: 'zh',
    autoInject: true,
    fallback: 'overview', // 猜不出在聊哪个项目时带什么：overview / profile / rules / none
    clipboardWatch: true,
    notify: true,
    lan: { enabled: false, token: crypto.randomBytes(12).toString('hex') },
    mcpToken: crypto.randomBytes(16).toString('hex'),
  };
}

function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

export class Store {
  constructor(dir = dataDir()) {
    this.dir = dir;
    this.projectsDir = path.join(dir, 'projects');
    this.historyDir = path.join(dir, '.history');
    this.profileFile = path.join(dir, 'profile.md');
    this.configFile = path.join(dir, '.config.json');
  }

  /** 第一次运行时建好文件夹和模板。已有的文件一律不动。 */
  ensure(lang) {
    fs.mkdirSync(this.projectsDir, { recursive: true });
    fs.mkdirSync(this.historyDir, { recursive: true });
    if (!fs.existsSync(this.configFile)) {
      const cfg = defaultConfig();
      if (lang) cfg.lang = lang;
      writeAtomic(this.configFile, JSON.stringify(cfg, null, 2) + '\n');
    }
    if (!fs.existsSync(this.profileFile)) {
      writeAtomic(this.profileFile, PROFILE_TEMPLATE[this.config().lang === 'en' ? 'en' : 'zh']);
    }
    return this;
  }

  // ---------- 设置 ----------
  config() {
    const def = defaultConfig();
    try {
      const cur = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      return { ...def, ...cur, lan: { ...def.lan, ...(cur.lan || {}) } };
    } catch {
      return def;
    }
  }

  setConfig(patch) {
    const cur = this.config();
    const allowed = ['lang', 'autoInject', 'fallback', 'clipboardWatch', 'notify'];
    for (const k of allowed) if (k in patch) cur[k] = patch[k];
    if (patch.lan && typeof patch.lan.enabled === 'boolean') cur.lan.enabled = patch.lan.enabled;
    if (patch.resetLanToken) cur.lan.token = crypto.randomBytes(12).toString('hex');
    if (!['overview', 'profile', 'rules', 'none'].includes(cur.fallback)) cur.fallback = 'overview';
    if (!['zh', 'en'].includes(cur.lang)) cur.lang = 'zh';
    writeAtomic(this.configFile, JSON.stringify(cur, null, 2) + '\n');
    return cur;
  }

  // ---------- 关于我 ----------
  readProfile() {
    try {
      return fs.readFileSync(this.profileFile, 'utf8');
    } catch {
      return '';
    }
  }

  profileIsEmpty() {
    return !stripComments(this.readProfile())
      .replace(/^#.*$/m, '')
      .trim();
  }

  writeProfile(md, { backup = true } = {}) {
    const old = this.readProfile();
    if (backup && old && old !== md) this.#backup('关于我', old);
    writeAtomic(this.profileFile, md.endsWith('\n') ? md : md + '\n');
  }

  /** 按条目去重追加或按键更新「关于我」 */
  updateProfileItems(items, _source = '') {
    const cleanItems = (Array.isArray(items) ? items : [])
      .map((x) => String(x ?? '').replace(/^\s*[-*•·]\s*/, '').trim().slice(0, 200))
      .filter(Boolean);
    if (!cleanItems.length) return { changed: false, added: [], updated: [] };

    const lang = this.config().lang;
    const raw = this.readProfile();
    const isEmpty = this.profileIsEmpty();
    const baseText = isEmpty ? (lang === 'en' ? '# About me\n' : '# 关于我\n') : raw.replace(/\r\n?/g, '\n');
    const lines = baseText.split('\n');
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();

    const itemKeyOf = (s) => {
      const stripped = s.replace(/^\s*[-*•·]\s*/, '').trim();
      const m = /^([^：:]{2,12})[：:]\s*(.+)$/.exec(stripped);
      return m ? { prefix: normKey(m[1]), full: normKey(stripped), raw: stripped } : { prefix: '', full: normKey(stripped), raw: stripped };
    };

    const existing = lines.map((l, idx) => ({ idx, ...itemKeyOf(l) })).filter((x) => x.full && !lines[x.idx].trim().startsWith('#'));
    const added = [];
    const updated = [];

    for (const item of cleanItems) {
      const k = itemKeyOf(item);
      if (!k.full) continue;
      if (existing.some((e) => e.full === k.full)) continue;
      const samePrefix = k.prefix ? existing.find((e) => e.prefix === k.prefix) : null;
      const lineOut = `- ${item}`;
      if (samePrefix) {
        lines[samePrefix.idx] = lineOut;
        samePrefix.full = k.full;
        samePrefix.raw = item;
        updated.push(item);
        continue;
      }
      const near = existing.find((e) => isNearDuplicate(item, e.raw, 0.72));
      if (near) {
        if (item.length > near.raw.length + 2) {
          lines[near.idx] = lineOut;
          near.full = k.full;
          near.raw = item;
          updated.push(item);
        }
        continue;
      }
      lines.push(lineOut);
      existing.push({ idx: lines.length - 1, ...k });
      added.push(item);
    }

    if (!added.length && !updated.length) return { changed: false, added: [], updated: [] };
    if (lines.length >= 2 && lines[0].startsWith('#') && lines[1].trim()) lines.splice(1, 0, '');
    this.writeProfile(lines.join('\n') + '\n');
    return { changed: true, added, updated };
  }

  // ---------- 项目 ----------
  #files() {
    try {
      return fs.readdirSync(this.projectsDir).filter((f) => f.endsWith('.md') && !f.startsWith('.'));
    } catch {
      return [];
    }
  }

  /** 全部项目（含已归档），最近更新的在前 */
  listProjects() {
    const list = [];
    for (const f of this.#files()) {
      const file = path.join(this.projectsDir, f);
      let md;
      try {
        md = fs.readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      const s = summarize(md, f.replace(/\.md$/, ''));
      s.file = f;
      s.mtime = fs.statSync(file).mtimeMs;
      list.push(s);
    }
    return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || b.mtime - a.mtime);
  }

  /** 按名字找项目：先精确（忽略大小写和标点），再模糊（字面很像且只有一个候选） */
  findProject(name) {
    const want = normKey(name);
    if (!want) return null;
    const all = this.listProjects();
    let hit = all.find((p) => normKey(p.name) === want);
    if (!hit) {
      const wb = bigrams(name);
      const scored = all
        .map((p) => {
          const pb = bigrams(p.name);
          let inter = 0;
          for (const b of pb) if (wb.has(b)) inter++;
          const union = pb.size + wb.size - inter || 1;
          return { p, j: inter / union };
        })
        .filter((x) => x.j >= 0.6)
        .sort((a, b) => b.j - a.j);
      if (scored.length === 1 || (scored.length > 1 && scored[0].j - scored[1].j >= 0.2)) hit = scored[0].p;
    }
    if (!hit) return null;
    const md = fs.readFileSync(path.join(this.projectsDir, hit.file), 'utf8');
    return { ...hit, md };
  }

  readProject(name) {
    return this.findProject(name);
  }

  #fileFor(name) {
    const existing = this.listProjects().find((p) => normKey(p.name) === normKey(name));
    if (existing) return path.join(this.projectsDir, existing.file);
    let base = safeFileName(name);
    let f = path.join(this.projectsDir, `${base}.md`);
    let i = 2;
    while (fs.existsSync(f)) f = path.join(this.projectsDir, `${base}-${i++}.md`);
    return f;
  }

  writeProject(name, md, { backup = true } = {}) {
    const file = this.#fileFor(name);
    if (backup && fs.existsSync(file)) {
      const old = fs.readFileSync(file, 'utf8');
      if (old === md) return file;
      this.#backup(name, old);
    }
    writeAtomic(file, md.endsWith('\n') ? md : md + '\n');
    return file;
  }

  createProject(name) {
    const clean = String(name || '').trim().slice(0, 40);
    if (!clean) throw new Error('项目名不能为空');
    if (this.findProject(clean) && normKey(this.findProject(clean).name) === normKey(clean)) {
      throw new Error('已经有同名项目了');
    }
    const md = serializeProject(newProjectDoc(clean, this.config().lang));
    this.writeProject(clean, md, { backup: false });
    return clean;
  }

  setArchived(name, archived) {
    const p = this.findProject(name);
    if (!p) throw new Error('找不到这个项目');
    const lang = this.config().lang;
    const doc = parseProject(p.md, p.name);
    setMeta(doc, 'status', archived ? STATUS.archived[lang === 'en' ? 1 : 0] : STATUS.active[lang === 'en' ? 1 : 0], lang);
    this.writeProject(p.name, serializeProject(doc));
  }

  /** 删除 = 挪进 .history，随时能找回来 */
  deleteProject(name) {
    const p = this.findProject(name);
    if (!p) throw new Error('找不到这个项目');
    this.#backup(p.name, p.md, 'deleted');
    fs.rmSync(path.join(this.projectsDir, p.file));
  }

  // ---------- 备份与撤销 ----------
  #backup(name, content, tag = 'before') {
    fs.mkdirSync(this.historyDir, { recursive: true });
    const base = safeFileName(name);
    writeAtomic(path.join(this.historyDir, `${base}__${fileStamp()}__${tag}.md`), content);
    const mine = fs
      .readdirSync(this.historyDir)
      .filter((f) => f.startsWith(`${base}__`))
      .sort();
    for (const f of mine.slice(0, Math.max(0, mine.length - HISTORY_KEEP))) fs.rmSync(path.join(this.historyDir, f));
  }

  history(name) {
    const base = safeFileName(name);
    try {
      return fs
        .readdirSync(this.historyDir)
        .filter((f) => f.startsWith(`${base}__`))
        .sort()
        .reverse()
        .map((f) => ({ file: f, at: f.split('__')[1], tag: f.split('__')[2]?.replace(/\.md$/, '') }));
    } catch {
      return [];
    }
  }

  /**
   * 撤销最近一次改动：
   * - 有备份 → 恢复到上一个版本
   * - 没有备份（说明是刚被自动新建的）→ 删掉它（也会留一份在 .history）
   */
  undo(name) {
    if (name === '__profile__' || name === '关于我') {
      const hist = this.history('关于我').filter((h) => h.tag === 'before');
      const last = hist[0];
      if (!last) throw new Error('没有可以撤销的记录');
      const prev = fs.readFileSync(path.join(this.historyDir, last.file), 'utf8');
      this.#backup('关于我', this.readProfile(), 'undone');
      this.writeProfile(prev, { backup: false });
      fs.rmSync(path.join(this.historyDir, last.file));
      return { restored: true, profile: true };
    }
    const p = this.findProject(name);
    const hist = this.history(p ? p.name : name).filter((h) => h.tag !== 'undone');
    if (!p) {
      const del = hist.find((h) => h.tag === 'deleted');
      if (!del) throw new Error('找不到这个项目');
      const md = fs.readFileSync(path.join(this.historyDir, del.file), 'utf8');
      this.writeProject(parseProject(md, name).name, md, { backup: false });
      fs.rmSync(path.join(this.historyDir, del.file));
      return { restored: true };
    }
    const last = hist.find((h) => h.tag === 'before');
    if (!last) {
      this.deleteProject(p.name);
      return { removed: true };
    }
    const prev = fs.readFileSync(path.join(this.historyDir, last.file), 'utf8');
    this.#backup(p.name, p.md, 'undone');
    writeAtomic(path.join(this.projectsDir, p.file), prev);
    fs.rmSync(path.join(this.historyDir, last.file));
    return { restored: true };
  }

  // ---------- 核心动作 ----------
  /** 从一段文字里找交接块和【关于我】并存进去 */
  capture(text, source = '') {
    const lang = this.config().lang;
    const blocks = parseBlocks(text);
    const results = [];
    for (const b of blocks) {
      const existing = this.findProject(b.name);
      const r = mergeBlock(existing ? existing.md : null, b, { source, lang, name: existing ? existing.name : b.name });
      if (r.changed) this.writeProject(r.name, r.md, { backup: !!existing });
      results.push({ project: r.name, created: !existing && r.changed, changed: r.changed });
    }
    const profileItems = parseProfileBlocks(text);
    const profile = profileItems.length ? this.updateProfileItems(profileItems, source) : { changed: false, added: [], updated: [] };
    return {
      found: blocks.length + (profileItems.length ? 1 : 0),
      results,
      profile,
    };
  }

  /** 存一个结构化的进展（MCP 用） */
  saveStructured({ project, progress, next, blockers, decisions, keywords }, source = '') {
    const block = { name: String(project || '').trim() };
    if (!block.name) throw new Error('缺少项目名');
    if (progress) block.progress = String(progress);
    if (next) block.next = String(next);
    if (blockers != null && blockers !== '') {
      if (/^\s*(无|没有|none)\s*$/i.test(String(blockers))) block.blockersNone = true;
      else block.blockers = String(blockers);
    }
    if (Array.isArray(decisions) && decisions.length) block.decisions = decisions.map(String).filter(Boolean);
    else if (typeof decisions === 'string' && decisions.trim()) block.decisions = decisions.split(/[；;\n]/).map((s) => s.trim()).filter(Boolean);
    if (Array.isArray(keywords) && keywords.length) block.keywords = keywords.map(String);
    const lang = this.config().lang;
    const existing = this.findProject(block.name);
    const r = mergeBlock(existing ? existing.md : null, block, { source, lang, name: existing ? existing.name : block.name });
    if (r.changed) this.writeProject(r.name, r.md, { backup: !!existing });
    return { project: r.name, created: !existing && r.changed, changed: r.changed };
  }

  /**
   * 拼开场包。
   * mode = auto 时：先从 text 里猜项目，猜中带这个项目；猜不中按设置里的 fallback。
   */
  context({ mode = 'auto', project, text = '', channel = 'paste', divider = true, position = 'before' } = {}) {
    const cfg = this.config();
    const projects = this.listProjects();
    let m = mode;
    let p = project;
    if (m === 'auto') {
      p = matchProject(text, projects);
      m = p ? 'project' : cfg.fallback;
    }
    if (m === 'project' && !projects.some((x) => normKey(x.name) === normKey(p))) m = cfg.fallback;
    const out = buildContext({ profileMd: this.readProfile(), projects, mode: m, project: p, lang: cfg.lang, channel, divider, position });
    return { text: out, mode: m, project: m === 'project' ? projects.find((x) => normKey(x.name) === normKey(p))?.name : null };
  }

  match(text) {
    return matchProject(text, this.listProjects());
  }
}
