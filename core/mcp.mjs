// MCP 连接器：支持 MCP 的 AI 软件（桌面版 AI 助手、编程工具等）装上它以后，
// 会自己读交接单、自己写进展，用户什么都不用做。
//
// 两种用法：
// - 本机：AI 软件启动 `handoff mcp`，通过标准输入输出说话（stdio）
// - 远程（进阶）：POST http://<地址>/mcp/<密钥>
//
// 只用到 tools 这一块，各版本协议都兼容。

import { VERSION } from './lib/paths.mjs';
import { truncate } from './lib/text.mjs';
import { discoverLocalSources } from './lib/discover.mjs';
import { formatSourcesMaterial } from './lib/organize.mjs';

const INSTRUCTIONS_ZH = [
  '这是用户的「交接单」：记录用户是谁、手上每个项目做到哪了，在不同 AI 之间共用。',
  '1. 开始一段新对话，或者用户提到某个项目时，先调用 handoff_get 读一下，然后直接接着干，不用复述。',
  '2. 某个项目有了实质进展（做完一步、定了一件事、换了方向），或者用户说「收工」，调用 handoff_save 存进去。',
  '3. 项目名尽量沿用交接单里已有的名字。',
  '4. 如果了解到用户新的长期身份、业务方向或沟通偏好，调用 handoff_update_profile 更新「关于我」。',
  '5. 如果首次调用 handoff_get 发现交接单为空，可调用 handoff_discover_local 只读查看电脑里已有的旧 AI 设定文件，做语义去重并拆出核心背景和项目后，调用 handoff_update_profile 和 handoff_save 帮用户一次性建档。',
].join('\n');

const TOOLS = [
  {
    name: 'handoff_get',
    title: '读交接单',
    description:
      '读取用户的交接单：关于用户本人的信息 + 项目进度。新对话开始、或用户提到某个项目时调用。传 project 读这个项目的完整交接单；不传就返回所有进行中项目的概览。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: '项目名（可选）' },
        text: { type: 'string', description: '用户这次说的话（可选，用来猜是哪个项目）' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'handoff_save',
    title: '存进交接单',
    description:
      '把某个项目的最新进展存进交接单，下次在任何 AI 里都能接着做。进度/下一步/卡点会替换旧的，定了的事会追加。项目不存在会自动新建。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: '项目名，尽量沿用已有的' },
        progress: { type: 'string', description: '现在做到哪了，一句话' },
        next: { type: 'string', description: '接下来做什么' },
        blockers: { type: 'string', description: '卡在哪；没有就写“无”' },
        decisions: { type: 'array', items: { type: 'string' }, description: '这次新定下的事，每条一句' },
        keywords: { type: 'array', items: { type: 'string' }, description: '方便以后认出这个项目的关键词（可选）' },
      },
      required: ['project'],
    },
  },
  {
    name: 'handoff_update_profile',
    title: '更新关于我',
    description:
      '把用户新明确的长期背景、工作重心或沟通偏好追加/更新到「关于我」档案中（自动去重和备份）。',
    inputSchema: {
      type: 'object',
      properties: {
        items: { type: 'array', items: { type: 'string' }, description: '要记下的个人背景或偏好，每条一句' },
      },
      required: ['items'],
    },
  },
  {
    name: 'handoff_list',
    title: '列出项目',
    description: '列出交接单里的所有项目和各自的进度。',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'handoff_discover_local',
    title: '发现本机旧 AI 背景',
    description: '只读扫描电脑里已有的 CLAUDE.md、AGENTS.md、GEMINI.md、Cursor 规则等文件（已脱敏去重），便于首次建档时提纯拆分。',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
];

const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });

