// Checkout inside mowazefai.com: Whop's embedded checkout (cards, Apple Pay, Google Pay).
// The customer is set up by the payment.succeeded webhook (api/whop-webhook.mjs), never by this page.
//
// الأسعار بالدينار على الموقع، وWhop بيقبض بالدولار (الدينار مش مدعوم عندهم). usd = المبلغ اللي بيندفع فعلياً.
// لكل باقة منتج على Whop:
//   id  = Plan ID من Whop (plan_...)    url = رابط صفحة المنتج على Whop
// اسم المنتج على Whop لازم يحتوي الكلمة بين قوسين، مثلاً "موظف AI - نمو (core)"، عشان النظام يعرف حدود الباقة.
// إذا id فاضي، الصفحة بتعرض زر "احجز مكانك على واتساب" بدل الدفع.
(function () {
  'use strict';
  var PLANS = {
    launch:  { id: 'plan_s2cHMyvekxJPG', url: 'https://whop.com/aya-academy/mowazef-ai-launch/', key: 'launch', name: 'أساسي',  price: 69,  usd: 97,  per: 'دينار / شهرياً', convs: 600 },
    core:    { id: 'plan_n9EGAWmiGUgcB', url: 'https://whop.com/aya-academy/mowazef-ai-core/',   key: 'core',   name: 'نمو',    price: 119, usd: 168, per: 'دينار / شهرياً', convs: 1350 },
    pro:     { id: 'plan_P7RAa5dLb8ZMk', url: 'https://whop.com/aya-academy/mowazef-ai-pro/',    key: 'pro',    name: 'احترافي', price: 199, usd: 281, per: 'دينار / شهرياً', convs: 2900 },
    // عرض المؤسسين: نمو بـ 99 دينار بالشهر، بعد تجربة 7 أيام ببلاش (التجربة على Whop: بتسجّل البطاقة وما بينسحب إشي بالـ7 أيام). منتج Whop اسمه لازم يحتوي "(core)".
    founder: { id: 'plan_vuj2qfeSjYsfo', url: 'https://whop.com/checkout/plan_vuj2qfeSjYsfo', key: 'core', name: 'نمو · سعر المؤسسين', price: 99, usd: 140, per: 'دينار / شهرياً', convs: 1350 }
  };
  var $ = function (s) { return document.querySelector(s); };
  var q = new URLSearchParams(location.search);
  var key = PLANS[q.get('plan')] ? q.get('plan') : 'core';
  var plan = PLANS[key];
  // Set by the dashboard: ties this payment to the account the customer tried the bot on.
  var clientKey = '';
  try { clientKey = localStorage.getItem('mz_client_key') || ''; } catch (e) {}
  if (!/^c_[a-z0-9_]{4,40}$/.test(clientKey)) clientKey = '';

  // Back from an off-site step (3D Secure, bank page): Whop adds ?status=…
  var status = q.get('status');
  if (status === 'succeeded') { done(); return; }

  $('[data-co-title]').textContent = key === 'founder' ? 'احجز مكانك بسعر المؤسسين' : 'اشترك بباقة ' + plan.name;
  $('[data-co-name]').textContent = 'باقة ' + plan.name;
  $('[data-co-price]').textContent = String(plan.price);
  var per = $('[data-co-per]'); if (per) per.textContent = plan.per;
  $('[data-co-convs]').textContent = plan.convs.toLocaleString('en-US') + ' محادثة بالشهر' + (key === 'founder' ? ' · السعر مثبّت طول ما إنت مشترك' : '');
  var usdNote = document.createElement('p'); usdNote.className = 'co-usd'; usdNote.textContent = key === 'founder'
    ? 'أول 7 أيام ببلاش، وبعدها بيندفع بالدولار: $' + plan.usd + ' (يعادل ' + plan.price + ' دينار) بالشهر. بتلغي قبل ما يخلصوا وما بتدفع إشي.'
    : 'الدفع بيتم بالدولار: $' + plan.usd + ' (يعادل ' + plan.price + ' دينار)' + ' بالشهر' + '.'; usdNote.style.cssText = 'font-size:.85rem;color:rgba(0,0,0,.6);margin:6px 0 0'; $('[data-co-convs]').after(usdNote);
  if (plan.url) $('[data-co-fallback-link]').href = plan.url; else { $('[data-co-fallback-link]').remove(); var w0 = $('[data-co-wa]'); if (w0) { w0.className = 'btn btn-primary btn-block'; w0.style.marginTop = '0'; } }
  var wa = $('[data-co-wa]');
  if (wa) wa.href = wa.href.replace(/text=[^&]*/, 'text=' + encodeURIComponent('مرحبا، بدي أشترك بباقة ' + plan.name + ' (' + plan.price + ' ' + plan.per + ')'));

  // The founder checkout already includes the 7-day trial (card taken by Whop), so the extra trial box is hidden there.
  if (key === 'founder') {
    var tryBox = $('[data-co-try]'); if (tryBox) tryBox.remove();
    // The Arabic text must say the first 7 days are free (Whop's form says it only in English).
    var lead = document.querySelector('.page-hero .lead');
    if (lead) lead.textContent = 'أول 7 أيام ببلاش على رقمك. بتسجّل ببطاقتك وما بينسحب منها إشي فيهم، وبعدها 99 دينار بالشهر. العرض لحد راس السنة.';
    var first = document.querySelector('.co-list li');
    if (first) first.textContent = 'بعد التسجيل بتفتح لوحتك وبتمسح رمز QR، والبوت بيرتبط برقم الواتساب تبعك خلال دقايق.';
  }

  var box = $('[data-co-plans]');
  ['launch', 'core', 'pro'].forEach(function (k) {
    var a = document.createElement('a');
    a.href = '/checkout?plan=' + k;
    a.textContent = PLANS[k].name + ' · ' + PLANS[k].price + ' دينار';
    if (k === key) a.setAttribute('aria-current', 'true');
    box.appendChild(a);
  });

  if (status === 'failed' || status === 'canceled') {
    $('[data-co-loading]').textContent = 'ما تمّت الدفعة. جرّب مرة ثانية أو استخدم بطاقة ثانية.';
  }

  function done() {
    document.querySelector('.co-grid').hidden = true;
    $('[data-co-done]').hidden = false;
    $('[data-co-title]').textContent = 'تم الاشتراك';
    try { if (window.fbq) window.fbq('track', 'Purchase', { value: plan.price, currency: 'JOD' }); } catch (e) {}
    try { if (typeof window.gtag === 'function') window.gtag('event', 'purchase', { value: plan.price, currency: 'JOD', transaction_id: 'co_' + Date.now(), items: [{ item_id: key, item_name: plan.name, price: plan.price }] }); } catch (e) {}
  }

  function fallback() {
    $('[data-co-loading]').hidden = true;
    $('[data-co-fallback]').hidden = false;
    if (!plan.id) { var t = $('[data-co-fallback-txt]'); if (t) t.textContent = 'احجز مكانك واحنا بنبعتلك رابط الدفع على واتساب خلال دقايق.'; }
  }

  if (!plan.id) return fallback();

  var started = false;
  function start() {
    if (started) return;
    if (typeof window.WhopElements !== 'function') return;
    started = true;
    try {
      var checkout = window.WhopElements().checkout.create({
        plan: plan.id,
        metadata: clientKey ? { source: 'mowazefai.com', plan_key: plan.key, offer: key, client_key: clientKey } : { source: 'mowazefai.com', plan_key: plan.key, offer: key },
        returnUrl: location.origin + '/checkout?plan=' + key,
        onComplete: function (c) { if (c && c.result === 'payment') done(); }
      });
      checkout.create('checkout').mount('#checkout');
      setTimeout(function () {
        var m = $('[data-co-mount]');
        if (m && m.children.length) $('[data-co-loading]').hidden = true; else fallback();
      }, 6000);
    } catch (e) {
      console.error('whop checkout', e);
      fallback();
    }
  }

  var tries = 0;
  (function wait() {
    if (typeof window.WhopElements === 'function') return start();
    if (++tries > 40) return fallback();
    setTimeout(wait, 150);
  })();
})();
