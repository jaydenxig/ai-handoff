import { qrSvg } from './qr.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const L = {
  zh: {
    tagline: '让每个 AI 接上你的进度',
    plugin: '浏览器插件', pluginOn: '插件已连上', pluginOff: '插件没连上',
    clip: '复制即保存', clipOn: '复制即保存：开', clipOff: '复制即保存：关',
    settings: '设置', aboutMe: '关于我', aboutMeSub: '每个 AI 都会先看到这段',
    projects: '项目', newProject: '+ 新建', archived: '已归档', noProjects: '还没有项目。和任意 AI 聊出进展后，它会自动出现在这里。',
    updated: '更新于', from: '来自', keywords: '关键词',
    copy: '复制开场包', paste: '粘贴交接块', edit: '编辑原文', undo: '撤销上一次', more: '更多',
    archive: '归档', unarchive: '取消归档', del: '删除', save: '保存', cancel: '取消', back: '← 返回',
    progress: '进度', next: '下一步', blockers: '卡点', decisions: '定了的事', log: '记录', other: '其他',
    empty: '还没有', copied: '已复制，去任意 AI 的对话框里粘贴就行', copyFail: '复制失败，请手动选中复制',
    saved: '已保存', undone: '已撤销', removed: '已删除', undoBtn: '撤销',
    profileHint: '灰色 <!-- --> 里的提示不会发给 AI。写几行就够：你是谁、在做什么、希望 AI 怎么回答你。',
    copyOverview: '复制开场包（关于我 + 所有项目）',
    pasteTitle: '粘贴交接块', pasteDesc: '把 AI 回复里【交接单】开头的那段粘进来（整段回复也行），会自动存进对应项目。',
    pastePh: '【交接单】项目名\n进度：……\n下一步：……', pasteGo: '存进去', pasteNone: '没找到交接块：要有【交接单】开头、下面跟着“进度：”“下一步：”这样的几行。',
    pasteSaved: (n) => `已存进 ${n}`, pasteSame: '内容和原来一样，没有变化',
    migrateBtn: '从老 AI 搬家', migrateTitle: '从老 AI 一键搬家',
    migrateDesc: '在豆包、千问、DeepSeek、ChatGPT 等网页直接点输入框上方小标签里的「从当前 AI 搬家」最快；也可以复制下面这段话发给你最常用的 AI，它回复完会自动存进档案：',
    migrateCopy: '复制搬家咒语',
    discoverTitle: (n, names) => `发现你电脑里已有 ${n} 份 AI 背景文件（${names}）`,
    discoverDesc: '只读扫描，不会改动原文件。支持跨文件自动去重，或让 AI 提纯并拆出项目。',
    discoverBtn: '预览 / 交给 AI 整理',
    discoverCliBtn: (name) => `✨ 用 ${name} 自动去重拆项目`,
    discoverCliBusy: (name) => `正在用 ${name} 整理（约 10–30 秒）…`,
    organizeCopyBtn: '✨ 复制给网页 AI 整理去重',
    organizeCopied: '整理指令和旧资料已复制：贴到任意 AI 发送，回复完会自动存进档案柜',
    organizeDone: (agent, pCount, prof) => `${agent} 已整理完毕：${prof ? '已更新「关于我」' : ''}${pCount ? `并拆出 ${pCount} 个项目` : ''}`,
    importTitle: '导入本机 AI 背景',
    importDesc: (d) => `已自动过滤敏感行${d ? `并跨文件合并 ${d} 条重复内容` : ''}，勾选要导入的条目（或直接交给 AI 语义去重拆项目）：`,
    importGo: '直接导入选中',
    importNone: '请至少勾选一条内容',
    importDone: (a, u) => `已导入「关于我」（新增 ${a} 条${u ? `，更新 ${u} 条` : ''}）`,
    importSame: '这些条目「关于我」里都有了',
    newTitle: '新建项目', newDesc: '起个你一看就懂的名字。以后聊天提到这个名字，插件会自动带上它的交接单。', newPh: '比如：副业计划书', create: '新建',
    confirmDel: (n) => `删除「${n}」？删除后可以在撤销里找回。`,
    welcome: '三步用起来', welcomeDesc: '装好以后，你在任何 AI 里开新对话，交接单会自动带上；AI 聊出进展，会自动存回来。',
    w1: '写几行「关于我」', w1b: '去写',
    w2: '把浏览器插件装上（Edge / Chrome）', w2b: '打开插件文件夹',
    w2steps: '地址栏打开 <kbd>edge://extensions</kbd>（Chrome 是 <kbd>chrome://extensions</kbd>）→ 打开「开发人员模式」→ 点「加载解压缩的扩展」，选下面这个文件夹：',
    w3: '去豆包、DeepSeek、ChatGPT……任意一家开个新对话，聊你手上的事。聊出进展时，项目会自动出现在左边。',
    dismiss: '知道了',
    sAuto: '开新对话时自动带上交接单', sAutoDesc: '在网页版 AI 里发第一句话时，插件自动把交接单接在你的话后面一起发。',
    sFallback: '猜不出你在聊哪个项目时，带什么', fOverview: '关于我 + 所有项目的概览（推荐）', fProfile: '只带「关于我」', fRules: '只带规矩（让 AI 记得写交接块）', fNone: '什么都不带',
    sClip: '复制即保存', sClipDesc: '在任何软件里复制了含【交接单】的文字，自动存进来。别的内容不会被存下。',
    sNotify: '存好后弹系统通知', sLan: '手机访问', sLanDesc: '手机和电脑连同一个 Wi-Fi 时，扫码就能在手机上复制开场包、粘贴交接块。',
    sLanScan: '用手机相机扫这个码：', sLanReset: '换一个链接（旧的立刻失效）', sLang: '语言', sFolder: '档案文件夹', open: '打开',
    sPlugin: '浏览器插件', sHotkey: '在桌面软件里用：按 <kbd>Ctrl/⌘ + Shift + 1</kbd> 复制开场包，再粘贴（需要浏览器开着）。',
    close: '关闭', lanOffWarn: '手机访问没打开',
    mobileOnly: '在手机上：点「复制开场包」，去任意 AI App 里粘贴；AI 回复里的交接单复制下来，回到这里点「粘贴交接块」。',
    noLanUrl: '没找到局域网地址，确认电脑连上了 Wi-Fi。',
  },
  en: {
    tagline: 'Carry your progress across every AI',
    plugin: 'Extension', pluginOn: 'Extension connected', pluginOff: 'Extension not connected',
    clip: 'Copy-to-save', clipOn: 'Copy-to-save: on', clipOff: 'Copy-to-save: off',
    settings: 'Settings', aboutMe: 'About me', aboutMeSub: 'Every AI sees this first',
    projects: 'Projects', newProject: '+ New', archived: 'Archived', noProjects: 'No projects yet. Chat with any AI — once you make progress, it shows up here.',
    updated: 'Updated', from: 'from', keywords: 'Keywords',
    copy: 'Copy context', paste: 'Paste handoff', edit: 'Edit source', undo: 'Undo last', more: 'More',
    archive: 'Archive', unarchive: 'Unarchive', del: 'Delete', save: 'Save', cancel: 'Cancel', back: '← Back',
    progress: 'Progress', next: 'Next', blockers: 'Blockers', decisions: 'Decisions', log: 'Log', other: 'Other',
    empty: 'Nothing yet', copied: 'Copied — paste it into any AI chat', copyFail: 'Copy failed, please select and copy manually',
    saved: 'Saved', undone: 'Undone', removed: 'Deleted', undoBtn: 'Undo',
    profileHint: 'Hints inside <!-- --> are never sent. A few lines is enough: who you are, what you do, how you like answers.',
    copyOverview: 'Copy context (about me + all projects)',
    pasteTitle: 'Paste a handoff block', pasteDesc: 'Paste the [HANDOFF] part of an AI reply (or the whole reply). It is saved into the matching project.',
    pastePh: '[HANDOFF] Project name\nProgress: ...\nNext: ...', pasteGo: 'Save', pasteNone: 'No handoff block found. It needs a [HANDOFF] line followed by lines like "Progress:" and "Next:".',
    pasteSaved: (n) => `Saved to ${n}`, pasteSame: 'Nothing changed',
    migrateBtn: 'Import from old AI', migrateTitle: 'Import memory from another AI',
    migrateDesc: 'Fastest way: open ChatGPT, Claude, Gemini, DeepSeek… and click "Import memory" in the floating pill. Or copy this prompt and send it to any AI:',
    migrateCopy: 'Copy migration prompt',
    discoverTitle: (n, names) => `Found ${n} existing AI instruction file(s) on this Mac/PC (${names})`,
    discoverDesc: 'Read-only scan — original files are never modified. Auto-deduped, or let an AI organize into projects.',
    discoverBtn: 'Preview / organize with AI',
    discoverCliBtn: (name) => `✨ Auto-organize with ${name}`,
    discoverCliBusy: (name) => `Organizing with ${name}…`,
    organizeCopyBtn: '✨ Copy prompt for web AI',
    organizeCopied: 'Copied! Paste into any AI chat — its reply will save back automatically',
    organizeDone: (agent, pCount, prof) => `Organized via ${agent}: ${prof ? 'updated "About me"' : ''}${pCount ? ` + ${pCount} project(s)` : ''}`,
    importTitle: 'Import local AI instructions',
    importDesc: (d) => `Sensitive lines filtered${d ? ` and ${d} duplicate(s) merged` : ''}. Pick items or let AI deduplicate & split projects:`,
    importGo: 'Import selected',
    importNone: 'Select at least one item',
    importDone: (a, u) => `Updated "About me" (added ${a}${u ? `, updated ${u}` : ''})`,
    importSame: 'Everything selected is already in "About me"',
    newTitle: 'New project', newDesc: 'Pick a name you will recognize. Mention it in a chat and the extension brings its handoff along.', newPh: 'e.g. Side project plan', create: 'Create',
    confirmDel: (n) => `Delete "${n}"? You can bring it back with Undo.`,
    welcome: 'Get started in 3 steps', welcomeDesc: 'Once set up, every new AI chat starts with your handoff, and progress flows back automatically.',
    w1: 'Write a few lines "About me"', w1b: 'Write',
    w2: 'Install the browser extension (Edge / Chrome)', w2b: 'Open extension folder',
    w2steps: 'Open <kbd>chrome://extensions</kbd> (Edge: <kbd>edge://extensions</kbd>) → turn on Developer mode → click "Load unpacked" and pick this folder:',
    w3: 'Start a new chat in ChatGPT, Gemini, DeepSeek… and talk about what you are working on. Progress shows up on the left.',
    dismiss: 'Got it',
    sAuto: 'Bring my handoff into new chats', sAutoDesc: 'When you send the first message in a web AI chat, the extension attaches your handoff after it.',
    sFallback: "When it can't tell which project you mean", fOverview: 'About me + overview of all projects (recommended)', fProfile: 'Only "About me"', fRules: 'Only the rule (so the AI writes handoff blocks)', fNone: 'Nothing',
    sClip: 'Copy-to-save', sClipDesc: 'Copy text containing [HANDOFF] in any app and it is saved. Nothing else is kept.',
    sNotify: 'Show a system notification after saving', sLan: 'Phone access', sLanDesc: 'On the same Wi-Fi, scan to copy context and paste handoffs on your phone.',
    sLanScan: 'Scan with your phone camera:', sLanReset: 'New link (old one stops working)', sLang: 'Language', sFolder: 'Data folder', open: 'Open',
    sPlugin: 'Browser extension', sHotkey: 'In desktop apps: press <kbd>Ctrl/⌘ + Shift + 1</kbd> to copy the context, then paste (browser must be running).',
    close: 'Close', lanOffWarn: 'Phone access is off',
    mobileOnly: 'On your phone: tap "Copy context", paste it into any AI app; copy the handoff from the reply and tap "Paste handoff" here.',
    noLanUrl: 'No local network address found. Is this computer on Wi-Fi?',
  },
};
let t = L.zh;

