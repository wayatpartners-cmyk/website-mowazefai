// Homepage demo: a visitor types to the real bot without signing up.
//
// The bot answers for one of the example businesses of the recorded demo (assets/js/demo-player.js). Each example is
// a hidden client row, made here the first time it is needed, so a question goes through the same n8n workflow as a
// client's website chat (mowazef-web). Their owner is an admin email: those rows stay out of the /admin numbers and
// never send a sign-up alert (see admin_overview and mz_clients_events in supabase/).
//
// Every reply costs tokens, so questions are counted per visitor, per network and for the whole site, over 24 hours.
//
//   GET  /api/demo-chat                      → { ok, limit }          is the demo bot ready?
//   GET  /api/demo-chat?check=1              → one real question and its reply, to check the whole way after a change
//   POST /api/demo-chat { type, vid, text }  → { ok, reply, images, left } or { ok: false, reason }
//
// Vercel env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (server side only).
import crypto from 'node:crypto';

export const maxDuration = 45;

const SB = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const BOT_URL = process.env.DEMO_BOT_URL || 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-web';
const ADMIN_EMAIL = 'wayat.partners@gmail.com';   // in public.admins (supabase/011_admin_dashboard.sql)
export const LIMITS = { visitor: 3, network: 40, site: 300 };
const MAX_TEXT = 300;

