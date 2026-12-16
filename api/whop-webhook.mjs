// Whop → Chatwoot: a paid subscription creates the customer's dashboard account.
//
// Whop webhook (Developer → Webhooks) → https://www.mowazefai.com/api/whop-webhook
// events: payment.succeeded, membership.updated
//
// Vercel env vars:
//   WHOP_WEBHOOK_SECRET       ws_... signing secret from the Whop webhook
//   CHATWOOT_PLATFORM_TOKEN   Super Admin → Platform Apps → access token
//   CHATWOOT_URL              optional, default https://chat.mowazefai.com
//   WHOP_API_KEY              optional: lets a cancellation suspend the account automatically
//   SUPABASE_URL              optional: https://<project>.supabase.co (client dashboard + usage limits)
//   SUPABASE_SERVICE_ROLE_KEY optional: service role key, server side only
//   CHATWOOT_OWNER_USER_ID    optional: Aya's Chatwoot user id, added to every client account (default 1)
//
// No dependencies: Web Crypto + fetch only.

const CW = (process.env.CHATWOOT_URL || 'https://chat.mowazefai.com').replace(/\/$/, '');

export const PLANS = {
  // Same monthly conversation limits as the pricing page.
  launch: { name: 'أساسي',   conversations: 600 },
  core:   { name: 'نمو',     conversations: 1350 },
  pro:    { name: 'احترافي', conversations: 2900 },
  growth: { name: 'أعمال',   conversations: 5500 },
  scale:  { name: 'مؤسسات',  conversations: 8750 },
};

const enc = new TextEncoder();

// Standard Webhooks, Whop flavour: key = UTF-8 bytes of the whole ws_ secret.
export async function verify(secret, id, ts, body, sigHeader, now = Date.now()) {
  if (!secret || !id || !ts || !sigHeader) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${id}.${ts}.${body}`)));
  const expected = btoa(String.fromCharCode(...mac));
  return sigHeader.split(' ').some((s) => {
    const v = s.startsWith('v1,') ? s.slice(3) : '';
    if (v.length !== expected.length) return false;
    let d = 0;
    for (let i = 0; i < v.length; i++) d |= v.charCodeAt(i) ^ expected.charCodeAt(i);
    return d === 0;
  });
}

export function planFrom(data) {
  const titles = [
    ...(data.line_items || []).map((l) => l.product_title || l.label || ''),
    data.product && data.product.title, data.product_title,
  ].filter(Boolean).join(' ');
  const m = titles.match(/\((launch|core|pro|growth|scale)\)/i) || titles.match(/\b(launch|core|growth|scale|pro)\b/i);
  return m ? m[1].toLowerCase() : null;
}

function password() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return 'Mz' + btoa(String.fromCharCode(...b)).replace(/[^A-Za-z0-9]/g, '') + '!7a';
}

async function cw(path, method, body) {
  const r = await fetch(CW + path, {
    method,
    headers: { 'Content-Type': 'application/json', api_access_token: process.env.CHATWOOT_PLATFORM_TOKEN },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Chatwoot ${method} ${path} → ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

// ---- Supabase: one row per paying client (plan, limit, billing period) ----
const SB = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

async function sb(path, method = 'GET', body, prefer) {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} → ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

async function findClient(membershipId, email, clientKey) {
  email = email ? String(email).trim().toLowerCase() : email;
  // The site's checkout sends the dashboard account's client_key, so a payment made with
  // another email still upgrades the account the customer tried the bot on.
  if (clientKey && /^c_[a-z0-9_]{4,40}$/.test(clientKey)) {
    const k = await sb(`clients?select=id,client_key&client_key=eq.${encodeURIComponent(clientKey)}&limit=1`);
    if (k && k[0]) return k[0];
  }
  if (membershipId) {
    const a = await sb(`clients?select=id,client_key&whop_membership_id=eq.${encodeURIComponent(membershipId)}&limit=1`);
    if (a && a[0]) return a[0];
  }
  if (email) {
    const b = await sb(`clients?select=id,client_key&owner_email=eq.${encodeURIComponent(email)}&order=created_at.desc&limit=1`);
    if (b && b[0]) return b[0];
  }
  return null;
}

// A new payment or a renewal starts a fresh 30-day period, so usage resets to 0.
export async function upsertClient({ email, name, plan, membershipId, clientKey }) {
  if (!SB || !SB_KEY) return { skipped: 'supabase not configured' };
  const row = { plan, status: 'active', period_start: new Date().toISOString(), conv_limit: null };
  if (membershipId) row.whop_membership_id = membershipId;
  const found = await findClient(membershipId, email, clientKey);
  if (found) {
    await sb(`clients?id=eq.${found.id}`, 'PATCH', row);
    return { supabase: 'updated', client_key: found.client_key };
  }
  const key = 'c_' + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');
  await sb('clients', 'POST', { ...row, client_key: key, name, owner_email: email ? String(email).trim().toLowerCase() : email }, 'return=minimal');
  return { supabase: 'created', client_key: key };
}

async function setClientStatus(membershipId, status) {
  if (!SB || !SB_KEY || !membershipId) return null;
  await sb(`clients?whop_membership_id=eq.${encodeURIComponent(membershipId)}`, 'PATCH', { status });
  return status;
}

// Team: the client's Chatwoot account is saved on their Supabase row (their WhatsApp conversations and
// staff invites use it), and Aya is added as an administrator so the automations can work in it.
async function linkChatwoot(clientKey, accountId) {
  if (SB && SB_KEY && clientKey) {
    await sb(`clients?client_key=eq.${encodeURIComponent(clientKey)}`, 'PATCH', { chatwoot_account_id: Number(accountId) })
      .catch((e) => console.error('supabase chatwoot id', e.message));
  }
  const owner = process.env.CHATWOOT_OWNER_USER_ID || '1';
  await cw(`/platform/api/v1/accounts/${accountId}/account_users`, 'POST', { user_id: Number(owner), role: 'administrator' })
    .catch((e) => console.warn('chatwoot owner', e.message));
}

async function tagMembership(membershipId, accountId) {
  if (!process.env.WHOP_API_KEY || !membershipId) return;
  const r = await fetch(`https://api.whop.com/api/v1/memberships/${membershipId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.WHOP_API_KEY}` },
    body: JSON.stringify({ metadata: { chatwoot_account_id: String(accountId) } }),
  });
  if (!r.ok) console.warn('whop metadata', r.status, (await r.text()).slice(0, 200));
}

