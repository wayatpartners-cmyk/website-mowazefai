// A client's leads or appointments as CSV, behind their private token (from the dashboard).
// Google Sheets: =IMPORTDATA("https://www.mowazefai.com/api/leads-csv?k=TOKEN") keeps a live copy.
// ?type=appointments for bookings, ?download=1 for a file that opens in Excel.
// Vercel env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
const SB = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

async function sb(path) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  return r.json();
}
const amman = (d) => (d ? new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Amman' }).slice(0, 16) : '');
const cell = (v) => {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;          // never let a value run as a spreadsheet formula
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export async function GET(request) {
  if (!SB || !KEY) return new Response('not configured', { status: 503 });
  const u = new URL(request.url);
  const k = u.searchParams.get('k') || '';
  if (!/^[a-f0-9]{64}$/.test(k)) return new Response('not found', { status: 404 });
  const appts = u.searchParams.get('type') === 'appointments';
  let rows;
  try {
    const c = await sb(`clients?select=id&export_token=eq.${k}&limit=1`);
    if (!c[0]) return new Response('not found', { status: 404 });
    rows = appts
      ? (await sb(`appointments?select=starts_at,name,phone,service,channel,status&client_id=eq.${c[0].id}&order=starts_at.desc&limit=5000`))
        .map((a) => [amman(a.starts_at), a.name, a.phone, a.service, a.channel, a.status === 'cancelled' ? 'ملغي' : 'محجوز'])
      : (await sb(`bot_leads?select=created_at,name,phone,request,channel&client_id=eq.${c[0].id}&order=created_at.desc&limit=5000`))
        .map((l) => [amman(l.created_at), l.name, l.phone, l.request, l.channel]);
  } catch (e) {
    return new Response('error', { status: 502 });
  }
  const head = appts ? ['الموعد', 'الاسم', 'الرقم', 'الخدمة', 'القناة', 'الحالة'] : ['التاريخ', 'الاسم', 'الرقم', 'الطلب', 'القناة'];
  const download = u.searchParams.get('download') === '1';
  const csv = (download ? '﻿' : '') + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      ...(download ? { 'Content-Disposition': `attachment; filename="${appts ? 'appointments' : 'leads'}.csv"` } : {}),
    },
  });
}
