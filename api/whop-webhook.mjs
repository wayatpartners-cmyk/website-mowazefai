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
//
// No dependencies: Web Crypto + fetch only.

const CW = (process.env.CHATWOOT_URL || 'https://chat.mowazefai.com').replace(/\/$/, '');

export const PLANS = {
  launch: { name: 'انطلاقة', conversations: 1000 },
  core:   { name: 'أساس',    conversations: 2500 },
  pro:    { name: 'محترف',   conversations: 5000 },
  growth: { name: 'نمو',     conversations: 10000 },
  scale:  { name: 'مؤسسات',  conversations: 20000 },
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
  if (d.billing_reason === 'subscription_cycle') return { skipped: 'renewal' };
  const email = (d.customer_email || '').trim().toLowerCase();
  if (!email) throw new Error('payment has no customer_email (webhook needs member:email:read)');
  const plan = planFrom(d) || 'launch';
  const name = (d.user && (d.user.name || d.user.username)) || email.split('@')[0];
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
    return { reactivated: existing.id, plan };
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
  return { created: account.id, user: user.id, plan };
}

export async function onMembership(d) {
  const id = d.metadata && d.metadata.chatwoot_account_id;
  if (!id) return { skipped: 'no chatwoot_account_id' };
  const off = ['canceled', 'expired', 'completed', 'unresolved'].includes(d.status);
  const on = ['active', 'trialing'].includes(d.status);
  if (!off && !on) return { skipped: d.status };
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