const S = { state: null, sel: null, detail: null, editing: false, draft: '', rev: 0, showArchived: false, menu: false, profileDirty: false, discovered: [], deduped: 0, cliAgents: [], organizing: false };
const isNarrow = () => matchMedia('(max-width: 860px)').matches;

async function api(path, method = 'GET', body) {
  const r = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.run(); };
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), action ? 6000 : 2600);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

function relTime(stamp) {
  if (!stamp) return '';
  const d = new Date(stamp.replace(' ', 'T'));
  if (isNaN(d)) return stamp;
  const diff = (Date.now() - d) / 60000;
  const zh = t === L.zh;
  if (diff < 1) return zh ? '刚刚' : 'just now';
  if (diff < 60) return zh ? `${Math.floor(diff)} 分钟前` : `${Math.floor(diff)}m ago`;
  if (diff < 60 * 24) return zh ? `${Math.floor(diff / 60)} 小时前` : `${Math.floor(diff / 60)}h ago`;
  if (diff < 60 * 24 * 7) return zh ? `${Math.floor(diff / 1440)} 天前` : `${Math.floor(diff / 1440)}d ago`;
  return stamp.slice(0, 10);
}

function profileIsEmpty(md) {
  return !String(md || '').replace(/<!--[\s\S]*?-->/g, '').replace(/^#.*$/m, '').trim();
}

// ---------------- 数据 ----------------
async function load() {
  S.state = await api('/api/state');
  t = L[S.state.config.lang] || L.zh;
  document.documentElement.lang = S.state.config.lang === 'en' ? 'en' : 'zh-CN';
  S.rev = S.state.rev;
  const projects = S.state.projects;
  if (S.sel?.type === 'project' && !projects.some((p) => p.name === S.sel.name)) S.sel = null;
  if (!S.sel) {
    const first = projects.find((p) => !p.archived);
    S.sel = first && !isNarrow() ? { type: 'project', name: first.name } : { type: 'profile' };
    if (isNarrow()) $('#app').dataset.view = 'list';
  }
  if (S.sel.type === 'project') S.detail = await api(`/api/project?name=${encodeURIComponent(S.sel.name)}`).catch(() => null);
  render();
  if (S.state.local && !S.discoveredLoaded) {
    S.discoveredLoaded = true;
    api('/api/discover').then((r) => {
      S.discovered = r?.sources || [];
      S.deduped = r?.deduped || 0;
      S.cliAgents = r?.cliAgents || [];
      if (S.discovered.length && (S.sel?.type === 'profile' || !S.state.projects.length)) renderMain();
    }).catch(() => {});
  }
}

setInterval(async () => {
  if (document.hidden || S.editing || S.profileDirty || !$('#modal').hidden) return;
  try {
    const { rev } = await api('/api/rev');
    if (rev !== S.rev) await load();
  } catch {}
}, 2000);

// ---------------- 渲染 ----------------
function render() {
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t[el.dataset.i18n] || el.textContent));
  renderTop();
  renderSide();
  renderMain();
}

