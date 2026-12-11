'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const KEY_FILE = path.join(DATA, '.recter-key');
const VAULT_FILE = path.join(DATA, '.recter-vault');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const MAX_BODY = 1024 * 1024;
fs.mkdirSync(DATA, { recursive: true });

const PROVIDERS = [
  { id: 'gemini', name: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', kind: 'openai' },
  { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', kind: 'openai' },
  { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', kind: 'openai' },
  { id: 'zai', name: 'Z.ai', baseUrl: 'https://api.z.ai/api/paas/v4', kind: 'openai' },
  { id: 'aihubmix', name: 'AIHubMix', baseUrl: 'https://aihubmix.com/v1', kind: 'openai' },
  { id: 'requesty', name: 'Requesty', baseUrl: 'https://router.requesty.ai/v1', kind: 'openai' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', kind: 'openai' },
  { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', kind: 'openai' },
  { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', kind: 'openai' },
  { id: 'anthropic', name: 'Anthropic / Claude', baseUrl: 'https://api.anthropic.com', kind: 'anthropic' }
];

function getMasterKey() {
  if (fs.existsSync(KEY_FILE)) {
    const k = fs.readFileSync(KEY_FILE);
    if (k.length !== 32) throw new Error('Recter encryption key file is invalid.');
    return k;
  }
  const k = crypto.randomBytes(32);
  const fd = fs.openSync(KEY_FILE, 'wx', 0o600);
  try { fs.writeFileSync(fd, k); } finally { fs.closeSync(fd); }
  try { fs.chmodSync(KEY_FILE, 0o600); } catch {}
  return k;
}
const MASTER_KEY = getMasterKey();
function loadVault() {
  if (!fs.existsSync(VAULT_FILE)) return {};
  try {
    const box = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', MASTER_KEY, Buffer.from(box.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
    const plain = Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()]);
    return JSON.parse(plain.toString('utf8'));
  } catch {
    throw new Error('Recter could not unlock its encrypted key vault. Do not delete the vault; restore the matching .recter-key file.');
  }
}
function saveVault(vault) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(vault), 'utf8'), cipher.final()]);
  const box = JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: enc.toString('base64') });
  const tmp = VAULT_FILE + '.tmp';
  fs.writeFileSync(tmp, box, { mode: 0o600 });
  fs.renameSync(tmp, VAULT_FILE);
  try { fs.chmodSync(VAULT_FILE, 0o600); } catch {}
}
let vault = loadVault();

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}
function safeEqual(a, b) { return a === b; }
function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // local CLI / direct navigation
  try {
    const u = new URL(origin);
    return u.hostname === '127.0.0.1' && Number(u.port) === PORT;
  } catch { return false; }
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '', size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Request too large.'), { status: 413 })); req.destroy(); return; }
      data += chunk.toString('utf8');
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch { reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
function providerById(id) { return PROVIDERS.find(p => p.id === id); }
function publicProviders() {
  return PROVIDERS.map(p => {
    const c = vault[p.id] || {};
    return { id: p.id, name: p.name, baseUrl: c.baseUrl || p.baseUrl, enabled: c.enabled !== false && !!c.apiKey, hasKey: !!c.apiKey, model: c.model || '' };
  });
}
function validateBaseUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('Enter a valid provider base URL.'); }
  if (u.protocol !== 'https:') throw new Error('Provider URLs must use HTTPS.');
  if (u.username || u.password || u.hash) throw new Error('Provider URL cannot contain credentials or a fragment.');
  const host = u.hostname.toLowerCase();
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) throw new Error('Use a provider hostname, not an IP address.');
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) throw new Error('Local and private network URLs are not allowed.');
  return u.toString().replace(/\/$/, '');
}
function cleanMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 40) throw new Error('Messages must be an array of 1–40 items.');
  return messages.map(m => {
    if (!m || !['user', 'assistant', 'system'].includes(m.role) || typeof m.content !== 'string') throw new Error('Invalid chat message.');
    return { role: m.role, content: m.content.slice(0, 100000) };
  });
}
async function upstreamFetch(url, options, timeoutMs = 90000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...options, signal: controller.signal, redirect: 'error' }); }
  finally { clearTimeout(timer); }
}
async function getModels(provider, config) {
  const base = validateBaseUrl(config.baseUrl || provider.baseUrl);
  let url, headers;
  if (provider.kind === 'anthropic') {
    url = base + '/v1/models';
    headers = { 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' };
  } else {
    url = base + '/models';
    headers = { Authorization: 'Bearer ' + config.apiKey };
  }
  const r = await upstreamFetch(url, { headers });
  const raw = await r.text();
  if (!r.ok) throw new Error(`${provider.name} returned HTTP ${r.status}: ${raw.slice(0, 350)}`);
  let j; try { j = JSON.parse(raw); } catch { throw new Error('Provider returned invalid model-list JSON.'); }
  const items = j.data || j.models || [];
  return items.map(x => String(x.id || x.name || '').replace(/^models\//, '')).filter(Boolean).sort();
}
async function chatWith(provider, config, messages) {
  const base = validateBaseUrl(config.baseUrl || provider.baseUrl);
  if (provider.kind === 'anthropic') {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
    const conversation = messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: m.content }));
    const r = await upstreamFetch(base + '/v1/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': config.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: config.model, max_tokens: 4096, system, messages: conversation })
    });
    const raw = await r.text();
    if (!r.ok) throw new Error(`${provider.name} HTTP ${r.status}: ${raw.slice(0, 500)}`);
    const j = JSON.parse(raw);
    const reply = (j.content || []).filter(x => x.type === 'text').map(x => x.text).join('\n');
    if (!reply) throw new Error(`${provider.name} returned an empty reply.`);
    return reply;
  }
  const r = await upstreamFetch(base + '/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + config.apiKey },
    body: JSON.stringify({ model: config.model, messages, stream: false, temperature: 0.7 })
  });
  const raw = await r.text();
  if (!r.ok) throw new Error(`${provider.name} HTTP ${r.status}: ${raw.slice(0, 500)}`);
  let j; try { j = JSON.parse(raw); } catch { throw new Error(`${provider.name} returned invalid JSON.`); }
  const reply = j.choices?.[0]?.message?.content;
  const text = typeof reply === 'string' ? reply : Array.isArray(reply) ? reply.map(x => x.text || '').join('') : '';
  if (!text) throw new Error(`${provider.name} returned an empty reply.`);
  return text;
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'");
  if (!checkOrigin(req)) return json(res, 403, { error: 'Blocked cross-origin request.' });
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, app: 'Recter', version: '1.0.1' });
    if (req.method === 'GET' && url.pathname === '/api/providers') return json(res, 200, { providers: publicProviders() });
    if (req.method === 'POST' && url.pathname.startsWith('/api/providers/')) {
      const id = url.pathname.split('/').pop();
      const provider = providerById(id);
      if (!provider) return json(res, 404, { error: 'Unknown provider.' });
      const body = await readBody(req);
      const old = vault[id] || {};
      const next = { ...old };
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) next.apiKey = body.apiKey.trim();
      if (body.clearKey === true) delete next.apiKey;
      if (typeof body.model === 'string') next.model = body.model.trim().slice(0, 300);
      // OpenRouter can choose an appropriate model automatically; users do not need to pick one manually.
      if (id === 'openrouter' && next.apiKey && !next.model) next.model = 'openrouter/auto';
      if (typeof body.enabled === 'boolean') next.enabled = body.enabled;
      if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) next.baseUrl = validateBaseUrl(body.baseUrl.trim());
      if (next.model && next.model.length > 300) throw new Error('Model name is too long.');
      vault[id] = next;
      saveVault(vault);
      return json(res, 200, { ok: true, provider: publicProviders().find(p => p.id === id) });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/models/')) {
      const id = url.pathname.split('/').pop(), p = providerById(id), c = vault[id];
      if (!p) return json(res, 404, { error: 'Unknown provider.' });
      if (!c?.apiKey) return json(res, 400, { error: 'Save an API key first.' });
      const models = await getModels(p, c);
      return json(res, 200, { models });
    }
    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const body = await readBody(req);
      const messages = cleanMessages(body.messages);
      const selected = typeof body.provider === 'string' ? body.provider : '';
      const candidates = (selected ? [providerById(selected)] : PROVIDERS).filter(Boolean)
        .filter(p => vault[p.id]?.apiKey && vault[p.id]?.model && vault[p.id]?.enabled !== false);
      if (!candidates.length) return json(res, 400, { error: 'No ready provider. Open Providers & keys and configure a key and model.' });
      const failures = [];
      for (const p of candidates) {
        try {
          const reply = await chatWith(p, vault[p.id], messages);
          return json(res, 200, { reply, provider: p.name, providerId: p.id, model: vault[p.id].model });
        } catch (e) {
          failures.push(`${p.name}: ${e.message}`);
          if (selected) break;
        }
      }
      return json(res, 502, { error: 'All configured providers failed.', details: failures });
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const file = path.join(PUBLIC, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return fs.createReadStream(file).pipe(res);
    }
    if (req.method === 'GET' && url.pathname.startsWith('/')) {
      const name = path.basename(url.pathname);
      const file = path.join(PUBLIC, name);
      if (name && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'Content-Type': name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/octet-stream' });
        return fs.createReadStream(file).pipe(res);
      }
    }
    return json(res, 404, { error: 'Not found.' });
  } catch (e) {
    const status = e.status || 500;
    return json(res, status, { error: e.message || 'Server error.' });
  }
});
server.listen(PORT, HOST, () => {
  console.log(`Recter is ready: http://${HOST}:${PORT}`);
  console.log('This is a local web app. Keep this terminal open while using Recter.');
});
server.on('error', e => { console.error('Recter could not start:', e.message); process.exitCode = 1; });