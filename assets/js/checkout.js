// Checkout inside mowazefai.com: Whop's embedded checkout (cards, Apple Pay, Google Pay).
// The customer is set up by the payment.succeeded webhook (api/whop-webhook.mjs), never by this page.
(function () {
  'use strict';
  var PLANS = {
    launch: { id: 'plan_s2cHMyvekxJPG', name: 'انطلاقة', price: 49, convs: 600, url: 'https://whop.com/aya-academy/mowazef-ai-launch/' },
    core:   { id: 'plan_n9EGAWmiGUgcB', name: 'أساس', price: 99, convs: 1350, url: 'https://whop.com/aya-academy/mowazef-ai-core/' },
    pro:    { id: 'plan_P7RAa5dLb8ZMk', name: 'محترف', price: 199, convs: 2900, url: 'https://whop.com/aya-academy/mowazef-ai-pro/' },
    growth: { id: 'plan_KwZslNPqifKy3', name: 'نمو', price: 349, convs: 5500, url: 'https://whop.com/aya-academy/mowazef-ai-growth/' },
    scale:  { id: 'plan_wcZUqoBmv6XhJ', name: 'مؤسسات', price: 549, convs: 8750, url: 'https://whop.com/aya-academy/mowazef-ai-scale/' }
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

  $('[data-co-title]').textContent = 'اشترك بباقة ' + plan.name;
  $('[data-co-name]').textContent = 'باقة ' + plan.name;
  $('[data-co-price]').textContent = '$' + plan.price;
  $('[data-co-convs]').textContent = plan.convs.toLocaleString('ar-JO') + ' محادثة بالشهر';
  $('[data-co-fallback-link]').href = plan.url;

  var box = $('[data-co-plans]');
  Object.keys(PLANS).forEach(function (k) {
    var a = document.createElement('a');
    a.href = '/checkout?plan=' + k;
    a.textContent = PLANS[k].name + ' · $' + PLANS[k].price;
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
    try { if (window.fbq) window.fbq('track', 'Purchase', { value: plan.price, currency: 'USD' }); } catch (e) {}
  }

  function fallback() {
    $('[data-co-loading]').hidden = true;
    $('[data-co-fallback]').hidden = false;
  }

  var started = false;
  function start() {
    if (started) return;
    if (typeof window.WhopElements !== 'function') return;
    started = true;
    try {
      var checkout = window.WhopElements().checkout.create({
        plan: plan.id,
        metadata: clientKey ? { source: 'mowazefai.com', plan_key: key, client_key: clientKey } : { source: 'mowazefai.com', plan_key: key },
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
