// Reads the public pages of a client's own website, so their bot can learn from it (dashboard → "درّبه من رابط").
// Signed-in clients only. POST { token, url } → { ok, name, text }. Nothing is stored here.
// Only public http(s) sites: private and internal addresses are refused at connection time, on every redirect too.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const MAX_BYTES = 1_500_000, MAX_TEXT = 14_000, TIMEOUT = 5000;
const bad = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) bad.addSubnet(a, p, 'ipv4');
const globalV6 = new net.BlockList(); globalV6.addSubnet('2000::', 3, 'ipv6');
const badV6 = new net.BlockList(); badV6.addSubnet('2001::', 23, 'ipv6'); badV6.addSubnet('2001:db8::', 32, 'ipv6'); badV6.addSubnet('2002::', 16, 'ipv6');
export function isPublic(ip) {
  return net.isIPv4(ip) ? !bad.check(ip, 'ipv4') : net.isIPv6(ip) && globalV6.check(ip, 'ipv6') && !badV6.check(ip, 'ipv6');
}
// The address that is checked is the one connected to, so a changing DNS answer cannot slip through.
function safeLookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some((x) => !isPublic(x.address))) return cb(new Error('private'));
    if (opts && opts.all) cb(null, list); else cb(null, list[0].address, list[0].family);
  });
}
export function cleanUrl(raw, base) {
  let s = String(raw || '').trim();
  if (!base && !/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  let u; try { u = new URL(s, base); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return null;
  const h = u.hostname;
  if (net.isIP(h.replace(/^\[|\]$/g, '')) || !h.includes('.') || /\.(local|internal|localhost|test)$/i.test(h)) return null;
  u.hash = '';
  return u;
}
function get(u, hops = 3) {
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).get(u, { lookup: safeLookup, agent: false, signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'User-Agent': 'MowazefAI-Reader/1.0 (+https://www.mowazefai.com)', Accept: 'text/html,application/json;q=0.9', 'Accept-Language': 'ar,en;q=0.8', 'Accept-Encoding': 'gzip' } }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.destroy(); const n = hops > 0 && cleanUrl(res.headers.location, u);
        return n ? get(n, hops - 1).then(resolve, reject) : reject(new Error('redirect'));
      }
      const type = String(res.headers['content-type'] || '');
      if (code !== 200 || !/text\/html|xhtml|json|text\/plain/.test(type)) { res.destroy(); return reject(new Error('http ' + code)); }
      const src = res.headers['content-encoding'] === 'gzip' ? res.pipe(zlib.createGunzip()) : res;
      const parts = []; let size = 0, done = false;
      const end = () => { if (!done) { done = true; resolve({ url: u, body: Buffer.concat(parts).toString('utf8') }); } };
      src.on('data', (c) => { size += c.length; parts.push(c); if (size > MAX_BYTES) { end(); res.destroy(); } });
      src.on('end', end); src.on('error', (e) => (done ? 0 : reject(e))); res.on('error', (e) => (done ? 0 : reject(e)));
    });
    req.on('error', reject);
  });
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
});
function products(html) {
  const out = [];
  const walk = (x, d) => {
    if (!x || typeof x !== 'object' || d > 6 || out.length > 80) return;
    if (Array.isArray(x)) { x.forEach((y) => walk(y, d + 1)); return; }
    if ([].concat(x['@type'] || []).some((t) => t === 'Product' || t === 'MenuItem' || t === 'Service') && x.name) {
      const o = [].concat(x.offers || [])[0] || {}, p = o.price ?? o.lowPrice;
      out.push(p == null ? String(x.name) : `${x.name}: ${p} ${o.priceCurrency || ''}`.trim());
    }
    Object.values(x).forEach((y) => walk(y, d + 1));
  };
  for (const m of html.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1]), 0); } catch { /* not valid JSON */ } }
  return out;
}
export function toText(html) {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const desc = decode((html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i) || [])[1] || '').trim();
  const body = decode(html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template|head|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(p|div|li|ul|ol|br|h[1-6]|tr|section|article|header|footer|nav|details|summary|button|option)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '));
  const seen = new Set();
  const lines = body.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 1 && !seen.has(l) && seen.add(l));
  return { title, desc, lines };
}
const USEFUL = /(pric|menu|about|contact|faq|ship|deliver|return|polic|service|product|collection|shop|branch|book|اسعار|أسعار|منيو|قائمة|من-نحن|عن-|اتصل|تواصل|توصيل|شحن|استبدال|خدمات|منتجات|فروع)/i;

export async function readSite(u, fetchPage = get) {
  const home = await fetchPage(u), host = home.url.hostname.replace(/^www\./, '');
  const links = new Map();
  for (const m of home.body.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    const l = cleanUrl(decode(m[1]), home.url); if (!l || l.hostname.replace(/^www\./, '') !== host) continue;
    let p = l.pathname; try { p = decodeURIComponent(p); } catch { /* keep as is */ }
    if (l.href !== home.url.href && USEFUL.test(p) && !/\.(pdf|jpe?g|png|webp|zip)$/i.test(p) && !/cart|checkout|login|account/i.test(p)) links.set(l.origin + l.pathname, l);
  }
  const more = await Promise.allSettled([...links.values()].slice(0, 6).map((l) => fetchPage(l)));
  const pages = [home, ...more.filter((r) => r.status === 'fulfilled').map((r) => r.value)];
  const goods = new Set(pages.flatMap((p) => products(p.body)));
  if (/cdn\.shopify\.com/.test(home.body)) {
    try {
      const cur = (home.body.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/) || [])[1] || '';
      for (const p of JSON.parse((await fetchPage(new URL('/products.json?limit=80', home.url))).body).products || []) goods.add(`${p.title}: ${p.variants?.[0]?.price ?? ''} ${cur}`.trim());
    } catch { /* store hides its product list */ }
  }
  const first = toText(home.body), seen = new Set(), out = [first.title, first.desc].filter(Boolean);
  if (goods.size) out.push('المنتجات والأسعار:', ...[...goods].slice(0, 80));
  for (const p of pages) { const t = toText(p.body); out.push('', '## ' + (t.title || p.url.pathname)); for (const l of t.lines) if (!seen.has(l)) { seen.add(l); out.push(l); } }
  return { name: host, text: out.join('\n').slice(0, MAX_TEXT), chars: [...seen].join('').length + [...goods].join('').length };
}

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export async function POST(request) {
  const base = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return reply({ error: 'not configured' }, 503);
  let j; try { j = await request.json(); } catch { return reply({ error: 'bad request' }, 400); }
  const who = await fetch(base + '/auth/v1/user', { headers: { apikey: key, Authorization: 'Bearer ' + String(j?.token || '') } }).catch(() => null);
  if (!who || !who.ok) return reply({ error: 'signin' }, 401);
  const u = cleanUrl(j.url);
  if (!u) return reply({ error: 'bad link' }, 400);
  if (/(^|\.)(instagram|facebook|fb|tiktok|wa|whatsapp|snapchat|linktr)\.(com|me|ee)$/i.test(u.hostname)) return reply({ error: 'social' }, 422);
  try {
    const r = await readSite(u);
    return r.chars < 150 ? reply({ error: 'empty' }, 422) : reply({ ok: true, name: r.name, text: r.text });
  } catch { return reply({ error: 'unreachable' }, 422); }
}