function callTool(name, args, { store, source }) {
  args = args || {};
  if (name === 'handoff_get') {
    const r = store.context({
      mode: args.project ? 'project' : args.text ? 'auto' : 'overview',
      project: args.project,
      text: args.text || '',
      channel: 'mcp',
    });
    return text(r.text || '交接单里还没有内容。');
  }
  if (name === 'handoff_save') {
    const r = store.saveStructured(args, source);
    if (!r.changed) return text(`「${r.project}」和交接单里的一样，没有变化。`);
    return text(`${r.created ? '已新建' : '已更新'}「${r.project}」的交接单。`);
  }
  if (name === 'handoff_update_profile') {
    const items = Array.isArray(args.items) ? args.items : args.item ? [args.item] : [];
    const r = store.updateProfileItems(items, source);
    if (!r.changed) return text('「关于我」里已经有这些内容，没有变化。');
    return text(`已更新「关于我」（新增 ${r.added.length} 条，更新 ${r.updated.length} 条）。`);
  }
  if (name === 'handoff_list') {
    const list = store.listProjects();
    if (!list.length) return text('还没有项目。');
    return text(
      list
        .map((p) => {
          let s = `· ${p.name}${p.archived ? '（已归档）' : ''}`;
          if (p.progress) s += `：${truncate(p.progress, 80)}`;
          if (p.next) s += ` → 下一步：${truncate(p.next, 60)}`;
          if (p.updatedAt) s += `（${p.updatedAt}${p.source ? ' · ' + p.source : ''}）`;
          return s;
        })
        .join('\n'),
    );
  }
  if (name === 'handoff_discover_local') {
    const sources = discoverLocalSources();
    if (!sources.length) return text('电脑里没有找到可导入的旧 AI 背景文件。');
    return text(
      `发现 ${sources.length} 份本机旧 AI 背景文件（已过滤敏感信息并初步去重）：\n\n${formatSourcesMaterial(sources)}\n\n请做语义去重后调用 handoff_update_profile 更新「关于我」，并把提到的活跃项目分别用 handoff_save 存进去。`,
    );
  }
  return text(`没有这个工具：${name}`, true);
}

/** 处理一条（或一批）JSON-RPC 消息；通知类消息返回 null */
export async function handleRpc(msg, ctx) {
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map((m) => handleRpc(m, ctx)))).filter(Boolean);
    return out.length ? out : null;
  }
  if (!msg || typeof msg !== 'object') return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;
  const reply = (result) => (isNotification ? null : { jsonrpc: '2.0', id, result });
  const fail = (code, message) => (isNotification ? null : { jsonrpc: '2.0', id, error: { code, message } });

  try {
    switch (method) {
      case 'initialize': {
        const want = params?.protocolVersion;
        if (params?.clientInfo?.name && ctx.setClient) ctx.setClient(params.clientInfo.name);
        return reply({
          protocolVersion: /^\d{4}-\d{2}-\d{2}$/.test(want || '') ? want : '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'ai-handoff', title: '交接单', version: VERSION },
          instructions: INSTRUCTIONS_ZH,
        });
      }
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: TOOLS });
      case 'tools/call':
        return reply(callTool(params?.name, params?.arguments, ctx));
      case 'resources/list':
        return reply({ resources: [] });
      case 'resources/templates/list':
        return reply({ resourceTemplates: [] });
      case 'prompts/list':
        return reply({ prompts: [] });
      default:
        if (typeof method === 'string' && method.startsWith('notifications/')) return null;
        return fail(-32601, `Method not found: ${method}`);
    }
  } catch (e) {
    if (method === 'tools/call') return reply(text(`出错了：${e.message}`, true));
    return fail(-32603, e.message);
  }
}

/** 本机用法：一行一条 JSON-RPC */
export function runStdio({ store }) {
  const ctx = { store, source: 'MCP' };
  ctx.setClient = (name) => {
    ctx.source = String(name).slice(0, 30);
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', async (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
        continue;
      }
      const out = await handleRpc(msg, ctx);
      if (out) process.stdout.write(JSON.stringify(out) + '\n');
    }
  });
  process.stdin.on('end', () => process.exit(0));
}
