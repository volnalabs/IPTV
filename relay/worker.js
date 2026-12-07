/**
 * IPTV QR Pair Relay — легковесный Cloudflare Worker для обмена зашифрованными ссылками
 * между телефоном (docs/pair/index.html) и телевизором Samsung/LG (web/app.js).
 *
 * Полностью совместим с протоколом ntfy.sh:
 *   POST /<topic>                     — принять зашифрованный токен от телефона
 *   GET  /<topic>/json?poll=1         — вернуть NDJSON-строки для XHR-поллинга ТВ
 *   GET  /<topic>                     — вернуть JSON-массив сообщений
 *
 * Хранение: опциональный KV namespace `PAIR_KV` (TTL 10 минут) или встроенный in-memory Map fallback.
 * Подключение в web/app.js: замените константу PAIR_RELAY_URL на URL вашего воркера.
 */

const TTL_SEC = 600; // 10 минут
const MAX_BODY = 16384; // 16 КБ
const MAX_MSGS = 10;
const TOPIC_RE = /^iptv-pair-v1-[A-Za-z0-9_-]{6,32}$/;

const memStore = new Map();

function corsHeaders(extra) {
  return Object.assign({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store'
  }, extra || {});
}

function pruneMem(nowSec) {
  for (const [key, entry] of memStore.entries()) {
    if (!entry || entry.expiresAt <= nowSec) memStore.delete(key);
  }
}

async function readMessages(env, topic, nowSec) {
  if (env && env.PAIR_KV && typeof env.PAIR_KV.get === 'function') {
    const raw = await env.PAIR_KV.get(topic);
    if (!raw) return [];
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list.filter((m) => m && nowSec - m.time <= TTL_SEC) : [];
    } catch (e) {
      return [];
    }
  }
  pruneMem(nowSec);
  const entry = memStore.get(topic);
  if (!entry || entry.expiresAt <= nowSec) return [];
  return entry.items.filter((m) => m && nowSec - m.time <= TTL_SEC);
}

async function writeMessages(env, topic, items, nowSec) {
  const trimmed = items.slice(-MAX_MSGS);
  if (env && env.PAIR_KV && typeof env.PAIR_KV.put === 'function') {
    await env.PAIR_KV.put(topic, JSON.stringify(trimmed), { expirationTtl: TTL_SEC });
    return;
  }
  memStore.set(topic, { items: trimmed, expiresAt: nowSec + TTL_SEC });
}

function parseSinceSec(raw, nowSec) {
  if (!raw || raw === 'all') return 0;
  const num = Number(raw);
  if (Number.isFinite(num) && num > 0) return Math.floor(num);
  const m = /^(\d+)([smh])$/.exec(raw);
  if (!m) return 0;
  const mult = m[2] === 'h' ? 3600 : m[2] === 'm' ? 60 : 1;
  return Math.max(0, nowSec - Number(m[1]) * mult);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const url = new URL(request.url);
    const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);

    if (parts.length === 0 && request.method === 'GET') {
      return new Response(JSON.stringify({ ok: true, service: 'iptv-pair-relay', ttlSec: TTL_SEC }), {
        status: 200,
        headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
      });
    }

    const topic = parts[0] || '';
    const sub = parts[1] || '';
    if (!TOPIC_RE.test(topic)) {
      return new Response(JSON.stringify({ error: 'invalid topic' }), {
        status: 400,
        headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
      });
    }

    const nowSec = Math.floor(Date.now() / 1000);

    if (request.method === 'POST' && !sub) {
      const text = (await request.text()).trim();
      if (!text || text.length > MAX_BODY) {
        return new Response(JSON.stringify({ error: 'invalid payload size' }), {
          status: 400,
          headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
        });
      }
      const list = await readMessages(env, topic, nowSec);
      const item = {
        id: nowSec.toString(36) + '-' + Math.random().toString(36).slice(2, 10),
        time: nowSec,
        event: 'message',
        topic: topic,
        message: text
      };
      list.push(item);
      await writeMessages(env, topic, list, nowSec);
      return new Response(JSON.stringify(item), {
        status: 200,
        headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
      });
    }

    if (request.method === 'GET' && (sub === 'json' || !sub)) {
      const sinceSec = parseSinceSec(url.searchParams.get('since'), nowSec);
      const list = (await readMessages(env, topic, nowSec)).filter((m) => m.time >= sinceSec);
      if (sub === 'json') {
        const body = list.map((m) => JSON.stringify(m)).join('\n') + (list.length ? '\n' : '');
        return new Response(body, {
          status: 200,
          headers: corsHeaders({ 'Content-Type': 'application/x-ndjson; charset=utf-8' })
        });
      }
      return new Response(JSON.stringify(list), {
        status: 200,
        headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
      });
    }

    return new Response(JSON.stringify({ error: 'not found' }), {
      status: 404,
      headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' })
    });
  }
};