// Same businesses and prices as EXAMPLES in assets/js/dashboard.js; keep both in step when editing.
export const BUSINESSES = {
  store: { business_name: 'متجر لمسة', business_type: 'متجر ملابس نسائية أونلاين', city: 'عمّان',
    about: 'متجر أونلاين لملابس نسائية محتشمة وعصرية، بنوصّل لكل الأردن.',
    services: 'فساتين سهرة\nعبايات يومية\nبلايز وتنانير\nإكسسوارات وشنط',
    prices: 'الفساتين من 25 لـ 60 دينار\nالعبايات من 20 لـ 45 دينار\nالبلايز من 9 لـ 18 دينار\nالتوصيل: عمّان 2 دينار، باقي المحافظات 3 دنانير',
    hours: 'الطلبات 24 ساعة. خدمة العملاء من 10 الصبح لـ 10 المسا كل يوم.',
    location: 'أونلاين. في استلام من خلدا بموعد مسبق.',
    booking: 'الزبونة بتبعت اسم القطعة والمقاس واللون والعنوان. الدفع كاش عند الاستلام أو CliQ. التوصيل خلال يوم أو يومين.',
    faq: 'س: المقاسات؟ ج: من S لـ XXL.\nس: في استبدال؟ ج: آه خلال 3 أيام إذا القطعة بحالتها.\nس: في خصم على أكثر من قطعة؟ ج: قطعتين وأكثر التوصيل مجاني.',
    rules: 'لا تعطي خصومات غير المكتوبة. إذا سألت عن قطعة مش موجودة، اقترح أقرب إشي إلها.', handoff_contact: 'خدمة العملاء' },
  clinic: { business_name: 'عيادة الابتسامة لطب الأسنان', business_type: 'عيادة أسنان', city: 'عمّان',
    about: 'عيادة أسنان بخلدا فيها طبيبين وأجهزة حديثة، ومتخصصين بتجميل الأسنان.',
    services: 'تنظيف وتلميع\nحشوات تجميلية\nعلاج عصب\nتبييض\nتقويم شفاف\nزراعة',
    prices: 'كشفية 10 دنانير\nتنظيف 25 دينار\nحشوة تجميلية من 30 دينار\nتبييض 120 دينار\nالتقويم والزراعة بعد الكشف',
    hours: 'السبت للخميس من 10 الصبح لـ 8 المسا. الجمعة مسكّر.',
    location: 'خلدا، شارع وصفي التل، مجمع النخيل، الطابق الثاني. في مواقف.',
    booking: 'الحجز بإرسال الاسم والوقت المناسب، والعيادة بتأكد الموعد.',
    faq: 'س: بتقبلوا تأمين؟ ج: آه، نات هيلث وميدنت.\nس: التبييض بيوجع؟ ج: لا، ممكن حساسية خفيفة يوم أو يومين.',
    rules: 'لا تعطي تشخيص طبي. أي ألم شديد أو ورم: انصح بالحضور فوراً وحوّل للعيادة.', handoff_contact: 'سكرتيرة العيادة' },
  restaurant: { business_name: 'بيت الزعتر', business_type: 'مطعم فطور ومناقيش', city: 'إربد',
    about: 'مطعم فطور أردني ومناقيش على الصاج، وعنا قعدة عائلية.',
    services: 'مناقيش زعتر وجبنة ولحمة\nفطور عائلي\nفول وحمص وفلافل\nعصائر طبيعية\nتوصيل وطلبات خارجية',
    prices: 'منقوشة زعتر 0.75\nمنقوشة جبنة 1.25\nفطور عائلي (4 أشخاص) 12 دينار\nصحن حمص 1.5\nالتوصيل داخل إربد 1 دينار',
    hours: 'كل يوم من 7 الصبح لـ 3 العصر.',
    location: 'إربد، شارع الجامعة، جنب دوار القبة.',
    booking: 'الطلب بإرسال الأصناف والعنوان. حجز طاولة للعائلات قبلها بيوم.',
    faq: 'س: في خيارات نباتية؟ ج: آه، كل المناقيش والفول والحمص.\nس: بتعملوا طلبات للمناسبات؟ ج: آه، قبلها بيومين.',
    rules: '', handoff_contact: 'مدير المطعم' },
  salon: { business_name: 'صالون لمسة جمال', business_type: 'صالون تجميل نسائي', city: 'عمّان',
    about: 'صالون نسائي بعبدون، متخصص بالشعر والمكياج والأظافر.',
    services: 'قص وصبغة\nبروتين وكيراتين\nمكياج سهرة وعرايس\nأظافر وجل\nتنظيف بشرة',
    prices: 'قص وسشوار 15 دينار\nصبغة من 35 دينار\nبروتين من 60 دينار\nمكياج سهرة 40 دينار\nأظافر جل 18 دينار',
    hours: 'من السبت للخميس، 10 الصبح لـ 9 المسا.',
    location: 'عبدون، شارع القاهرة، بناية 12.',
    booking: 'الحجز بموعد: الاسم والخدمة والوقت. بنأكد الموعد على واتساب.',
    faq: 'س: في عروض عرايس؟ ج: آه، باكج كامل بنحكي عنه بالتفصيل.\nس: بتستخدموا منتجات خالية من الفورمالين؟ ج: آه.',
    rules: '', handoff_contact: 'إدارة الصالون' },
  realestate: { business_name: 'دار للعقارات', business_type: 'مكتب عقاري', city: 'عمّان',
    about: 'مكتب عقاري ببيع وإيجار شقق وأراضي بغرب عمّان.',
    services: 'شقق للبيع\nشقق للإيجار\nأراضي سكنية\nتقييم عقار',
    prices: 'شقق للبيع من 65 ألف دينار\nإيجارات من 300 دينار بالشهر\nعمولة المكتب 2% بيع و50% من شهر إيجار',
    hours: 'السبت للخميس، 9 الصبح لـ 6 المسا.',
    location: 'الصويفية، شارع باريس.',
    booking: 'الزبون بيحكي المنطقة والميزانية وعدد الغرف، وبنرتب زيارة للعقار.',
    faq: 'س: في تمويل؟ ج: بنساعد بالتواصل مع البنوك.\nس: الشقق مفروشة؟ ج: في مفروش وفاضي.',
    rules: 'لا تأكد توفر عقار معيّن، قول إنه الموظف رح يتأكد ويرجعله.', handoff_contact: 'المستشار العقاري' },
  travel: { business_name: 'رحلات الأفق', business_type: 'مكتب سياحة وسفر', city: 'عمّان',
    about: 'مكتب سياحة بينظّم رحلات داخلية وخارجية وعمرة.',
    services: 'رحلات العقبة والبتراء ووادي رم\nرحلات تركيا وجورجيا\nعمرة\nحجوزات فنادق وطيران',
    prices: 'العقبة 3 ليالي من 140 دينار للشخص\nالبتراء ووادي رم يومين 95 دينار\nتركيا 6 ليالي من 520 دينار\nعمرة من 450 دينار',
    hours: 'كل يوم من 10 الصبح لـ 8 المسا.',
    location: 'عمّان، الشميساني، شارع عبدالحميد شومان.',
    booking: 'الحجز بعربون 30% وباقي المبلغ قبل الرحلة بأسبوع. الدفع CliQ أو بالمكتب.',
    faq: 'س: الأسعار شاملة؟ ج: شاملة الإقامة والمواصلات والفطور.\nس: في خصم للأطفال؟ ج: تحت 6 سنين 50%.',
    rules: '', handoff_contact: 'موظف الحجوزات' },
  training: { business_name: 'أكاديمية المهارات', business_type: 'مركز تدريب ودورات', city: 'الزرقاء',
    about: 'مركز دورات باللغات والبرمجة والتصميم، حضوري وأونلاين.',
    services: 'إنجليزي محادثة\nبرمجة للمبتدئين\nتصميم جرافيك\nتسويق رقمي\nدورات للأطفال',
    prices: 'إنجليزي شهر 45 دينار\nبرمجة 8 أسابيع 120 دينار\nتصميم 6 أسابيع 90 دينار\nدورات الأطفال 35 دينار بالشهر',
    hours: 'الأحد للخميس، 3 العصر لـ 9 المسا. السبت دورات أطفال الصبح.',
    location: 'الزرقاء الجديدة، شارع 36.',
    booking: 'التسجيل بالاسم والدورة، وبيوصله موعد أول محاضرة.',
    faq: 'س: في شهادة؟ ج: آه شهادة معتمدة من المركز.\nس: بقدر أدفع على دفعات؟ ج: آه للدورات فوق 100 دينار.',
    rules: '', handoff_contact: 'إدارة المركز' },
};
// Added to every example: short replies, honest about being an example, and no real phone numbers.
const DEMO_RULES = [
  'طول الرد: قصير ومباشر، سطر أو سطرين.',
  'هاد محل مثال على موقع موظف AI، واللي بيحكي معك صاحب شغل بيجرّب البوت كأنه زبون.',
  'إذا سأل مين إنت، أو عن البوت نفسه، أو عن موظف AI أو أسعاره: احكيله إنك بوت من موظف AI شغّال على معلومات محل مثال، وإنه بيقدر يجرّبك على أسعاره هو من الزر اللي تحت المحادثة.',
  'إذا بده يطلب أو يحجز: خد الاسم والمدينة بس، ولا تطلب رقم تلفون ولا عنوان مفصّل.',
].join('\n');

