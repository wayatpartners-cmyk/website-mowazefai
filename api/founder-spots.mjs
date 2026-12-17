// كم مقعد ضايل بعرض المؤسسين، مباشرة من Whop (Stock تبع خطة المؤسسين).
// الموقع بيقرأه وبيحدّث العدّاد لحاله، ولما يصير 0 العرض بيختفي.
// إذا Whop ما رد، بيرجع null والموقع بيضل على الرقم المكتوب بـ build.sh.
// Vercel env: WHOP_API_KEY (نفس المفتاح اللي بيستخدمه whop-webhook).
const FOUNDER_PLAN = 'plan_Gt1y8iqilLZHi';
const TOTAL = 10;

export async function GET() {
  let left = null;
  try {
    if (process.env.WHOP_API_KEY) {
      const r = await fetch(`https://api.whop.com/api/v1/plans/${FOUNDER_PLAN}`, {
        headers: { Authorization: `Bearer ${process.env.WHOP_API_KEY}` },
      });
      if (r.ok) {
        const p = await r.json();
        const plan = p && (p.data || p);
        const unlimited = plan && (plan.unlimited_stock === true);
        const stock = plan && (typeof plan.stock === 'number' ? plan.stock : (typeof plan.stock_count === 'number' ? plan.stock_count : null));
        if (!unlimited && typeof stock === 'number') left = Math.max(0, Math.min(TOTAL, stock));
      } else {
        console.warn('founder-spots whop', r.status);
      }
    }
  } catch (e) {
    console.warn('founder-spots', e && e.message);
  }
  return Response.json({ left, total: TOTAL }, { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' } });
}
