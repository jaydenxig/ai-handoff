// 交接单 · 内容脚本
// 1. 送进去：新对话里你发第一句话时，把交接单接在你的话后面一起发出去。
// 2. 拿回来：AI 回复里出现【交接单】代码块时，等它写完，自动存回去。
//
// 设计原则：
// - 不依赖网页的具体结构。输入框 = 你正在打字的那个框；交接块 = 回复里带【交接单】的文字。
// - 宁可不带，也不能吞掉你的话：放不进去就不发送，提示你手动处理。
// - 中文输入法打字时按回车是“确认拼音”，不会被当成发送。

(() => {
  'use strict';
  if (window.__handoffLoaded) return;
  window.__handoffLoaded = true;

  const SITES = typeof HANDOFF_SITES !== 'undefined' ? HANDOFF_SITES : window.HANDOFF_SITES || [];
  const SITE = SITES.find((s) => s.hosts.includes(location.hostname));
  if (!SITE) return;

  // ---------- 和后台通信（测试时可以用 window.__handoffBridge 代替） ----------
  const hasRuntime = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;
  function bridge(msg) {
    if (window.__handoffBridge) return Promise.resolve(window.__handoffBridge(msg));
    if (!hasRuntime) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          void chrome.runtime.lastError;
          resolve(res ?? null);
        });
      } catch {
        resolve(null); // 插件被更新/重载后旧页面会走到这里
      }
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const MARK = /【\s*(?:交接单|关于我(?:更新)?)\s*】|\[\s*(?:交接单|handoff|关于我(?:更新)?|about\s+me)\s*\]/i;
  const REAL_MARK = /(?:【\s*(?:交接单|关于我(?:更新)?)\s*】|\[\s*(?:交接单|handoff|关于我(?:更新)?|about\s+me)\s*\])[ \t]*(?:\n|[^<＜\s])/i;
  const CTX_MARK = /以下是我的「交接单」|Below is my Handoff sheet|我在用「交接单」|I use Handoff/;
  const FOLD_START_RE = /[—─-]{2,}\s*(?:以下是我的「交接单」|Below is my Handoff sheet|我在用「交接单」|I use Handoff)/;

  const TXT = {
    zh: {
      brand: '交接单',
      auto: '自动带上',
      overview: '概览',
      profile: '只带关于我',
      rules: '只带规矩',
      off: '这次不带',
      add: '＋ 带上交接单',
      offline: '交接单没在运行',
      offlineTip: '在终端运行 handoff start，或重新运行安装命令',
      menuOverview: '关于我 + 所有项目概览',
      menuProfile: '只带「关于我」',
      menuOff: '这次不带',
      menuOpen: '打开档案柜',
      injected: (p) => `已带上交接单${p ? `：${p}` : ''}`,
      saved: (names, created) => `已存进交接单：${names}${created ? '（新项目）' : ''}`,
      undo: '撤销',
      undone: '已撤销',
      notSent: '交接单已放进输入框，请再按一次发送',
      cantInsert: '没能自动放进输入框，开场包已复制：粘贴到你的话后面再发送',
      cached: '（交接单没在运行，用的是上次的内容）',
      migratePill: (s) => `✨ 把我在${s}的记忆搬进来`,
      migrateMenu: (s) => `✨ 从${s}搬家（导入旧记忆）`,
      migrateSent: (s) => `已发出搬家指令，等${s}回复完会自动存进档案柜`,
      migrateNotSent: '搬家指令已放进输入框，按一次发送就行',
      migrateNonEmpty: '输入框里已有内容：搬家咒语已复制，可新开窗口粘贴发送',
      aboutMeLabel: '「关于我」',
      foldExpand: '📎 已附带交接单（点击展开）',
      foldCollapse: '📎 收起交接单',
    },
    en: {
      brand: 'Handoff',
      auto: 'Auto',
      overview: 'Overview',
      profile: 'About me only',
      rules: 'Rule only',
      off: 'Skip this time',
      add: '+ Add handoff',
      offline: 'Handoff is not running',
      offlineTip: 'Run `handoff start` in a terminal, or run the installer again',
      menuOverview: 'About me + all projects',
      menuProfile: 'Only "About me"',
      menuOff: 'Skip this time',
      menuOpen: 'Open Handoff',
      injected: (p) => `Handoff attached${p ? `: ${p}` : ''}`,
      saved: (names, created) => `Saved to Handoff: ${names}${created ? ' (new)' : ''}`,
      undo: 'Undo',
      undone: 'Undone',
      notSent: 'Handoff is in the box — press send again',
      cantInsert: "Couldn't insert automatically. Context copied — paste it after your message and send",
      cached: '(Handoff is offline — using the last copy)',
      migratePill: (s) => `✨ Import memory from ${s}`,
      migrateMenu: (s) => `✨ Import memory from ${s}`,
      migrateSent: (s) => `Migration prompt sent — ${s}'s reply will save automatically`,
      migrateNotSent: 'Migration prompt is in the box — press send once',
      migrateNonEmpty: 'Input is not empty — migration prompt copied to clipboard',
      aboutMeLabel: '"About me"',
      foldExpand: '📎 Handoff attached (click to expand)',
      foldCollapse: '📎 Hide handoff',
    },
  };
  let T = TXT.zh;

  const st = {
    settings: { online: false, autoInject: true, fallback: 'overview', lang: 'zh' },
    url: location.href,
    armed: false, // 这个对话会不会自动带上
    injected: false, // 这个对话已经带过了
    choice: null, // 这个对话里用户手动选的：{mode, project} 或 {skip:true}
    match: null, // 根据输入猜到的项目
    projects: [],
    bypass: false,
    lastSendAt: 0,
    seen: new Set(), // 已经处理过的交接块
    pending: new Map(), // 等它写完的交接块：key -> 第一次看到的时间
    editor: null,
  };

  // ---------- 小工具 ----------
  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return String(h >>> 0);
  }
  function isBig(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 200 || r.height < 10) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function ours(el) {
    return !!(el && el.closest && el.closest('[data-handoff-ui]'));
  }
  function rootEditable(el) {
    let n = el;
    while (n.parentElement && n.parentElement.isContentEditable) n = n.parentElement;
    return n;
  }
  function editorFromNode(n) {
    if (!(n instanceof HTMLElement) || ours(n)) return null;
    if (n.tagName === 'TEXTAREA' && isBig(n)) return n;
    if (n.isContentEditable) {
      const root = rootEditable(n);
      if (isBig(root)) return root;
    }
    return null;
  }
  function editorFromEvent(e) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    for (const n of path) {
      if (n === document.body || n === document) break;
      const ed = editorFromNode(n);
      if (ed) return ed;
    }
    return null;
  }
  function readEditor(ed) {
    if (!ed) return '';
    if (ed.tagName === 'TEXTAREA') return ed.value;
    return (ed.innerText || '').replace(/​/g, '').replace(/\n+$/, '');
  }
  /** 在发送按钮附近找输入框（优先用刚才打字的那个） */
  function editorNear(el) {
    const last = st.editor && document.contains(st.editor) ? st.editor : null;
    let n = el;
    for (let i = 0; i < 12 && n; i++, n = n.parentElement) {
      if (last && n.contains(last)) return last;
    }
    n = el;
    for (let i = 0; i < 12 && n; i++, n = n.parentElement) {
      const cands = n.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]');
      for (const c of cands) {
        const ed = editorFromNode(c);
        if (ed) return ed;
      }
    }
    return st.editor && document.contains(st.editor) ? st.editor : null;
  }
  const SEND_WORDS = /(^|[^a-z])send([^a-z]|$)|发送|submit/i;
  const NOT_SEND = /验证码|code|login|登录|attach|upload|上传|voice|语音|stop|停止/i;
  function sendButtonFromEvent(e) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    for (const n of path) {
      if (!(n instanceof HTMLElement) || n === document.body) break;
      if (ours(n)) return null;
      if (SITE.send && n.matches(SITE.send)) return n;
      const isButtonish = n.tagName === 'BUTTON' || n.getAttribute('role') === 'button';
      if (!isButtonish) continue;
      const label = [n.getAttribute('aria-label'), n.title, n.getAttribute('data-testid'), n.id, typeof n.className === 'string' ? n.className : ''].join(' ');
      if (SEND_WORDS.test(label) && !NOT_SEND.test(label)) return n;
    }
    return null;
  }

  function isNewChat() {
    try {
      return SITE.isNew(new URL(location.href));
    } catch {
      return false;
    }
  }

  function onUrlChange() {
    const fromNewChat = st.armed || st.injected;
    // 新对话发出第一句后网址会变成这个对话自己的地址，这属于同一个对话；
    // 别的情况（切到旧对话）都重新开始，旧对话里已有的交接块不算新的。
    if (!(fromNewChat && Date.now() - st.lastSendAt < 20000)) {
      st.lastSendAt = 0;
      st.pending.clear();
    }
    st.url = location.href;
    st.choice = null;
    st.match = null;
    st.injected = false;
    st.armed = isNewChat();
    renderPill();
  }

  function shouldInject() {
    if (st.injected) return false;
    if (st.choice?.skip) return false;
    if (st.choice) return true;
    return st.armed && st.settings.autoInject;
  }

  async function getContext(userText) {
    const req = { type: 'context', position: 'after' };
    if (st.choice?.project) Object.assign(req, { mode: 'project', project: st.choice.project });
    else if (st.choice?.mode) Object.assign(req, { mode: st.choice.mode });
    else Object.assign(req, { mode: 'auto', text: userText });
    const res = await Promise.race([bridge(req), sleep(2500).then(() => null)]);
    return res && typeof res.text === 'string' ? res : null;
  }

  // ---------- 往输入框里放字 ----------
  function caretToEnd(ed) {
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(ed);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  async function appendText(ed, text) {
    const marker = text.replace(/\s+/g, '').slice(0, 18);
    const has = () => readEditor(ed).replace(/\s+/g, '').includes(marker);
    ed.focus();
    if (ed.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ed, ed.value + text);
      ed.dispatchEvent(new Event('input', { bubbles: true }));
      ed.setSelectionRange(ed.value.length, ed.value.length);
      await sleep(30);
      return has();
    }
    caretToEnd(ed);
    await sleep(40);
    // 第一招：模拟粘贴（大多数富文本编辑器都认）
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } catch {}
    for (let i = 0; i < 8; i++) {
      await sleep(40);
      if (has()) return true;
    }
    // 第二招：浏览器自带的插入文字
    caretToEnd(ed);
    await sleep(30);
    try {
      document.execCommand('insertText', false, text);
    } catch {}
    for (let i = 0; i < 6; i++) {
      await sleep(40);
      if (has()) return true;
    }
    return false;
  }

  function fireEnter(target) {
    const init = { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, composed: true };
    const ev = new KeyboardEvent('keydown', init);
    Object.defineProperty(ev, 'keyCode', { get: () => 13 });
    Object.defineProperty(ev, 'which', { get: () => 13 });
    target.dispatchEvent(ev);
  }

  function usable(b) {
    if (ours(b) || b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function findSendButton(ed) {
    // 先用这家网站配好的发送按钮：离输入框最近的那个
    if (SITE.send) {
      const er = ed.getBoundingClientRect();
      const list = [...document.querySelectorAll(SITE.send)].filter(usable);
      list.sort((a, b) => dist(a, er) - dist(b, er));
      if (list[0]) return list[0];
    }
    // 再按字面猜：输入框附近写着“发送 / send”的按钮
    let n = ed;
    for (let i = 0; i < 12 && n; i++, n = n.parentElement) {
      const hit = [...n.querySelectorAll('button, [role="button"]')].find((b) => {
        if (!usable(b)) return false;
        const label = [b.getAttribute('aria-label'), b.title, b.getAttribute('data-testid'), b.id, typeof b.className === 'string' ? b.className : ''].join(' ');
        return SEND_WORDS.test(label) && !NOT_SEND.test(label);
      });
      if (hit) return hit;
    }
    return null;
  }
  function dist(el, er) {
    const r = el.getBoundingClientRect();
    return Math.hypot(r.left + r.width / 2 - (er.left + er.width / 2), r.top + r.height / 2 - (er.top + er.height / 2));
  }

  async function waitSent(ed, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await sleep(120);
      if (!document.contains(ed)) return true;
      if (!CTX_MARK.test(readEditor(ed))) return true;
    }
    return false;
  }

  async function injectAndSend(ed, how) {
    const userText = readEditor(ed);
    const ctx = await getContext(userText);
    st.injected = true;
    renderPill();
    if (ctx && ctx.text) {
      const ok = await appendText(ed, `\n\n${ctx.text}`);
      if (!ok) {
        const copied = await copyText(ctx.text);
        toast(copied ? T.cantInsert : T.cantInsert.replace(/，.*$/, ''));
        return;
      }
    }
    await sleep(80);
    st.bypass = true;
    try {
      if (how.kind === 'click' && document.contains(how.el)) how.el.click();
      else fireEnter(how.target && document.contains(how.target) ? how.target : ed);
    } finally {
      st.bypass = false;
    }
    let sent = await waitSent(ed, 900);
    // 回车没发出去时，只有确认过“这家网站认按钮不认模拟回车”才去点按钮，
    // 免得用户把回车设成换行时被误发。
    if (!sent && (how.kind === 'click' || SITE.clickFallback)) {
      const btn = findSendButton(ed);
      if (btn) {
        st.bypass = true;
        try {
          btn.click();
        } finally {
          st.bypass = false;
        }
        sent = await waitSent(ed, 1800);
      }
    }
    if (!sent && ctx?.text) toast(T.notSent);
    else if (ctx?.text) toast(T.injected(ctx.project) + (ctx.offline ? ` ${T.cached}` : ''));
  }

  /** 输入框里已经有交接单了（比如网站恢复了上次没发出去的草稿），就别再放一遍 */
  function alreadyHasContext(ed) {
    if (!CTX_MARK.test(readEditor(ed))) return false;
    st.injected = true;
    renderPill();
    return true;
  }

  function noteSend() {
    st.lastSendAt = Date.now();
    // 发送前页面上已经有的交接块不算新的（比如翻看旧对话）；还在等写完的不算
    for (const { key } of collectBlocks()) if (!st.pending.has(key)) st.seen.add(key);
  }

  // ---------- 拦截发送 ----------
  window.addEventListener(
    'keydown',
    (e) => {
      if (st.bypass || e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.isComposing || e.keyCode === 229) return;
      const ed = editorFromEvent(e);
      if (!ed) return;
      st.editor = ed;
      noteSend();
      if (!shouldInject() || !readEditor(ed).trim()) return;
      if (alreadyHasContext(ed)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      injectAndSend(ed, { kind: 'enter', target: e.target instanceof HTMLElement ? e.target : ed });
    },
    true,
  );

  window.addEventListener(
    'click',
    (e) => {
      if (st.bypass || !e.isTrusted) return;
      const btn = sendButtonFromEvent(e);
      if (!btn) return;
      const ed = editorNear(btn);
      if (!ed) return;
      noteSend();
      if (!shouldInject() || !readEditor(ed).trim()) return;
      if (alreadyHasContext(ed)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      injectAndSend(ed, { kind: 'click', el: btn });
    },
    true,
  );

  // ---------- 拿回来：盯着回复里的交接块 ----------
  function collectBlocks() {
    const out = [];
    const els = new Set();
    document.querySelectorAll('pre').forEach((el) => els.add(el));
    const md = document.querySelectorAll('[class*="markdown" i], [class*="message-content" i], [data-message-author-role="assistant"]');
    for (const el of [...md].slice(-4)) els.add(el);
    for (const el of els) {
      if (ours(el) || el.closest('[contenteditable="true"], textarea, [data-handoff-folded]')) continue;
      if (el.querySelector && [...els].some((o) => o !== el && el.contains(o) && o.tagName === 'PRE')) continue;
      const text = el.innerText || '';
      if (CTX_MARK.test(text)) continue;
      if (!REAL_MARK.test(text)) continue;
      const i = text.search(REAL_MARK);
      const seg = text.slice(i, i + 3000);
      out.push({ key: hash(seg), text: seg });
    }
    return out;
  }

  let scanTimer = null;
  let firstMutationAt = 0;
  function scheduleScan() {
    scheduleFold();
    if (Date.now() - st.lastSendAt > 20 * 60 * 1000) return;
    const now = Date.now();
    if (!scanTimer) firstMutationAt = now;
    clearTimeout(scanTimer);
    const wait = now - firstMutationAt > 5000 ? 0 : 1300;
    scanTimer = setTimeout(scan, wait);
  }

  async function scan() {
    scanTimer = null;
    const blocks = collectBlocks();
    const now = Date.now();
    for (const b of blocks) {
      if (st.seen.has(b.key)) continue;
      if (!st.pending.has(b.key)) {
        st.pending.set(b.key, now);
        setTimeout(scan, 1600);
        continue;
      }
      if (now - st.pending.get(b.key) < 1400) {
        setTimeout(scan, 1600);
        continue;
      }
      st.pending.delete(b.key);
      st.seen.add(b.key);
      const res = await bridge({ type: 'capture', text: b.text, source: SITE.name });
      const changed = (res?.results || []).filter((x) => x.changed);
      const profChanged = !!res?.profile?.changed;
      if (changed.length || profChanged) {
        if (profChanged) st.settings.profileEmpty = false;
        if (changed.length) st.settings.projectCount = Math.max(1, st.settings.projectCount || 0);
        bridge({ type: 'hello', force: true });
        renderPill();
        const names = [
          ...(profChanged ? [T.aboutMeLabel] : []),
          ...changed.map((x) => `「${x.project}」`),
        ].join('');
        toast(T.saved(names, changed.some((x) => x.created)), {
          label: T.undo,
          run: async () => {
            if (profChanged) await bridge({ type: 'undoProfile' });
            for (const x of changed) await bridge({ type: 'undo', name: x.project });
            toast(T.undone);
          },
        });
      }
    }
    for (const [k, t0] of st.pending) if (now - t0 > 60000) st.pending.delete(k);
  }

  // ---------- 网页端气泡自动折叠附带的交接单 ----------
  let foldTimer = null;
  function scheduleFold() {
    clearTimeout(foldTimer);
    foldTimer = setTimeout(foldInjectedMessages, 180);
  }

  function makeFoldBtn(onToggle) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-handoff-ui', '');
    btn.setAttribute('data-handoff-fold-btn', '');
    btn.textContent = T.foldExpand;
    btn.style.cssText = [
      'display:inline-flex', 'align-items:center', 'gap:4px', 'margin-top:6px',
      'padding:3px 10px', 'border-radius:999px', 'font-size:12px', 'line-height:1.4',
      'cursor:pointer', 'border:1px solid rgba(128,128,128,.28)',
      'background:rgba(128,128,128,.12)', 'color:inherit', 'opacity:.85',
    ].join(';');
    let expanded = false;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      expanded = !expanded;
      btn.textContent = expanded ? T.foldCollapse : T.foldExpand;
      onToggle(expanded);
    });
    return btn;
  }

  function foldInjectedMessages() {
    if (!document.body) return;
    try {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const targets = [];
      let n;
      while ((n = walker.nextNode())) {
        if (!n.nodeValue || !FOLD_START_RE.test(n.nodeValue)) continue;
        const p = n.parentElement;
        if (!p || ours(p) || p.closest('[contenteditable="true"], textarea, pre, code, script, style, [data-handoff-folded]')) continue;
        targets.push(n);
      }
      for (const tn of targets) {
        if (!document.contains(tn)) continue;
        const m = FOLD_START_RE.exec(tn.nodeValue || '');
        if (!m) continue;
        const beforeText = tn.nodeValue.slice(0, m.index).trim();
        if (beforeText) {
          // 形态 A：提问与交接单在同一个文本节点里
          const tail = tn.splitText(m.index);
          tn.nodeValue = tn.nodeValue.replace(/[\s\n]+$/, '');
          const wrap = document.createElement('span');
          wrap.setAttribute('data-handoff-folded', 'body');
          wrap.style.display = 'none';
          const parent = tn.parentNode;
          parent.insertBefore(wrap, tail);
          wrap.appendChild(tail);
          const extraHidden = [];
          let sib = wrap.nextElementSibling;
          while (sib && extraHidden.length < 25) {
            if (!ours(sib) && /(?:【关于我】|【项目：|【我手上的项目】|【规矩】|\[About me\]|\[Project:|\[My projects\]|\[Rule\]|【交接单】|\[HANDOFF\])/i.test(sib.innerText || '')) {
              sib.setAttribute('data-handoff-folded', 'item');
              sib.style.display = 'none';
              extraHidden.push(sib);
              sib = sib.nextElementSibling;
            } else break;
          }
          const br = document.createElement('br');
          parent.insertBefore(br, wrap);
          const btn = makeFoldBtn((open) => {
            wrap.style.display = open ? '' : 'none';
            for (const el of extraHidden) el.style.display = open ? '' : 'none';
          });
          parent.insertBefore(btn, wrap);
          continue;
        }
        // 形态 B：分隔线单独占一块（如 <p>）
        let block = tn.parentElement;
        while (block && block.parentElement && block.parentElement !== document.body && getComputedStyle(block).display === 'inline') {
          block = block.parentElement;
        }
        if (!block || !block.parentElement || block.parentElement === document.body) continue;
        const parent = block.parentElement;
        const kids = [...parent.children];
        const idx = kids.indexOf(block);
        if (idx <= 0) continue; // 前面没有用户提问块则宁可不折，防止误伤
        const prevText = kids.slice(0, idx).map((el) => (el.innerText || '').trim()).join('');
        if (!prevText) continue;
        const hidden = [];
        for (let i = idx; i < kids.length && hidden.length < 30; i++) {
          const el = kids[i];
          if (ours(el)) continue;
          el.setAttribute('data-handoff-folded', 'item');
          el.style.display = 'none';
          hidden.push(el);
        }
        if (!hidden.length) continue;
        const btn = makeFoldBtn((open) => {
          for (const el of hidden) el.style.display = open ? '' : 'none';
        });
        parent.insertBefore(btn, block);
      }
    } catch {}
  }

  // ---------- 页面上的小部件（藏在 Shadow DOM 里，不影响网页样式） ----------
  let host = null;
  let root = null;
  function ensureUI() {
    if (host || !document.body) return;
    host = document.createElement('div');
    host.setAttribute('data-handoff-ui', '');
    host.style.cssText = 'position:fixed;inset:auto;z-index:2147483646;top:0;left:0;width:0;height:0;';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; }
      .pill { position: fixed; display: none; align-items: center; gap: 3px; height: 28px; padding: 0 5px 0 6px; border-radius: 999px;
        background: rgba(255,255,255,.94); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
        color: #3c4043; border: 1px solid rgba(0,0,0,.09); box-shadow: 0 2px 10px rgba(0,0,0,.07);
        font-size: 12px; white-space: nowrap; user-select: none; transition: border-color .15s, background .15s, box-shadow .15s; }
      .pill:hover { box-shadow: 0 3px 14px rgba(0,0,0,.11); }
      .pill.on { background: rgba(255,250,248,.96); color: #9c3d28; border-color: rgba(200,85,61,.32); font-weight: 500; }
      .pill.dim { color: #70757a; }
      .pill .logo { width: 16px; height: 16px; flex-shrink: 0; display: block; transition: opacity .15s, filter .15s; }
      .pill.dim .logo { opacity: .72; filter: saturate(.4); }
      .pill.dim:hover .logo { opacity: 1; filter: none; }
      .pill button { all: unset; cursor: pointer; padding: 2px 5px; border-radius: 999px; line-height: 1.2; }
      .pill .label-btn { display: inline-flex; align-items: center; gap: 5px; }
      .pill button:hover { background: rgba(0,0,0,.06); }
      .pill .x { color: #9aa0a6; font-size: 11px; padding: 2px 5px; }
      .pill .x:hover { color: #3c4043; background: rgba(0,0,0,.06); }
      .menu { position: fixed; display: none; min-width: 220px; max-height: 320px; overflow: auto; padding: 6px; border-radius: 12px;
        background: #fff; color: #222; border: 1px solid rgba(0,0,0,.1); box-shadow: 0 8px 30px rgba(0,0,0,.16); font-size: 13px; }
      .menu button { all: unset; display: block; width: 100%; box-sizing: border-box; padding: 7px 10px; border-radius: 8px; cursor: pointer; }
      .menu button:hover { background: #f4efe9; }
      .menu .sel { color: #c8553d; font-weight: 600; }
      .menu hr { border: 0; border-top: 1px solid #eee; margin: 4px 0; }
      .menu .label { padding: 6px 10px 2px; color: #999; font-size: 11px; }
      .toast { position: fixed; right: 20px; bottom: 24px; display: none; align-items: center; gap: 12px; max-width: 360px;
        padding: 10px 14px; border-radius: 12px; background: #1f2023; color: #fff; font-size: 13px; line-height: 1.5;
        box-shadow: 0 8px 30px rgba(0,0,0,.25); }
      .toast button { all: unset; cursor: pointer; color: #f09a85; font-weight: 700; }
      @media (prefers-color-scheme: dark) {
        .pill { background: rgba(38,40,44,.94); color: #ccc; border-color: rgba(255,255,255,.12); }
        .pill.on { background: rgba(54,36,32,.95); color: #f3a490; border-color: rgba(224,118,93,.38); }
        .pill.dim { color: #9aa0a6; }
        .pill .x:hover { color: #eee; background: rgba(255,255,255,.08); }
        .menu { background: #26282c; color: #eee; border-color: rgba(255,255,255,.12); }
        .menu button:hover { background: #33363b; }
        .menu hr { border-top-color: #3a3d42; }
      }
    </style>
    <div class="pill" part="pill"><button class="label-btn" type="button"><svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><rect x="4" y="4" width="56" height="56" rx="16" fill="#c8553d"/><rect x="13" y="16" width="22" height="29" rx="4.5" fill="none" stroke="#fff" stroke-width="4.5" opacity=".58"/><rect x="28" y="20" width="23" height="29" rx="4.5" fill="#fff"/><path d="M33.5 31h12M33.5 38.5h8" stroke="#c8553d" stroke-width="4" stroke-linecap="round"/></svg><span class="label-txt"></span></button><button class="x" type="button" title="">✕</button></div>
    <div class="menu"></div>
    <div class="toast"><span class="msg"></span><button class="act"></button></div>`;
    document.documentElement.appendChild(host);
    root.querySelector('.pill').addEventListener('mousedown', (e) => e.preventDefault());
    root.querySelector('.menu').addEventListener('mousedown', (e) => e.preventDefault());
    root.querySelector('.label-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (isMigrateHint()) return runMigrate();
      toggleMenu();
    });
    root.querySelector('.x').addEventListener('click', (e) => {
      e.stopPropagation();
      if (st.injected) return;
      st.choice = shouldInject() ? { skip: true } : null;
      if (!st.choice && !st.armed) st.choice = { mode: 'auto' };
      renderPill();
    });
    document.addEventListener('click', (e) => {
      if (!ours(e.target) && root?.querySelector('.menu')?.style.display === 'block') {
        hideMenu();
        renderPill();
      }
    });
  }

  function isMigrateHint() {
    return (
      st.settings.online &&
      st.settings.profileEmpty &&
      !st.settings.projectCount &&
      !st.injected &&
      !st.choice &&
      st.armed &&
      st.settings.autoInject
    );
  }

  function findAnyEditor() {
    if (st.editor && document.contains(st.editor)) return st.editor;
    for (const c of document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) {
      const ed = editorFromNode(c);
      if (ed) return ed;
    }
    return null;
  }

  async function runMigrate() {
    hideMenu();
    const res = await bridge({ type: 'migratePrompt' });
    const prompt = res?.prompt;
    if (!prompt) return toast(`${T.offline}：${T.offlineTip}`);
    const ed = findAnyEditor();
    if (!ed || readEditor(ed).trim()) {
      await copyText(prompt);
      return toast(T.migrateNonEmpty);
    }
    st.editor = ed;
    st.injected = true;
    noteSend();
    renderPill();
    const ok = await appendText(ed, prompt);
    if (!ok) {
      await copyText(prompt);
      return toast(T.migrateNonEmpty);
    }
    await sleep(80);
    st.bypass = true;
    try {
      fireEnter(ed);
    } finally {
      st.bypass = false;
    }
    let sent = await waitSent(ed, 900);
    if (!sent && SITE.clickFallback) {
      const btn = findSendButton(ed);
      if (btn) {
        st.bypass = true;
        try {
          btn.click();
        } finally {
          st.bypass = false;
        }
        sent = await waitSent(ed, 1800);
      }
    }
    toast(sent ? T.migrateSent(SITE.name) : T.migrateNotSent);
  }

  function labelFor() {
    if (!st.settings.online && !st.settings.cached) return T.offline;
    if (st.injected) return null;
    if (st.choice?.skip) return T.off;
    if (isMigrateHint()) return T.migratePill(SITE.name);
    const auto = st.choice?.mode === 'auto' || !st.choice;
    if (st.choice?.project) return `${T.brand} · ${st.choice.project}`;
    if (st.choice?.mode === 'overview') return `${T.brand} · ${T.overview}`;
    if (st.choice?.mode === 'profile') return `${T.brand} · ${T.profile}`;
    if (!st.armed && !st.choice) return T.add;
    if (auto) {
      if (st.match) return `${T.brand} · ${st.match}`;
      const fb = st.settings.fallback;
      if (fb === 'none') return `${T.brand} · ${T.off}`;
      return `${T.brand} · ${fb === 'profile' ? T.profile : fb === 'rules' ? T.rules : T.overview}`;
    }
    return T.brand;
  }

  function positionUI() {
    if (!root) return;
    const pill = root.querySelector('.pill');
    const ed = st.editor && document.contains(st.editor) ? st.editor : null;
    if (!ed || pill.style.display === 'none') return;
    const r = ed.getBoundingClientRect();
    if (r.width === 0) return;
    const w = pill.offsetWidth || 160;
    const top = Math.max(4, r.top - 32);
    const left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w));
    pill.style.top = `${top}px`;
    pill.style.left = `${left}px`;
  }

  function renderPill() {
    ensureUI();
    if (!root) return;
    const pill = root.querySelector('.pill');
    const ed = st.editor && document.contains(st.editor) ? st.editor : null;
    const label = labelFor();
    const focused = ed && (document.activeElement === ed || ed.contains(document.activeElement));
    const menuOpen = root.querySelector('.menu').style.display === 'block';
    const inOurs = document.activeElement === host || ours(document.activeElement);
    const active = st.armed || st.choice || focused || menuOpen || inOurs;
    const show = ed && label && active && (readEditor(ed).trim() || active);
    if (!show) {
      pill.style.display = 'none';
      hideMenu();
      return;
    }
    pill.style.display = 'flex';
    pill.classList.toggle('on', shouldInject());
    pill.classList.toggle('dim', !shouldInject());
    root.querySelector('.label-txt').textContent = label;
    const x = root.querySelector('.x');
    x.style.display = (st.settings.online || st.settings.cached) && (st.armed || st.choice) ? '' : 'none';
    x.textContent = shouldInject() ? '✕' : '↺';
    x.title = shouldInject() ? T.off : T.auto;
    positionUI();
  }

  async function toggleMenu() {
    const menu = root.querySelector('.menu');
    if (menu.style.display === 'block') return hideMenu();
    if (!st.settings.online && !st.settings.cached) {
      toast(`${T.offline}：${T.offlineTip}`);
      return;
    }
    const state = await bridge({ type: 'projects' });
    st.projects = state?.projects || st.projects;
    const cur = st.choice?.project || (st.choice ? null : st.match);
    const items = st.projects
      .filter((p) => !p.archived)
      .map((p) => `<button data-p="${escapeHtml(p.name)}" class="${cur === p.name ? 'sel' : ''}">${escapeHtml(p.name)}</button>`)
      .join('');
    menu.innerHTML = `${items ? `<div class="label">${T.brand}</div>${items}<hr>` : ''}
      <button data-m="overview">${T.menuOverview}</button>
      <button data-m="profile">${T.menuProfile}</button>
      <button data-m="skip">${T.menuOff}</button><hr>
      <button data-m="migrate">${T.migrateMenu(SITE.name)}</button>
      <button data-m="open">${T.menuOpen}</button>`;
    menu.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (b.dataset.p) {
          st.injected = false;
          st.choice = { mode: 'project', project: b.dataset.p };
        } else if (b.dataset.m === 'skip') {
          st.choice = { skip: true };
        } else if (b.dataset.m === 'migrate') {
          return runMigrate();
        } else if (b.dataset.m === 'open') {
          bridge({ type: 'openApp' });
        } else {
          st.injected = false;
          st.choice = { mode: b.dataset.m };
        }
        hideMenu();
        renderPill();
        if (st.editor && document.contains(st.editor)) st.editor.focus();
      }),
    );
    const pillEl = root.querySelector('.pill');
    if (pillEl.style.display === 'none') {
      pillEl.style.display = 'flex';
      positionUI();
    }
    const pill = pillEl.getBoundingClientRect();
    menu.style.display = 'block';
    const mh = menu.offsetHeight;
    menu.style.left = `${Math.min(window.innerWidth - 240, pill.left)}px`;
    menu.style.top = `${pill.top - mh - 6 > 4 ? pill.top - mh - 6 : pill.bottom + 6}px`;
  }
  function hideMenu() {
    if (root) root.querySelector('.menu').style.display = 'none';
  }

  function toast(msg, action) {
    ensureUI();
    if (!root) return;
    const el = root.querySelector('.toast');
    el.querySelector('.msg').textContent = msg;
    const btn = el.querySelector('.act');
    if (action) {
      btn.textContent = action.label;
      btn.style.display = '';
      btn.onclick = () => {
        el.style.display = 'none';
        action.run();
      };
    } else btn.style.display = 'none';
    el.style.display = 'flex';
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (el.style.display = 'none'), action ? 7000 : 3500);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return !!(await bridge({ type: 'copy', text }));
    }
  }

  // ---------- 输入时猜项目 ----------
  let matchTimer = null;
  function onInput(e) {
    const ed = editorFromEvent(e);
    if (!ed) return;
    st.editor = ed;
    clearTimeout(matchTimer);
    matchTimer = setTimeout(async () => {
      if (st.injected || !(st.armed || st.choice)) return renderPill();
      const text = readEditor(ed);
      if (text.trim().length >= 2 && st.settings.online) {
        const r = await bridge({ type: 'match', text });
        st.match = r?.project || null;
      } else if (!text.trim()) st.match = null;
      renderPill();
    }, 350);
    renderPill();
  }

  async function refreshSettings() {
    const s = await bridge({ type: 'hello' });
    if (s) {
      st.settings = { ...st.settings, ...s };
      T = TXT[s.lang === 'en' ? 'en' : 'zh'];
    }
    renderPill();
  }

  // ---------- 启动 ----------
  function boot() {
    st.armed = isNewChat();
    ensureUI();
    // 有的编辑器自己接管输入、不触发 input 事件，所以几种事件都听
    for (const t of ['input', 'beforeinput', 'keyup', 'compositionend', 'paste']) document.addEventListener(t, onInput, true);
    document.addEventListener('focusin', (e) => {
      const ed = editorFromEvent(e);
      if (ed) {
        st.editor = ed;
        renderPill();
      }
    }, true);
    document.addEventListener('focusout', () => setTimeout(renderPill, 150), true);
    new MutationObserver(() => scheduleScan()).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    setInterval(() => {
      if (location.href !== st.url) onUrlChange();
      positionUI();
      foldInjectedMessages();
    }, 400);
    window.addEventListener('resize', positionUI);
    document.addEventListener('scroll', positionUI, true);
    document.addEventListener('visibilitychange', () => !document.hidden && refreshSettings());
    refreshSettings();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  // 测试用：让测试脚本能看到内部状态
  window.__handoffState = st;
})();
