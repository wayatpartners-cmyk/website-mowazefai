// Public settings for /dashboard. Only the publishable (anon) key is returned:
// it is safe in the browser because Row Level Security limits each client to their own rows.
// Vercel env vars: SUPABASE_URL, SUPABASE_ANON_KEY (Supabase → Settings → API Keys → publishable key).
export function GET() {
  const url = process.env.SUPABASE_URL || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  if (!url || !anonKey) return Response.json({ error: 'not configured' }, { status: 503 });
  return Response.json({ url, anonKey }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