const json = (body, status = 200, cache = 'no-store') => Response.json(body, { status, headers: { 'Cache-Control': cache } });
const hash = (s, n) => crypto.createHash('sha256').update(s + '|' + KEY).digest('hex').slice(0, n);

async function sb(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    method,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`supabase ${method} ${path.split('?')[0]} ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}
const rows = async (path, opts) => (await sb(path, opts)).json();
async function count(filter) {
  const r = await sb(`bot_messages?select=id&role=eq.customer&${filter}&limit=1`, { prefer: 'count=exact' });
  return Number((r.headers.get('content-range') || '').split('/')[1]) || 0;
}

const clientKey = (type) => 'c_sitedemo_' + type;
const ready = new Map();   // type → { id, key }, kept while this instance is warm

// The hidden client of one example business, with its bot approved and its info in step with this file.
async function demoClient(type) {
  if (ready.has(type)) return ready.get(type);
  const find = () => rows(`clients?select=id,widget_key,period_start&client_key=eq.${clientKey(type)}&limit=1`).then((l) => l[0]);
  let c = await find();
  const now = new Date();
  if (!c) {
    const row = {
      client_key: clientKey(type), name: 'ديمو الموقع: ' + BUSINESSES[type].business_name, owner_email: ADMIN_EMAIL,
      plan: 'launch', status: 'active', conv_limit: 1500, period_start: now.toISOString(),
      widget_key: 'w_' + hash('widget ' + type, 24), created_at: '2026-11-01T00:00:00Z',
    };
    try { c = (await rows('clients', { method: 'POST', body: row, prefer: 'return=representation' }))[0]; }
    catch (e) { c = await find(); if (!c) throw e; }   // two first visitors at once
  } else if (now - new Date(c.period_start || 0) > 30 * 864e5) {
    await sb(`clients?id=eq.${c.id}`, { method: 'PATCH', body: { period_start: now.toISOString() }, prefer: 'return=minimal' });
  }
  const info = { ...BUSINESSES[type], rules: [BUSINESSES[type].rules, DEMO_RULES].filter(Boolean).join('\n') };
  await sb('bot_configs?on_conflict=client_id', {
    method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: { client_id: c.id, ...info, tone: 'أردنية ودودة', booking_enabled: false, status: 'approved', approved_at: now.toISOString(), notified_at: now.toISOString() },
  });
  const out = { id: c.id, key: c.widget_key };
  ready.set(type, out);
  return out;
}

function sameSite(request) {
  const o = request.headers.get('origin');
  if (!o) return true;
  try { return /(^|\.)mowazefai\.com$|^website-mowazefai[a-z0-9-]*\.vercel\.app$|^localhost$/.test(new URL(o).hostname); } catch { return false; }
}

// Ready means the whole way works: the example is in the database, n8n answers, and it sees that bot as live.
// Asking for the widget's settings costs no tokens.
export async function GET(request) {
  if (!SB || !KEY) return json({ ok: false, reason: 'off' }, 503);
  if (new URL(request.url).searchParams.get('check') === '1') return answer(request, { type: 'store', vid: 'selfcheck0000', text: 'قديش فستان السهرة؟ وبتوصلوا لإربد؟' });
  try {
    const c = await demoClient('store');
    const r = await fetch(BOT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ key: c.key, vid: 'readycheck', action: 'config' }), signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.live !== true) throw new Error('bot not live ' + r.status);
    return json({ ok: true, limit: LIMITS.visitor }, 200, 'public, s-maxage=600, stale-while-revalidate=3600');
  } catch (e) {
    console.error('demo-chat', e.message);
    ready.delete('store');
    return json({ ok: false, reason: 'off' }, 503);
  }
}

export async function POST(request) {
  if (!SB || !KEY) return json({ ok: false, reason: 'off' }, 503);
  if (!sameSite(request)) return json({ ok: false, reason: 'origin' }, 403);
  let b;
  try { b = JSON.parse((await request.text()).slice(0, 4000)) || {}; } catch { return json({ ok: false, reason: 'bad' }, 400); }
  const type = Object.hasOwn(BUSINESSES, b.type) ? b.type : 'store';
  const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  const vid = String(b.vid || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
  if (!text || vid.length < 8) return json({ ok: false, reason: 'bad' }, 400);
  return answer(request, { type, vid, text });
}

// One question, inside the daily limits.
async function answer(request, { type, vid, text }) {
  const ip = String(request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const net = 'n' + hash('ip ' + ip, 10), visitor = `${net}x${vid}`;   // the address itself is never stored

  try {
    const client = await demoClient(type);
    const since = 'created_at=gte.' + new Date(Date.now() - 864e5).toISOString();
    const demos = await rows('clients?select=id&client_key=like.c_sitedemo_*');
    const [mine, network, site] = await Promise.all([
      count(`${since}&customer_id=like.*${visitor}*`),
      count(`${since}&customer_id=like.*${net}x*`),
      count(`${since}&client_id=in.(${demos.map((d) => d.id).join(',')})`),
    ]);
    if (mine >= LIMITS.visitor) return json({ ok: false, reason: 'limit', left: 0 }, 429);
    if (network >= LIMITS.network || site >= LIMITS.site) return json({ ok: false, reason: 'busy' }, 429);

    const r = await fetch(BOT_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ key: client.key, vid: visitor, action: 'message', text }),
      signal: AbortSignal.timeout(35000),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) return json({ ok: false, reason: 'busy' }, 429);
    if (!r.ok || !String(j.reply || '').trim()) throw new Error('bot ' + r.status);
    const images = (Array.isArray(j.images) ? j.images : []).filter((x) => x && /^https:\/\//.test(String(x.url || ''))).slice(0, 3)
      .map((x) => ({ url: String(x.url), caption: String(x.caption || '').slice(0, 200) }));
    return json({ ok: true, reply: String(j.reply).slice(0, 2000), images, left: Math.max(0, LIMITS.visitor - mine - 1) });
  } catch (e) {
    console.error('demo-chat', e.message);
    ready.delete(type);
    return json({ ok: false, reason: 'error' }, 502);
  }
}
