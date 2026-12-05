import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-srv-'));
const PORT = 17000 + Math.floor(Math.random() * 900);
let proc;

function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request(
      { host: '127.0.0.1', port: PORT, method, path: p, headers: { Host: `127.0.0.1:${PORT}`, ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } },
      (res) => {
        let s = '';
        res.on('data', (c) => (s += c));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(s);
          } catch {}
          resolve({ status: res.statusCode, headers: res.headers, text: s, json });
        });
      },
    );
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

before(async () => {
  proc = spawn(process.execPath, [path.join(ROOT, 'core/cli.mjs'), 'start'], {
    env: { ...process.env, HANDOFF_DATA: DATA, HANDOFF_PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await req('GET', '/api/health');
      if (r.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});

after(() => proc?.kill());

test('本机访问正常', async () => {
  const r = await req('GET', '/api/health');
  assert.equal(r.json.app, 'ai-handoff');
  const page = await req('GET', '/');
  assert.equal(page.status, 200);
  assert.match(page.text, /交接单/);
});

test('别的网站读不到档案（跨域 Origin 被拒）', async () => {
  const r = await req('GET', '/api/state', { headers: { Origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
  const w = await req('POST', '/api/capture', { headers: { Origin: 'https://evil.example' }, body: { text: '【交接单】X\n进度：坏人写的' } });
  assert.equal(w.status, 403);
});

test('DNS 重绑定被拒（Host 不是 localhost）', async () => {
  const r = await req('GET', '/api/state', { headers: { Host: `evil.example:${PORT}` } });
  assert.equal(r.status, 403);
});

test('浏览器插件可以访问，并拿到 CORS 头', async () => {
  const origin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
  const r = await req('POST', '/api/ping', { headers: { Origin: origin }, body: { version: '0.1.0', browser: 'test' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers['access-control-allow-origin'], origin);
});

test('Safari 扩展携带 cross-site 头也可访问，非扩展域名被拒', async () => {
  const origin = 'safari-web-extension://test-id';
  const ok = await req('POST', '/api/ping', {
    headers: { Origin: origin, 'Sec-Fetch-Site': 'cross-site' },
    body: { version: '0.1.0', browser: 'Safari' },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['access-control-allow-origin'], origin);

  const bad = await req('GET', '/api/state', {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(bad.status, 403);
});

test('抓取 → 开场包 → 撤销 全流程', async () => {
  const cap = await req('POST', '/api/capture', { body: { text: '回复正文……\n【交接单】店铺改版\n进度：首页做完\n下一步：详情页', source: '豆包' } });
  assert.deepEqual(cap.json.results, [{ project: '店铺改版', created: true, changed: true }]);
  const ctx = await req('POST', '/api/context', { body: { mode: 'auto', text: '店铺改版的详情页怎么排' } });
  assert.equal(ctx.json.mode, 'project');
  assert.match(ctx.json.text, /【项目：店铺改版】/);
  const st = await req('GET', '/api/state');
  assert.equal(st.json.projects.length, 1);
  assert.equal(st.json.projects[0].source, '豆包');
  const pj = await req('GET', `/api/project?name=${encodeURIComponent('店铺改版')}`);
  assert.equal(pj.json.log.length, 1);
  await req('POST', '/api/capture', { body: { text: '【交接单】店铺改版\n进度：详情页做完', source: 'Kimi' } });
  await req('POST', '/api/undo', { body: { name: '店铺改版' } });
  const pj2 = await req('GET', `/api/project?name=${encodeURIComponent('店铺改版')}`);
  assert.equal(pj2.json.progress, '首页做完');
});

test('改名：编辑原文时改了标题', async () => {
  await req('POST', '/api/project/new', { body: { name: '旧名字' } });
  const md = (await req('GET', `/api/project?name=${encodeURIComponent('旧名字')}`)).json.md.replace('# 旧名字', '# 新名字');
  const r = await req('PUT', '/api/project', { body: { name: '旧名字', md } });
  assert.equal(r.json.name, '新名字');
  const st = await req('GET', '/api/state');
  assert.ok(st.json.projects.some((p) => p.name === '新名字'));
  assert.ok(!st.json.projects.some((p) => p.name === '旧名字'));
});

test('局域网访问：没开就拒，开了要密钥', async () => {
  const lanHost = { Host: `192.168.1.50:${PORT}` };
  assert.equal((await req('GET', '/api/state', { headers: lanHost })).status, 403);
  await req('PUT', '/api/config', { body: { lan: { enabled: true } } });
  await new Promise((r) => setTimeout(r, 300));
  const token = JSON.parse(fs.readFileSync(path.join(DATA, '.config.json'), 'utf8')).lan.token;
  assert.equal((await req('GET', '/api/state', { headers: lanHost })).status, 403);
  const withToken = await req('GET', `/?t=${token}`, { headers: lanHost });
  assert.equal(withToken.status, 302);
  const cookie = withToken.headers['set-cookie'][0].split(';')[0];
  const st = await req('GET', '/api/state', { headers: { ...lanHost, Cookie: cookie } });
  assert.equal(st.status, 200);
  assert.equal(st.json.local, false);
  assert.equal(st.json.config.lan.token, undefined, '手机端拿不到密钥本身');
  await req('PUT', '/api/config', { body: { lan: { enabled: false } } });
  await new Promise((r) => setTimeout(r, 300));
});

test('远程连接器：密钥不对就是 404，对了能用', async () => {
  assert.equal((await req('POST', '/mcp/wrongtoken', { body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 404);
  const token = JSON.parse(fs.readFileSync(path.join(DATA, '.config.json'), 'utf8')).mcpToken;
  const r = await req('POST', `/mcp/${token}`, { headers: { Host: 'abc.trycloudflare.com' }, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.result.tools.map((x) => x.name), ['handoff_get', 'handoff_save', 'handoff_update_profile', 'handoff_list', 'handoff_discover_local']);
});

test('静态文件不能越界读', async () => {
  const r = await req('GET', '/../lib/store.mjs');
  assert.notEqual(r.status, 200);
  const r2 = await req('GET', '/%2e%2e/lib/store.mjs');
  assert.notEqual(r2.status, 200);
});

test('MCP 本机模式：读、写、列', async () => {
  const p = spawn(process.execPath, [path.join(ROOT, 'core/cli.mjs'), 'mcp'], { env: { ...process.env, HANDOFF_DATA: DATA }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = [];
  let buf = '';
  p.stdout.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      lines.push(JSON.parse(buf.slice(0, i)));
      buf = buf.slice(i + 1);
    }
  });
  const sendMsg = (m) => p.stdin.write(JSON.stringify(m) + '\n');
  sendMsg({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'TestClient', version: '1' } } });
  sendMsg({ jsonrpc: '2.0', method: 'notifications/initialized' });
  sendMsg({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'handoff_save', arguments: { project: '小说', progress: '第一章', decisions: ['主角叫阿青'] } } });
  sendMsg({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'handoff_get', arguments: { project: '小说' } } });
  sendMsg({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'handoff_list', arguments: {} } });
  sendMsg({ jsonrpc: '2.0', id: 5, method: 'nope' });
  for (let i = 0; i < 50 && lines.length < 5; i++) await new Promise((r) => setTimeout(r, 50));
  p.kill();
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  assert.equal(byId[1].result.serverInfo.name, 'ai-handoff');
  assert.equal(byId[1].result.protocolVersion, '2025-06-18');
  assert.match(byId[2].result.content[0].text, /已新建「小说」/);
  assert.match(byId[3].result.content[0].text, /进度：第一章/);
  assert.match(byId[3].result.content[0].text, /handoff_save/);
  assert.match(byId[4].result.content[0].text, /小说：第一章/);
  assert.equal(byId[5].error.code, -32601);
  const saved = fs.readFileSync(path.join(DATA, 'projects', '小说.md'), 'utf8');
  assert.match(saved, /TestClient/, '记录里写明是哪个软件存的');
});

test('v0.2 接口：搬家咒语、本机导入、关于我撤销、局域网禁读本机文件', async () => {
  const mp = await req('GET', '/api/migrate-prompt');
  assert.equal(mp.status, 200);
  assert.match(mp.json.prompt, /【关于我】/);

  const imp = await req('POST', '/api/import-local', { body: { items: ['我是产品设计师', '回答先给结论'] } });
  assert.equal(imp.status, 200);
  assert.equal(imp.json.changed, true);

  const st1 = await req('GET', '/api/state');
  assert.equal(st1.json.profileEmpty, false);
  assert.match(st1.json.profile, /我是产品设计师/);

  const undone = await req('POST', '/api/undo', { body: { name: '__profile__' } });
  assert.equal(undone.status, 200);
  assert.equal(undone.json.profile, true);

  // 局域网无权调用 /api/discover
  await req('PUT', '/api/config', { body: { lan: { enabled: true } } });
  await new Promise((r) => setTimeout(r, 300));
  const token = JSON.parse(fs.readFileSync(path.join(DATA, '.config.json'), 'utf8')).lan.token;
  const lanHost = { Host: `192.168.1.50:${PORT}` };
  const c = (await req('GET', `/?t=${token}`, { headers: lanHost })).headers['set-cookie'][0].split(';')[0];
  const denied = await req('GET', '/api/discover', { headers: { ...lanHost, Cookie: c } });
  assert.equal(denied.status, 403);
  const deniedOrg = await req('POST', '/api/organize-local', { headers: { ...lanHost, Cookie: c }, body: {} });
  assert.equal(deniedOrg.status, 403);
  await req('PUT', '/api/config', { body: { lan: { enabled: false } } });
  await new Promise((r) => setTimeout(r, 300));
});

test('MCP：handoff_update_profile 与 handoff_discover_local', async () => {
  const p = spawn(process.execPath, [path.join(ROOT, 'core/cli.mjs'), 'mcp'], { env: { ...process.env, HANDOFF_DATA: DATA }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = [];
  let buf = '';
  p.stdout.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      lines.push(JSON.parse(buf.slice(0, i)));
      buf = buf.slice(i + 1);
    }
  });
  const sendMsg = (m) => p.stdin.write(JSON.stringify(m) + '\n');
  sendMsg({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Cursor', version: '1' } } });
  sendMsg({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'handoff_update_profile', arguments: { items: ['擅长产品增长'] } } });
  sendMsg({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'handoff_discover_local', arguments: {} } });
  for (let i = 0; i < 40 && lines.length < 3; i++) await new Promise((r) => setTimeout(r, 50));
  p.kill();
  assert.match(lines.find((l) => l.id === 2).result.content[0].text, /已更新「关于我」/);
  assert.ok(lines.find((l) => l.id === 3).result.content[0].text.length > 0);
});
