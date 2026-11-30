/* Mowazef AI — site behaviour. No dependencies. */
(function () {
  'use strict';

  // GA4 Measurement ID. Leave as-is until you have one.
  var gaMeta = document.querySelector('meta[name="ga-id"]');
  var GA_ID = gaMeta ? gaMeta.content : ''; // set GA_ID in build.sh
  var PROD_HOST = /(^|\.)mowazefai\.com$/;

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  // ---- Mobile menu ----------------------------------------------------
  var menuBtn = $('[data-menu-toggle]'), menu = $('#mobile-menu');
  function setMenu(open) {
    document.body.classList.toggle('menu-open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (menuBtn && menu) {
    menuBtn.addEventListener('click', function () { setMenu(!document.body.classList.contains('menu-open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
    window.addEventListener('resize', function () { if (window.innerWidth >= 1024) setMenu(false); });
  }

  // ---- Header: blur after scroll, hide on scroll down -----------------
  var header = $('.site-header'), lastY = 0;
  function onScroll() {
    var y = window.scrollY;
    if (header) {
      header.classList.toggle('is-scrolled', y > 8);
      header.classList.toggle('is-hidden', y > 480 && y > lastY && !document.body.classList.contains('menu-open'));
    }
    lastY = y;
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---- Reveal on scroll -----------------------------------------------
  var revealSel = '.section-head, .svc, .step, .plan, .why-item, .feature, .use, .int-cat, .crm-card, .seo-list li, .faq details, .related a, .cta-band, .founder';
  setTimeout(function () { var it = document.querySelector('.intro'); if (it) it.remove(); root.classList.remove('intro-on'); }, root.classList.contains('intro-on') ? 2700 : 0);
  var els = $$(revealSel).filter(function (el) { return !el.closest('.hero'); });
  els.forEach(function (el) {
    el.setAttribute('data-reveal', '');
    var sibs = Array.prototype.filter.call(el.parentNode.children, function (c) { return c.className === el.className; });
    var i = sibs.indexOf(el);
    if (i > 0) el.style.setProperty('--d', Math.min(i, 6) * 0.08 + 's');
  });
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    els.forEach(function (el) { io.observe(el); });
  } else {
    els.forEach(function (el) { el.classList.add('is-in'); });
  }

  // ---- Count-up numbers -------------------------------------------------
  $$('[data-count]').forEach(function (el) {
    var end = parseFloat(el.getAttribute('data-count')), suffix = el.getAttribute('data-suffix') || '';
    if (reduce || !('IntersectionObserver' in window)) return;
    var cio = new IntersectionObserver(function (en) {
      if (!en[0].isIntersecting) return;
      cio.disconnect();
      var t0 = performance.now(), dur = 1400;
      (function tick(t) {
        var p = Math.min(1, Math.max(0, (t - t0) / dur)), e = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(end * e) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      })(t0);
    });
    cio.observe(el);
  });

  // ---- Hero browser: gentle tilt toward the pointer ---------------------
  if (finePointer && !reduce) {
    $$('[data-tilt]').forEach(function (box) {
      var b = $('.browser', box);
      if (!b) return;
      box.addEventListener('pointermove', function (e) {
        var r = box.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        b.style.setProperty('--ry', (x * 6).toFixed(2) + 'deg');
        b.style.setProperty('--rx', (-y * 5).toFixed(2) + 'deg');
      });
      box.addEventListener('pointerleave', function () { b.style.setProperty('--ry', '0deg'); b.style.setProperty('--rx', '0deg'); });
    });
  }

  // ---- FAQ: smooth open/close -------------------------------------------
  if (!reduce && Element.prototype.animate) {
    $$('.faq details').forEach(function (d) {
      var s = $('summary', d), a = $('.answer', d);
      if (!s || !a) return;
      s.addEventListener('click', function (e) {
        e.preventDefault();
        var ease = 'cubic-bezier(.16,1,.3,1)';
        if (d.open) {
          var anim = a.animate([{ height: a.offsetHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 320, easing: ease });
          anim.onfinish = function () { d.open = false; };
        } else {
          d.open = true;
          a.animate([{ height: '0px', opacity: 0 }, { height: a.offsetHeight + 'px', opacity: 1 }], { duration: 460, easing: ease });
        }
      });
    });
  }

  // ---- Try-it demo: scripted chat per business type ---------------------
  (function () {
    var dataEl = $('#demo-data'), body = $('[data-demo-body]'), chips = $('[data-demo-chips]'), typesBox = $('[data-demo-types]');
    if (!dataEl || !body || !chips || !typesBox) return;
    var data;
    try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }
    var nameEl = $('[data-demo-name]'), busy = false, run = 0;

    function add(cls, text) {
      var d = document.createElement('div');
      d.className = 'dmsg ' + cls;
      d.textContent = text;
      body.appendChild(d);
      body.scrollTop = body.scrollHeight;
      return d;
    }
    function select(i) {
      var t = data.types[i];
      run++; busy = false;
      $$('.demo-type', typesBox).forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      if (nameEl) nameEl.textContent = t.name;
      body.innerHTML = '';
      add('dmsg-bot', t.hello);
      chips.innerHTML = '';
      t.qa.forEach(function (qa) {
        var c = document.createElement('button');
        c.type = 'button'; c.className = 'demo-chip'; c.textContent = qa.q;
        c.addEventListener('click', function () { ask(qa, c); });
        chips.appendChild(c);
      });
    }
    function ask(qa, chip) {
      if (busy) return;
      busy = true; chip.disabled = true;
      var mine = run;
      add('dmsg-you', qa.q);
      var typing = document.createElement('div');
      typing.className = 'dmsg-typing'; typing.innerHTML = '<i></i><i></i><i></i>';
      body.appendChild(typing); body.scrollTop = body.scrollHeight;
      setTimeout(function () {
        if (mine !== run) return;            // user switched business type meanwhile
        typing.remove();
        add('dmsg-bot', qa.a);
        if (qa.log) add('dmsg-log', '✓ ' + qa.log);
        busy = false;
        track('demo_question', { business: $('.demo-type[aria-selected="true"]', typesBox).textContent });
      }, reduce ? 200 : 1100);
    }
    data.types.forEach(function (t, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'demo-type'; b.setAttribute('role', 'tab'); b.textContent = t.label;
      b.addEventListener('click', function () { select(i); });
      typesBox.appendChild(b);
    });
    select(0);
    // Play the first question once on first view, so the box never looks empty.
    if ('IntersectionObserver' in window) {
      var dio = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        dio.disconnect();
        setTimeout(function () {
          var first = $('.demo-chip', chips);
          if (first && !first.disabled && body.querySelectorAll('.dmsg').length === 1) first.click();
        }, 700);
      }, { threshold: 0.5 });
      dio.observe(body);
    }
  })();

  // ---- Footer year ----------------------------------------------------
  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  // ---- Analytics ------------------------------------------------------
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;
  // Custom event to GA4 (when configured) and Vercel Analytics.
  function track(name, data) {
    gtag('event', name, data || {});
    if (window.va) window.va('event', { name: name, data: data || {} });
  }

  var isProd = PROD_HOST.test(location.hostname);
  var gaReady = /^G-[A-Z0-9]{6,}$/.test(GA_ID);
  var gaLoaded = false;
  function loadScript(src) {
    var s = document.createElement('script');
    s.src = src; s.async = true; s.defer = true;
    document.head.appendChild(s);
  }
  function loadGA() {
    if (gaLoaded || !gaReady || !isProd) return;
    gaLoaded = true;
    gtag('js', new Date());
    gtag('config', GA_ID, { anonymize_ip: true });
    loadScript('https://www.googletagmanager.com/gtag/js?id=' + GA_ID);
  }
  // Defer GA until the visitor interacts, so it never slows the first paint.
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, loadGA, { once: true, passive: true });
  });
  setTimeout(loadGA, 6000);

  // Vercel Web Analytics (free page views) — only on the real domain.
  if (isProd) {
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    loadScript('/_vercel/insights/script.js');
  }

  // ---- Conversion events: Meta Pixel (Lead / Contact / Schedule) + GA4 generate_lead ----
  function fb(ev, params) { if (typeof window.fbq === 'function') window.fbq('track', ev, params || {}); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var where = a.getAttribute('data-wa') || a.getAttribute('data-book') || 'unknown';
    var base = { link_location: where, page_path: location.pathname, page_language: root.lang };
    if (/wa\.me\//.test(href)) {                 // WhatsApp, incl. every "request a quote" button
      fb('Lead', { content_name: where });
      gtag('event', 'generate_lead', Object.assign({ method: 'whatsapp' }, base));
    } else if (a.hasAttribute('data-book')) {     // Google Calendar discovery-call booking
      fb('Schedule', { content_name: where });
      gtag('event', 'generate_lead', Object.assign({ method: 'booking' }, base));
    } else if (/^(mailto:|tel:)/.test(href)) {    // email / phone
      var m = href.indexOf('mailto:') === 0 ? 'email' : 'phone';
      fb('Contact', { content_name: m });
      gtag('event', 'generate_lead', Object.assign({ method: m }, base));
    }
  });

  // Track discovery-call booking clicks (Google Calendar booking page).
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-book]');
    if (!a) return;
    gtag('event', 'booking_click', { link_location: a.getAttribute('data-book'), page_path: location.pathname, page_language: root.lang });
    if (window.va) window.va('event', { name: 'booking_click', data: { location: a.getAttribute('data-book') } });
  });

  // Track every WhatsApp click with where it happened.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href*="wa.me/"]');
    if (!a) return;
    var where = a.getAttribute('data-wa') || 'unknown';
    gtag('event', 'whatsapp_click', { link_location: where, page_path: location.pathname, page_language: root.lang });
    if (window.va) window.va('event', { name: 'whatsapp_click', data: { location: where } });
  });
})();
