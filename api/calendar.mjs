// A client's bookings as a calendar feed (ICS), behind a private token from the dashboard.
// Google Calendar and iPhone subscribe to it and refresh by themselves. One way: bookings go out, nothing comes in.
// Vercel env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
const SB = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

async function sb(path) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  return r.json();
}
const utc = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const esc = (v) => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
// Lines are at most 75 bytes; a longer one continues on the next line after a space.
export function fold(line) {
  const out = []; let cur = '', n = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (n + b > 73) { out.push(cur); cur = ''; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function toIcs(name, rows) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mowazef AI//Bookings//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc('مواعيد ' + name)}`, 'X-WR-TIMEZONE:Asia/Amman', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const a of rows) {
    const end = new Date(new Date(a.starts_at).getTime() + (a.minutes || 30) * 60000);
    lines.push('BEGIN:VEVENT', `UID:${a.id}@mowazefai.com`, `DTSTAMP:${utc(a.created_at || a.starts_at)}`, `DTSTART:${utc(a.starts_at)}`, `DTEND:${utc(end)}`,
      `SUMMARY:${esc([a.name || 'موعد', a.service].filter(Boolean).join(' · '))}`,
      `DESCRIPTION:${esc([a.phone && 'الرقم: ' + a.phone, a.channel && 'من: ' + a.channel, 'حجزه موظف AI'].filter(Boolean).join('\n'))}`,
      'STATUS:CONFIRMED', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export async function GET(request) {
  if (!SB || !KEY) return new Response('not configured', { status: 503 });
  const k = (new URL(request.url).searchParams.get('k') || '').replace(/\.ics$/, '');
  if (!/^[a-f0-9]{64}$/.test(k)) return new Response('not found', { status: 404 });
  try {
    const c = await sb(`clients?select=id,name,bot_configs(business_name)&calendar_token=eq.${k}&limit=1`);
    if (!c[0]) return new Response('not found', { status: 404 });
    const from = new Date(Date.now() - 30 * 864e5).toISOString();
    const rows = await sb(`appointments?select=id,starts_at,minutes,name,phone,service,channel,created_at&client_id=eq.${c[0].id}&status=eq.booked&starts_at=gte.${from}&order=starts_at.asc&limit=1000`);
    const b = Array.isArray(c[0].bot_configs) ? c[0].bot_configs[0] : c[0].bot_configs;
    return new Response(toIcs((b && b.business_name) || c[0].name || '', rows), {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    });
  } catch (e) {
    return new Response('error', { status: 502 });
  }
}