function renderTop() {
  const st = S.state;
  const pluginOn = st.extension.lastSeen && Date.now() - st.extension.lastSeen < 10 * 60 * 1000;
  const clipOn = st.config.clipboardWatch && st.clipboard.running;
  $('#topRight').innerHTML = `
    ${st.local ? `<span class="chip desktop-only ${pluginOn ? 'on' : 'off'}">${pluginOn ? t.pluginOn : t.pluginOff}</span>
    <span class="chip desktop-only ${clipOn ? 'on' : ''}">${clipOn ? t.clipOn : t.clipOff}</span>` : ''}
    <button class="btn small" data-act="settings">${t.settings}</button>`;
}

function renderSide() {
  const st = S.state;
  const active = st.projects.filter((p) => !p.archived);
  const archived = st.projects.filter((p) => p.archived);
  const item = (p) => `
    <button class="item ${S.sel?.type === 'project' && S.sel.name === p.name ? 'sel' : ''}" data-act="select" data-name="${esc(p.name)}">
      <div class="item-name">${esc(p.name)}</div>
      <div class="item-sub">${esc(p.progress || p.next || t.empty)}${p.updatedAt ? ` · ${esc(relTime(p.updatedAt))}` : ''}</div>
    </button>`;
  $('#side').innerHTML = `
    <button class="item ${S.sel?.type === 'profile' ? 'sel' : ''}" data-act="profile">
      <div class="item-name">${t.aboutMe}${profileIsEmpty(st.profile) ? '<span class="dot"></span>' : ''}</div>
      <div class="item-sub">${t.aboutMeSub}</div>
    </button>
    <div class="side-label"><span>${t.projects}</span><button class="link-btn" data-act="new">${t.newProject}</button></div>
    ${active.length ? active.map(item).join('') : `<p class="hint" style="padding:0 12px">${t.noProjects}</p>`}
    ${archived.length ? `<div class="side-label"><button class="link-btn archived-toggle" data-act="toggleArchived">${t.archived} (${archived.length}) ${S.showArchived ? '▾' : '▸'}</button></div>
      ${S.showArchived ? archived.map(item).join('') : ''}` : ''}`;
}