export async function onPayment(d) {
  const email = (d.customer_email || '').trim().toLowerCase();
  if (!email) throw new Error('payment has no customer_email (webhook needs member:email:read)');
  const meta = d.metadata || (d.membership && d.membership.metadata) || {};
  // The product title says the plan, e.g. "(core)"; the checkout page also sends plan_key as a fallback.
  const plan = planFrom(d) || (PLANS[meta.plan_key] ? meta.plan_key : null) || 'launch';
  const name = (d.user && (d.user.name || d.user.username)) || email.split('@')[0];
  // Supabase first: a renewal only needs the new billing period there.
  // A Supabase problem is logged but never blocks opening the customer's account.
  const usage = await upsertClient({ email, name, plan, membershipId: d.membership_id || '', clientKey: String(meta.client_key || '') })
    .catch((e) => { console.error('supabase', e.message); return { supabase_error: e.message.slice(0, 200) }; });
  if (d.billing_reason === 'subscription_cycle') return { renewal: true, plan, ...usage };
  const attrs = {
    plan, plan_name: PLANS[plan].name, conversations_limit: PLANS[plan].conversations,
    whop_membership_id: d.membership_id || '', whop_email: email,
  };

  // Returns the existing user when the email is already registered.
  const user = await cw('/platform/api/v1/users', 'POST', { name, email, password: password() });
  const existing = (user.accounts || [])[0];
  if (existing) {
    await cw(`/platform/api/v1/accounts/${existing.id}`, 'PATCH', { status: 'active', custom_attributes: attrs });
    await tagMembership(d.membership_id, existing.id);
    await linkChatwoot(usage.client_key, existing.id);
    return { reactivated: existing.id, plan, ...usage };
  }

  const account = await cw('/platform/api/v1/accounts', 'POST', {
    name, locale: 'ar', status: 'active', support_email: email, custom_attributes: attrs,
  });
  await cw(`/platform/api/v1/accounts/${account.id}/account_users`, 'POST', { user_id: user.id, role: 'administrator' });

  // "Set your password" email (needs SMTP configured on Chatwoot).
  await fetch(`${CW}/auth/password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, redirect_url: `${CW}/app/login` }),
  });
  await tagMembership(d.membership_id, account.id);
  await linkChatwoot(usage.client_key, account.id);
  return { created: account.id, user: user.id, plan, ...usage };
}

export async function onMembership(d) {
  const off = ['canceled', 'expired', 'completed', 'unresolved'].includes(d.status);
  const on = ['active', 'trialing'].includes(d.status);
  if (!off && !on) return { skipped: d.status };
  // The bot stops replying for a cancelled client (Supabase status), and starts again if they come back.
  const sbStatus = await setClientStatus(d.id, off ? 'cancelled' : 'active')
    .catch((e) => { console.error('supabase', e.message); return 'error'; });
  const id = d.metadata && d.metadata.chatwoot_account_id;
  if (!id) return { skipped: 'no chatwoot_account_id', supabase: sbStatus };
  await cw(`/platform/api/v1/accounts/${id}`, 'PATCH', { status: off ? 'suspended' : 'active' });
  return { account: id, status: off ? 'suspended' : 'active' };
}

export async function POST(request) {
  if (!process.env.WHOP_WEBHOOK_SECRET || !process.env.CHATWOOT_PLATFORM_TOKEN) {
    return Response.json({ error: 'not configured' }, { status: 503 });
  }
  const body = await request.text();
  const h = request.headers;
  const ok = await verify(process.env.WHOP_WEBHOOK_SECRET, h.get('webhook-id'), h.get('webhook-timestamp'), body, h.get('webhook-signature'));
  if (!ok) return Response.json({ error: 'bad signature' }, { status: 401 });

  const evt = JSON.parse(body);
  try {
    let result = { skipped: evt.type };
    if (evt.type === 'payment.succeeded') result = await onPayment(evt.data || {});
    else if (evt.type === 'membership.updated' || evt.type === 'membership.deactivated') result = await onMembership(evt.data || {});
    console.log('whop', evt.type, h.get('webhook-id'), JSON.stringify(result));
    return Response.json({ ok: true, result });
  } catch (e) {
    console.error('whop', evt.type, h.get('webhook-id'), e.message);
    return Response.json({ error: 'failed' }, { status: 500 }); // Whop retries
  }
}

export function GET() {
  return Response.json({ ok: true, endpoint: 'whop-webhook' });
}
