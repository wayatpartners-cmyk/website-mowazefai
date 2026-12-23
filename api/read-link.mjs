// Reads the public pages of a client's own website, so their bot can learn from it (dashboard → "درّبه من رابط").
// Signed-in clients only. POST { token, url } → { ok, name, text }. Nothing is stored here.
// Only public http(s) sites: private and internal addresses are refused at connection time, on every redirect too.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

export const maxDuration = 30;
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
const CUR = { JOD: 'دينار', SAR: 'ريال', AED: 'درهم', KWD: 'دينار كويتي', QAR: 'ريال قطري', BHD: 'دينار بحريني', OMR: 'ريال عماني', EGP: 'جنيه', ILS: 'شيكل', USD: 'دولار', EUR: 'يورو' };
const priceText = (p, cur) => { const n = Number(p); return p == null || p === '' || !(n > 0) ? '' : `${Number.isInteger(n) ? n : n.toFixed(2)} ${CUR[cur] || cur || ''}`.trim(); };
const plain = (h, max = 220) => decode(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, max);
const uniq = (l) => [...new Set(l.map((x) => plain(x, 40)).filter(Boolean))].slice(0, 20).join('، ');
const isSize = (n) => /size|مقاس|قياس|حجم/i.test(n), isColor = (n) => /colou?r|لون/i.test(n), isStuff = (n) => /material|fabric|قماش|خامة/i.test(n);
const safe = (u, base) => { const x = u && cleanUrl(String(u), base); return x && x.protocol === 'https:' ? x.href : ''; };
// One product: what a customer asks about. Empty means the site did not say; nothing is guessed.
const item = (o) => ({ name: plain(o.name, 120), price: o.price || '', sizes: o.sizes || '', colors: o.colors || '', material: o.material || '', details: plain(o.details), stock: o.stock !== false, img: o.img || '', link: o.link || '' });

function products(html, base) {
  const out = [];
  const walk = (x, d) => {
    if (!x || typeof x !== 'object' || d > 6 || out.length > 80) return;
    if (Array.isArray(x)) { x.forEach((y) => walk(y, d + 1)); return; }
    if ([].concat(x['@type'] || []).some((t) => t === 'Product' || t === 'ProductGroup' || t === 'MenuItem' || t === 'Service') && x.name) {
      const offers = [].concat(x.offers || []).flatMap((o) => (o && o.offers ? [o, ...[].concat(o.offers)] : [o])).filter(Boolean), o = offers[0] || {};
      const kids = [].concat(x.hasVariant || []), img = [].concat(x.image || [])[0];
      const o2 = o.price == null && o.lowPrice == null && kids[0] ? [].concat(kids[0].offers || [])[0] || {} : o;
      out.push(item({ name: x.name, price: priceText(o2.price ?? o2.lowPrice, o2.priceCurrency), details: x.description, material: plain(x.material, 60),
        sizes: uniq([x.size, ...kids.map((k) => k.size)].filter((v) => typeof v === 'string')), colors: uniq([x.color, ...kids.map((k) => k.color)].filter((v) => typeof v === 'string')),
        stock: !(offers.length && offers.every((y) => /OutOfStock|SoldOut|Discontinued/i.test(String(y.availability || '')))),
        img: safe(typeof img === 'object' && img ? img.url || img.contentUrl : img, base), link: safe(x.url || o.url, base) || (d < 3 ? base.href : '') }));
      return;
    }
    Object.values(x).forEach((y) => walk(y, d + 1));
  };
  for (const m of html.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1]), 0); } catch { /* not valid JSON */ } }
  return out;
}
// Shopify and WooCommerce publish their product list with sizes, colours, photos and stock.
export function fromShopify(list, cur, base) {
  return (list || []).map((p) => {
    const opt = (t) => uniq((p.options || []).filter((o) => t(o.name)).flatMap((o) => o.values || []));
    const v = p.variants || [];
    return item({ name: p.title, price: priceText(v[0]?.price, cur), sizes: opt(isSize), colors: opt(isColor), material: opt(isStuff), details: p.body_html,
      stock: !v.length || v.some((x) => x.available !== false), img: safe(p.images?.[0]?.src, base), link: safe('/products/' + p.handle, base) });
  });
}
export function fromWoo(list, base) {
  return (Array.isArray(list) ? list : []).map((p) => {
    const at = (t) => uniq((p.attributes || []).filter((a) => t(a.name || '')).flatMap((a) => (a.terms || []).map((x) => x.name)));
    const pr = p.prices || {};
    return item({ name: p.name, price: priceText(Number(pr.price) / 10 ** (pr.currency_minor_unit ?? 2), pr.currency_code), sizes: at(isSize), colors: at(isColor), material: at(isStuff),
      details: p.short_description || p.description, stock: p.is_in_stock !== false, img: safe(p.images?.[0]?.src, base), link: safe(p.permalink, base) });
  });
}
const lineOf = (p) => [p.name + (p.price ? ': ' + p.price : ''), p.sizes && 'المقاسات: ' + p.sizes, p.colors && 'الألوان: ' + p.colors, p.material && 'الخامة: ' + p.material, !p.stock && 'خلصت حالياً'].filter(Boolean).join(' | ');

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