function discoverBanner() {
  if (!S.state?.local || !S.discovered?.length) return '';
  const names = [...new Set(S.discovered.map((s) => s.source))].slice(0, 3).join('、');
  const cli = S.cliAgents?.[0];
  return `<div class="discover-card">
    <div>
      <strong>${esc(t.discoverTitle(S.discovered.length, names))}</strong>
      <span>${esc(t.discoverDesc)}</span>
    </div>
    <div class="discover-acts">
      ${cli ? `<button class="btn primary small" data-act="organizeCli" data-agent="${esc(cli.id)}" ${S.organizing ? 'disabled' : ''}>${esc(S.organizing ? t.discoverCliBusy(cli.name) : t.discoverCliBtn(cli.name))}</button>` : ''}
      <button class="btn ${cli ? '' : 'primary'} small" data-act="openImport">${esc(t.discoverBtn)}</button>
    </div>
  </div>`;
}

function welcomeBanner() {
  const st = S.state;
  if (!st.local || st.projects.length) return '';
  try { if (localStorage.getItem('handoff.welcome.done')) return ''; } catch {}
  const pluginOn = st.extension.lastSeen && Date.now() - st.extension.lastSeen < 10 * 60 * 1000;
  return `<div class="banner">
    <h2>${t.welcome}</h2>
    <p class="hint" style="margin:0">${t.welcomeDesc}</p>
    <ol class="steps">
      <li class="${profileIsEmpty(st.profile) ? '' : 'done'}">${t.w1} ${S.sel?.type === 'profile' ? '' : `<button class="link-btn" data-act="profile">${t.w1b}</button>`}</li>
      <li class="${pluginOn ? 'done' : ''}">${t.w2}
        ${pluginOn ? '' : `<div class="hint">${t.w2steps}</div><code class="path">${esc(st.extensionDir)}</code>
        <button class="btn small" data-act="openExt">${t.w2b}</button>`}</li>
      <li>${t.w3}</li>
    </ol>
    <div style="text-align:right"><button class="btn small ghost" data-act="dismissWelcome">${t.dismiss}</button></div>
  </div>`;
}

