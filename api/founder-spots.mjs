// كم مقعد ضايل بعرض المؤسسين، مباشرة من Whop (Stock تبع خطة المؤسسين).
// الموقع بيقرأه وبيحدّث العدّاد لحاله، ولما يصير 0 العرض بيختفي.
// إذا Whop ما رد، بيرجع null والموقع بيضل على الرقم المكتوب بـ build.sh.
// Vercel env: WHOP_API_KEY (نفس المفتاح اللي بيستخدمه whop-webhook).
const FOUNDER_PLAN = 'plan_Gt1y8iqilLZHi';
const TOTAL = 10;

export async function GET() {
  let left = null;
  const tried = [];
  try {
    if (process.env.WHOP_API_KEY) {
      for (const path of ['variants', 'plans']) {
        const r = await fetch(`https://api.whop.com/api/v1/${path}/${FOUNDER_PLAN}`, {
          headers: { Authorization: `Bearer ${process.env.WHOP_API_KEY}`, 'Api-Version-Date': '2026-01-01' },
        });
        tried.push(path + ':' + r.status);
        if (!r.ok) continue;
        const j = await r.json();
        const plan = (j && j.data) || j || {};
        if (plan.unlimited_stock === true) { tried.push('unlimited'); break; }
        if (typeof plan.stock === 'number') { left = Math.max(0, Math.min(TOTAL, plan.stock)); break; }
        tried.push(path + ':nostock');
      }
    } else tried.push('nokey');
  } catch (e) {
    tried.push('err');
  }
  return Response.json({ left, total: TOTAL, src: tried.join(',') }, { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' } });
}