const PRODUCT = /\/(products?|p|item|items|shop|منتج|منتجات)\/[^/]+|\/p\d{4,}/i;
const SKIP = /cart|checkout|login|account|wishlist|\.(pdf|jpe?g|png|webp|zip)$/i;
export async function readSite(u, fetchPage = get) {
  const home = await fetchPage(u), host = home.url.hostname.replace(/^www\./, ''), taken = new Set([home.url.origin + home.url.pathname]);
  const linksIn = (page, test, max) => {
    const out = [];
    for (const m of page.body.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
      const l = cleanUrl(decode(m[1]), page.url); if (!l || l.hostname.replace(/^www\./, '') !== host) continue;
      let p = l.pathname; try { p = decodeURIComponent(p); } catch { /* keep as is */ }
      const id = l.origin + l.pathname;
      if (!taken.has(id) && !SKIP.test(p) && test(p)) { taken.add(id); out.push(l); if (out.length >= max) break; }
    }
    return out;
  };
  const load = async (list) => (await Promise.allSettled(list.map((l) => fetchPage(l)))).filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const json = async (path) => { try { return JSON.parse((await fetchPage(new URL(path, home.url))).body); } catch { return null; } };
  const shop = /cdn\.shopify\.com/.test(home.body), woo = /woocommerce/i.test(home.body);
  const [more, list] = await Promise.all([load(linksIn(home, (p) => USEFUL.test(p) && !PRODUCT.test(p), 6)),
    shop ? json('/products.json?limit=80') : woo ? json('/wp-json/wc/store/v1/products?per_page=80') : null]);
  const pages = [home, ...more];
  let goods = shop && list ? fromShopify(list.products, (home.body.match(/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/) || [])[1], home.url) : woo && list ? fromWoo(list, home.url) : [];
  if (!goods.length) {
    // Other stores (Salla, Zid, custom): open the product pages themselves.
    const pp = []; for (const p of pages) pp.push(...linksIn(p, (x) => PRODUCT.test(x), 16 - pp.length));
    goods = [...pages, ...(await load(pp.slice(0, 16)))].flatMap((p) => products(p.body, p.url));
  }
  const byName = new Map(); for (const g of goods) if (g.name && !byName.has(g.name)) byName.set(g.name, g);
  goods = [...byName.values()].slice(0, 80);
  const first = toText(home.body), seen = new Set(), out = [first.title, first.desc].filter(Boolean);
  if (goods.length) out.push('المنتجات والأسعار:', ...goods.map(lineOf));
  for (const p of pages) { const t = toText(p.body); out.push('', '## ' + (t.title || p.url.pathname)); for (const l of t.lines) if (!seen.has(l)) { seen.add(l); out.push(l); } }
  return { name: host, text: out.join('\n').slice(0, MAX_TEXT), chars: [...seen].join('').length + goods.map(lineOf).join('').length, products: goods };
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
    return r.chars < 150 ? reply({ error: 'empty' }, 422) : reply({ ok: true, name: r.name, text: r.text, products: r.products });
  } catch { return reply({ error: 'unreachable' }, 422); }
}
