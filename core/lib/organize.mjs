// 借用户本机已安装的 AI（claude / gemini / codex / qwen）或网页 AI 对多份旧记忆做语义去重、提纯与项目拆分。
// 原则：零配置、不花额外 API 钱、严格超时兜底，失败时安静降级回预览导入。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { homeDir } from './paths.mjs';

const IS_WIN = process.platform === 'win32';
const MAX_SOURCE_CHARS = 6000;

function isExecutable(p) {
  try {
    fs.accessSync(p, IS_WIN ? fs.constants.F_OK : fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findBin(cmd) {
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean),
    path.join(homeDir(), '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  const exts = IS_WIN ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const d of dirs) {
    for (const ext of exts) {
      const full = path.join(d, cmd + ext);
      if (isExecutable(full)) return full;
    }
  }
  return null;
}

/** 探测本机可用的命令行 AI（只读检测，不启动进程） */
export function detectCliAgents() {
  if (process.env.HANDOFF_TEST_AI_BIN) {
    return [
      {
        id: 'test-ai',
        name: 'TestAI',
        bin: process.env.HANDOFF_TEST_AI_BIN,
        buildArgs: (prompt) => ['-p', prompt],
      },
    ];
  }
  if (process.env.HANDOFF_NO_EXEC === '1') return [];

  const defs = [
    { id: 'claude', name: 'Claude Code', buildArgs: (prompt) => ['-p', prompt] },
    { id: 'gemini', name: 'Gemini CLI', buildArgs: (prompt) => ['-p', prompt] },
    { id: 'codex', name: 'Codex', buildArgs: () => ['exec', '-'], stdinFullPrompt: true },
    { id: 'qwen', name: 'Qwen Code', buildArgs: (prompt) => ['-p', prompt] },
  ];
  const out = [];
  for (const d of defs) {
    const bin = findBin(d.id);
    if (bin) out.push({ ...d, bin });
  }
  return out;
}

/** 把脱敏去重后的本机旧文件整合成一段纯文本资料（受限于 MAX_SOURCE_CHARS） */
export function formatSourcesMaterial(sources) {
  let out = '';
  for (const src of sources || []) {
    const head = `\n### ${src.label} (${src.displayPath})\n`;
    const body = (src.items || []).map((x) => `- ${x}`).join('\n') + '\n';
    if (out.length + head.length + body.length > MAX_SOURCE_CHARS) {
      const rest = MAX_SOURCE_CHARS - out.length - head.length - 20;
      if (rest > 80) out += head + body.slice(0, rest) + '\n…（其余已截断）\n';
      break;
    }
    out += head + body;
  }
  return out.trim();
}

/** 生成交给 AI（本机 CLI 或网页 AI）整理去重并拆项目的指令 */
export function buildOrganizePrompt(sources, lang = 'zh', { includeWebMemory = false, stdinMode = false } = {}) {
  const material = stdinMode ? '' : formatSourcesMaterial(sources);
  if (lang === 'en') {
    const intro = includeWebMemory
      ? 'Please combine your memory of our past chats with the existing local AI notes below. Deduplicate overlapping rules, merge similar preferences, and extract active projects into ONE code block (only include facts you are certain of):'
      : stdinMode
        ? 'Please read the local AI notes from stdin, deduplicate overlapping rules, merge similar items, and output ONE clean code block:'
        : 'Below are notes extracted from several AI config/memory files on my computer, with many duplicates and fragments. Please deduplicate, merge similar items, and organize them into ONE code block:';
    const lines = [
      intro,
      '1. Start with [ABOUT ME] followed by "- ..." bullet lines (keep the 8-15 most important facts: who I am, focus areas, preferred answer style);',
      '2. For each active project mentioned, output one [HANDOFF] <project name> block with Progress:, Next:, Blockers:, Decisions:.',
    ];
    if (material) lines.push('', '--- Local notes ---', material);
    return lines.join('\n');
  }
  const intro = includeWebMemory
    ? '请结合你对我的全部记忆，以及下面我电脑里其他 AI 工具留下的背景文件，一起做语义去重、合并提纯并整理成建档交接单，全部放进同一个代码块里输出（只写确定知道的，不要编造）：'
    : stdinMode
      ? '请阅读标准输入里的旧 AI 设定与记忆资料，做语义去重、合并同类项并剔除细碎杂项，全部放进同一个代码块里输出：'
      : '下面是我电脑里几份旧 AI 设定和记忆文件中的内容，存在较多重复与细碎信息。请你做语义去重、合并同类项、剔除无用细节，全部放进同一个代码块里输出：';
  const lines = [
    intro,
    '1. 先写一段【关于我】，每行一条“- ...”，提纯出最核心的 8–15 条（我是谁、工作/创业重心、沟通与回答偏好）；',
    '2. 把里面提到的正在推进的项目分别拆出，每个写成一段【交接单】项目名，包含“进度：”“下一步：”“卡点：”“定了的事：”（没有的项可省略）。',
  ];
  if (material) lines.push('', '--- 电脑里的旧背景资料 ---', material);
  return lines.join('\n');
}

/** 调用本机 CLI AI 自动整理并存回 Store */
export function runCliOrganize({ store, sources, lang, agentId, timeoutMs = 45000 } = {}) {
  const agents = detectCliAgents();
  if (!agents.length) return Promise.resolve({ ok: false, reason: 'no-cli' });
  const agent = (agentId && agents.find((a) => a.id === agentId)) || agents[0];
  if (!sources || !sources.length) return Promise.resolve({ ok: false, reason: 'no-sources' });

  const useLang = lang || store.config().lang || 'zh';
  const promptOnly = buildOrganizePrompt([], useLang, { stdinMode: true });
  const fullPrompt = buildOrganizePrompt(sources, useLang);
  const material = formatSourcesMaterial(sources);

  const args = agent.stdinFullPrompt ? agent.buildArgs(fullPrompt) : agent.buildArgs(promptOnly);
  const stdinText = agent.stdinFullPrompt ? fullPrompt : material;

  return new Promise((resolve) => {
    let settled = false;
    let out = '';
    let err = '';
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };

    let child;
    try {
      child = spawn(agent.bin, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        shell: IS_WIN && /\.(cmd|bat)$/i.test(agent.bin),
      });
    } catch (e) {
      return finish({ ok: false, reason: 'spawn-error', detail: e.message });
    }

    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {}
      finish({ ok: false, reason: 'timeout', agent: agent.name });
    }, timeoutMs);
    timer.unref?.();

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (c) => {
      if (out.length < 512 * 1024) out += c;
    });
    child.stderr.on('data', (c) => {
      if (err.length < 32 * 1024) err += c;
    });
    child.on('error', (e) => finish({ ok: false, reason: 'spawn-error', detail: e.message, agent: agent.name }));
    child.on('close', (code) => {
      if (code !== 0 || !out.trim()) {
        return finish({ ok: false, reason: 'exit-error', code, detail: err.trim().split('\n')[0] || '', agent: agent.name });
      }
      const cap = store.capture(out, agent.name);
      if (!cap.found || (!cap.profile?.changed && !cap.results.some((x) => x.changed))) {
        return finish({ ok: false, reason: 'no-blocks', agent: agent.name });
      }
      finish({ ok: true, agent: agent.name, ...cap });
    });

    try {
      child.stdin.end(stdinText, 'utf8');
    } catch {}
  });
}