function renderMain() {
  const app = $('#app');
  if (!isNarrow()) app.dataset.view = 'detail';
  const back = `<button class="btn small back" data-act="back">${t.back}</button>`;
  if (S.sel?.type === 'profile') {
    const md = S.profileDirty ? S.draft : S.state.profile;
    $('#main').innerHTML = `<div class="main-inner">${back}${welcomeBanner()}${discoverBanner()}
      <h1>${t.aboutMe}</h1>
      <p class="hint" style="margin:0 0 14px">${esc(t.profileHint)}</p>
      <textarea class="editor" id="profileEditor" spellcheck="false">${esc(md)}</textarea>
      <div class="actions">
        <button class="btn primary" data-act="saveProfile" ${S.profileDirty ? '' : 'disabled'}>${t.save}</button>
        <button class="btn" data-act="copyOverview">${t.copyOverview}</button>
        <button class="btn" data-act="migrateModal">${t.migrateBtn}</button>
        <button class="btn" data-act="undoProfile" ${S.state.profileHistoryCount ? '' : 'disabled'}>${t.undo}</button>
      </div>
      ${!S.state.local ? `<p class="hint">${t.mobileOnly}</p>` : ''}
    </div>`;
    $('#profileEditor').addEventListener('input', (e) => {
      S.draft = e.target.value;
      S.profileDirty = S.draft !== S.state.profile;
      $('[data-act="saveProfile"]').disabled = !S.profileDirty;
    });
    return;
  }
  const d = S.detail;
  if (!d) {
    $('#main').innerHTML = `<div class="main-inner">${back}${welcomeBanner()}<p class="hint">${t.noProjects}</p></div>`;
    return;
  }
  if (S.editing) {
    $('#main').innerHTML = `<div class="main-inner">
      <h1>${esc(d.name)}</h1>
      <textarea class="editor" id="projEditor" spellcheck="false">${esc(S.draft)}</textarea>
      <div class="actions">
        <button class="btn primary" data-act="saveEdit">${t.save}</button>
        <button class="btn" data-act="cancelEdit">${t.cancel}</button>
      </div></div>`;
    $('#projEditor').addEventListener('input', (e) => (S.draft = e.target.value));
    $('#projEditor').focus();
    return;
  }
  const field = (key, wide = false) => {
    const v = d[key];
    return `<div class="card ${wide ? 'wide' : ''}"><div class="card-title">${t[key]}</div>
      <div class="card-body ${v ? '' : 'empty'}">${v ? esc(v) : t.empty}</div></div>`;
  };
  const decisions = d.decisions?.length
    ? `<ul>${d.decisions.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
    : `<div class="card-body empty">${t.empty}</div>`;
  const log = (d.log || []).length
    ? `<ul class="log">${d.log.map((l) => {
        const m = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s+(.*)$/.exec(l);
        return m ? `<li><time>${esc(relTime(m[1]))}</time>${esc(m[2])}</li>` : `<li>${esc(l)}</li>`;
      }).join('')}</ul>`
    : `<div class="card-body empty">${t.empty}</div>`;
  const extra = (d.extraSections || [])
    .map((s) => `<div class="card wide"><div class="card-title">${esc(s.title)}</div><div class="card-body">${esc(s.body)}</div></div>`)
    .join('');
  $('#main').innerHTML = `<div class="main-inner">${back}
    <h1>${esc(d.name)}</h1>
    <div class="meta">
      ${d.updatedAt ? `<span>${t.updated} ${esc(d.updatedAt)}${d.source ? ` · ${t.from} ${esc(d.source)}` : ''}</span>` : ''}
      ${d.keywords?.length ? `<span>${t.keywords}：${esc(d.keywords.join('、'))}</span>` : ''}
      ${d.archived ? `<span>${t.archived}</span>` : ''}
    </div>
    <div class="actions">
      <button class="btn primary" data-act="copy">${t.copy}</button>
      <button class="btn" data-act="paste">${t.paste}</button>
      <button class="btn" data-act="edit">${t.edit}</button>
      <button class="btn" data-act="undo" ${d.history?.length ? '' : 'disabled'}>${t.undo}</button>
      <span class="more-wrap"><button class="btn" data-act="more">⋯</button>
        ${S.menu ? `<div class="menu">
          <button data-act="archive">${d.archived ? t.unarchive : t.archive}</button>
          <button data-act="delete" class="danger">${t.del}</button></div>` : ''}
      </span>
    </div>
    <div class="cards">
      ${field('progress', true)}
      ${field('next')}
      ${field('blockers')}
      <div class="card wide"><div class="card-title">${t.decisions}</div>${decisions}</div>
      ${extra}
      <div class="card wide"><div class="card-title">${t.log}</div>${log}</div>
    </div>
    ${!S.state.local ? `<p class="hint">${t.mobileOnly}</p>` : ''}
  </div>`;
}

// ---------------- 弹窗 ----------------
function openModal(html, onMount) {
  const m = $('#modal');
  m.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
  m.hidden = false;
  onMount?.(m);
}
function closeModal() {
  $('#modal').hidden = true;
  $('#modal').innerHTML = '';
}

function pasteDialog() {
  openModal(`<h2>${t.pasteTitle}</h2><p class="hint" style="margin:0 0 12px">${t.pasteDesc}</p>
    <textarea class="field" id="pasteBox" placeholder="${esc(t.pastePh)}"></textarea>
    <div class="row"><button class="btn" data-act="closeModal">${t.cancel}</button><button class="btn primary" data-act="doPaste">${t.pasteGo}</button></div>`,
  () => $('#pasteBox').focus());
}

function newDialog() {
  openModal(`<h2>${t.newTitle}</h2><p class="hint" style="margin:0 0 12px">${t.newDesc}</p>
    <input class="field" id="newName" placeholder="${esc(t.newPh)}" maxlength="40">
    <div class="row"><button class="btn" data-act="closeModal">${t.cancel}</button><button class="btn primary" data-act="doNew">${t.create}</button></div>`,
  () => {
    const i = $('#newName');
    i.focus();
    i.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && act('doNew'));
  });
}

async function migrateDialog() {
  const { prompt } = await api('/api/migrate-prompt');
  openModal(`<h2>${t.migrateTitle}</h2>
    <p class="hint" style="margin:0 0 8px">${esc(t.migrateDesc)}</p>
    <pre class="prompt-preview" id="migrateText">${esc(prompt)}</pre>
    <div class="row">
      <button class="btn" data-act="closeModal">${t.close}</button>
      <button class="btn primary" data-act="copyMigrate">${t.migrateCopy}</button>
    </div>`);
}

function importDialog() {
  const cli = S.cliAgents?.[0];
  const groups = (S.discovered || [])
    .map(
      (src) => `<div class="import-group">
        <div class="import-head">
          <label><input type="checkbox" checked data-group-toggle="${esc(src.id)}"><span>${esc(src.label)}</span></label>
          <code>${esc(src.displayPath)}</code>
        </div>
        <div class="import-list">${src.items
          .map((item) => `<label><input type="checkbox" checked data-group="${esc(src.id)}" value="${esc(item)}"><span>${esc(item)}</span></label>`)
          .join('')}</div>
      </div>`,
    )
    .join('');
  openModal(`<h2>${t.importTitle}</h2>
    <p class="hint" style="margin:0 0 10px">${esc(t.importDesc(S.deduped))}</p>
    ${groups}
    <div class="row">
      <button class="btn" data-act="closeModal">${t.cancel}</button>
      <button class="btn" data-act="copyOrganize">${t.organizeCopyBtn}</button>
      ${cli ? `<button class="btn" data-act="organizeCli" data-agent="${esc(cli.id)}">${esc(t.discoverCliBtn(cli.name))}</button>` : ''}
      <button class="btn primary" data-act="doImportLocal">${t.importGo}</button>
    </div>`,
  (m) => {
    m.querySelectorAll('[data-group-toggle]').forEach((gt) =>
      gt.addEventListener('change', () => {
        m.querySelectorAll(`[data-group="${CSS.escape(gt.dataset.groupToggle)}"]`).forEach((cb) => (cb.checked = gt.checked));
      }),
    );
  });
}

function settingsDialog() {
  const c = S.state.config;
  const sw = (key, on) => `<label class="switch"><input type="checkbox" data-setting="${key}" ${on ? 'checked' : ''}><span></span></label>`;
  const radio = (v, label) => `<label><input type="radio" name="fallback" value="${v}" ${c.fallback === v ? 'checked' : ''}> ${label}</label>`;
  const lan = c.lan.enabled && S.state.lanUrls.length
    ? `<div class="qr">${qrSvg(S.state.lanUrls[0], { px: 4 })}<div><div class="hint" style="margin:0">${t.sLanScan}</div>
        <code class="path">${esc(S.state.lanUrls[0])}</code><button class="link-btn" data-act="resetLan">${t.sLanReset}</button></div></div>`
    : c.lan.enabled ? `<p class="hint">${t.noLanUrl}</p>` : '';
  openModal(`<h2>${t.settings}</h2>
    <div class="setting"><div><div class="setting-title">${t.sAuto}</div><div class="setting-desc">${t.sAutoDesc}</div></div>${sw('autoInject', c.autoInject)}</div>
    <div class="setting"><div><div class="setting-title">${t.sFallback}</div>
      <div class="radio-list">${radio('overview', t.fOverview)}${radio('profile', t.fProfile)}${radio('rules', t.fRules)}${radio('none', t.fNone)}</div></div></div>
    ${S.state.local ? `
    <div class="setting"><div><div class="setting-title">${t.sClip}</div><div class="setting-desc">${t.sClipDesc}</div></div>${sw('clipboardWatch', c.clipboardWatch)}</div>
    <div class="setting"><div><div class="setting-title">${t.sNotify}</div></div>${sw('notify', c.notify)}</div>
    <div class="setting"><div style="flex:1"><div class="setting-title">${t.sLan}</div><div class="setting-desc">${t.sLanDesc}</div>${lan}</div>${sw('lan', c.lan.enabled)}</div>
    <div class="setting"><div style="flex:1"><div class="setting-title">${t.sPlugin}</div><div class="setting-desc">${t.w2steps}</div>
      <code class="path">${esc(S.state.extensionDir)}</code><div class="setting-desc">${t.sHotkey}</div></div>
      <button class="btn small" data-act="openExt">${t.open}</button></div>
    <div class="setting"><div style="flex:1"><div class="setting-title">${t.sFolder}</div><code class="path">${esc(S.state.dataDir)}</code></div>
      <button class="btn small" data-act="openFolder">${t.open}</button></div>` : ''}
    <div class="setting"><div class="setting-title">${t.sLang}</div>
      <select class="field" style="width:auto" data-setting="lang"><option value="zh" ${c.lang === 'zh' ? 'selected' : ''}>中文</option><option value="en" ${c.lang === 'en' ? 'selected' : ''}>English</option></select></div>
    <div class="row"><button class="btn" data-act="closeModal">${t.close}</button></div>`);
}

async function setConfig(patch) {
  await api('/api/config', 'PUT', patch);
  await load();
  if (!$('#modal').hidden) settingsDialog();
}

// ---------------- 动作 ----------------
async function act(name, el) {
  try {
    switch (name) {
      case 'select':
        S.sel = { type: 'project', name: el.dataset.name };
        S.editing = false;
        S.menu = false;
        $('#app').dataset.view = 'detail';
        S.detail = await api(`/api/project?name=${encodeURIComponent(S.sel.name)}`);
        render();
        $('#main').scrollTop = 0;
        break;
      case 'profile':
        S.sel = { type: 'profile' };
        S.editing = false;
        $('#app').dataset.view = 'detail';
        render();
        break;
      case 'back':
        $('#app').dataset.view = 'list';
        break;
      case 'toggleArchived':
        S.showArchived = !S.showArchived;
        renderSide();
        break;
      case 'new':
        newDialog();
        break;
      case 'doNew': {
        const name = $('#newName').value.trim();
        if (!name) return;
        const r = await api('/api/project/new', 'POST', { name });
        closeModal();
        S.sel = { type: 'project', name: r.name };
        await load();
        break;
      }
      case 'copy': {
        const r = await api('/api/context', 'POST', { mode: 'project', project: S.detail.name });
        toast((await copyText(r.text)) ? t.copied : t.copyFail);
        break;
      }
      case 'copyOverview': {
        const r = await api('/api/context', 'POST', { mode: 'overview' });
        toast((await copyText(r.text)) ? t.copied : t.copyFail);
        break;
      }
      case 'paste':
        pasteDialog();
        break;
      case 'doPaste': {
        const text = $('#pasteBox').value;
        const r = await api('/api/capture', 'POST', { text, source: t === L.zh ? '手动粘贴' : 'Pasted' });
        if (!r.found) return toast(t.pasteNone);
        closeModal();
        const changed = r.results.filter((x) => x.changed);
        const profChanged = !!r.profile?.changed;
        if (!changed.length && !profChanged) return toast(t.pasteSame);
        if (changed.length) S.sel = { type: 'project', name: changed[0].project };
        else if (profChanged) S.sel = { type: 'profile' };
        await load();
        const names = [
          ...(profChanged ? [`「${t.aboutMe}」`] : []),
          ...changed.map((x) => `「${x.project}」`),
        ].join('');
        toast(t.pasteSaved(names), {
          label: t.undoBtn,
          run: async () => {
            if (profChanged) await api('/api/undo', 'POST', { name: '__profile__' });
            for (const x of changed) await api('/api/undo', 'POST', { name: x.project });
            await load();
            toast(t.undone);
          },
        });
        break;
      }
      case 'edit':
        S.editing = true;
        S.draft = S.detail.md;
        render();
        break;
      case 'cancelEdit':
        S.editing = false;
        render();
        break;
      case 'saveEdit': {
        const r = await api('/api/project', 'PUT', { name: S.detail.name, md: S.draft });
        S.editing = false;
        S.sel = { type: 'project', name: r.name };
        await load();
        toast(t.saved);
        break;
      }
      case 'undo':
        await api('/api/undo', 'POST', { name: S.detail.name });
        await load();
        toast(t.undone);
        break;
      case 'more':
        S.menu = !S.menu;
        renderMain();
        break;
      case 'archive':
        await api('/api/project/archive', 'POST', { name: S.detail.name, archived: !S.detail.archived });
        S.menu = false;
        await load();
        break;
      case 'delete':
        if (!confirm(t.confirmDel(S.detail.name))) return;
        {
          const name = S.detail.name;
          await api('/api/project/delete', 'POST', { name });
          S.menu = false;
          S.sel = null;
          await load();
          toast(t.removed, { label: t.undoBtn, run: async () => { await api('/api/undo', 'POST', { name }); S.sel = { type: 'project', name }; await load(); } });
        }
        break;
      case 'saveProfile':
        await api('/api/profile', 'PUT', { md: S.draft });
        S.profileDirty = false;
        await load();
        toast(t.saved);
        break;
      case 'undoProfile':
        await api('/api/undo', 'POST', { name: '__profile__' });
        S.profileDirty = false;
        await load();
        toast(t.undone);
        break;
      case 'migrateModal':
        await migrateDialog();
        break;
      case 'copyMigrate': {
        const txt = $('#migrateText')?.textContent || '';
        toast((await copyText(txt)) ? t.copied : t.copyFail);
        break;
      }
      case 'openImport':
        importDialog();
        break;
      case 'copyOrganize': {
        const { prompt } = await api('/api/organize-prompt');
        toast((await copyText(prompt)) ? t.organizeCopied : t.copyFail);
        break;
      }
      case 'organizeCli': {
        if (S.organizing) break;
        S.organizing = true;
        closeModal();
        renderMain();
        try {
          const r = await api('/api/organize-local', 'POST', { agentId: el.dataset.agent });
          S.organizing = false;
          const changed = (r.results || []).filter((x) => x.changed);
          const profChanged = !!r.profile?.changed;
          if (changed.length) S.sel = { type: 'project', name: changed[0].project };
          await load();
          toast(t.organizeDone(r.agent, changed.length, profChanged), {
            label: t.undoBtn,
            run: async () => {
              if (profChanged) await api('/api/undo', 'POST', { name: '__profile__' });
              for (const x of changed) await api('/api/undo', 'POST', { name: x.project });
              await load();
              toast(t.undone);
            },
          });
        } catch (err) {
          S.organizing = false;
          renderMain();
          throw err;
        }
        break;
      }
      case 'doImportLocal': {
        const items = [...document.querySelectorAll('.import-list input[type="checkbox"]:checked')].map((el) => el.value);
        if (!items.length) return toast(t.importNone);
        const r = await api('/api/import-local', 'POST', { items });
        closeModal();
        if (!r.changed) return toast(t.importSame);
        S.profileDirty = false;
        await load();
        toast(t.importDone(r.added?.length || 0, r.updated?.length || 0), {
          label: t.undoBtn,
          run: async () => {
            await api('/api/undo', 'POST', { name: '__profile__' });
            await load();
            toast(t.undone);
          },
        });
        break;
      }
      case 'settings':
        settingsDialog();
        break;
      case 'closeModal':
        closeModal();
        break;
      case 'openFolder':
        await api('/api/open-folder', 'POST', { which: 'data' });
        break;
      case 'openExt':
        await api('/api/open-folder', 'POST', { which: 'extension' });
        break;
      case 'resetLan':
        await setConfig({ resetLanToken: true });
        break;
      case 'dismissWelcome':
        try { localStorage.setItem('handoff.welcome.done', '1'); } catch {}
        renderMain();
        break;
    }
  } catch (e) {
    toast(e.message || String(e));
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) {
    e.preventDefault();
    act(el.dataset.act, el);
  } else if (S.menu && !e.target.closest('.menu')) {
    S.menu = false;
    renderMain();
  }
});
$('#modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    if (S.editing) { e.preventDefault(); act('saveEdit'); }
    else if (S.profileDirty) { e.preventDefault(); act('saveProfile'); }
  }
});
document.addEventListener('change', (e) => {
  const key = e.target.dataset?.setting;
  if (key) {
    if (key === 'lan') setConfig({ lan: { enabled: e.target.checked } });
    else if (key === 'lang') setConfig({ lang: e.target.value });
    else setConfig({ [key]: e.target.checked });
  } else if (e.target.name === 'fallback') setConfig({ fallback: e.target.value });
});
window.addEventListener('beforeunload', (e) => {
  if (S.editing || S.profileDirty) e.preventDefault();
});

load().catch((e) => ($('#main').innerHTML = `<div class="loading">${esc(e.message)}</div>`));
