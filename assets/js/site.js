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
    var nameEl = $('[data-demo-name]'), busy = false, run = 0, auto = !reduce;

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
        c.addEventListener('click', function (e) { if (e.isTrusted) auto = false; ask(qa, c, e.isTrusted); });
        chips.appendChild(c);
      });
    }
    function ask(qa, chip, byUser) {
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
        if (byUser) track('demo_question', { business: $('.demo-type[aria-selected="true"]', typesBox).textContent });
      }, reduce ? 200 : 1100);
    }
    data.types.forEach(function (t, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'demo-type'; b.setAttribute('role', 'tab'); b.textContent = t.label;
      b.addEventListener('click', function (e) { if (e.isTrusted) auto = false; select(i); });
      typesBox.appendChild(b);
    });
    select(0);
    // Plays like a short video once on screen: every question of a business type, then the next type.
    // Stops for good as soon as the visitor clicks a type or a question.
    function playType(i) {
      if (!auto) return;
      select(i);
      var my = run, cs = $$('.demo-chip', chips), k = 0;
      (function next() {
        if (!auto || my !== run) return;
        if (k >= cs.length) {
          setTimeout(function () { if (auto && my === run) playType((i + 1) % data.types.length); }, 2600);
          return;
        }
        var c = cs[k++];
        setTimeout(function () {
          if (!auto || my !== run) return;
          c.click();
          setTimeout(next, 1500);
        }, 900);
      })();
    }
    if ('IntersectionObserver' in window) {
      var dio = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        dio.disconnect();
        if (auto) setTimeout(function () { playType(0); }, 500);
        else setTimeout(function () {
          var first = $('.demo-chip', chips);
          if (first && !first.disabled && body.querySelectorAll('.dmsg').length === 1) first.click();
        }, 700);
      }, { threshold: 0.4 });
      dio.observe(body);
    }
  })();

  // ---- /start intake: 3 steps -> WhatsApp message -> booking -------------
  (function () {
    var form = $('[data-intake]'), i18nEl = $('#intake-i18n');
    if (!form || !i18nEl) return;
    var t;
    try { t = JSON.parse(i18nEl.textContent); } catch (e) { return; }
    var steps = $$('.intake-step', form), done = $('[data-done]', form);
    var send = $('[data-send]', form), summary = $('[data-summary]', form);
    var stepNum = $('[data-stepnum]', form), bar = $('[data-progress]', form);
    var otherField = $('[data-other-field]', form);
    var waBase = send.getAttribute('href').split('?')[0];   // https://wa.me/<number>
    var current = 0;

    function val(name) {
      var el = form.elements[name];
      if (!el) return '';
      if (el.length !== undefined && el.tagName !== 'SELECT') {   // radio / checkbox group
        return Array.prototype.filter.call(el, function (x) { return x.checked; }).map(function (x) { return x.value; }).join(root.lang === 'ar' ? '، ' : ', ');
      }
      return (el.value || '').trim();
    }
    function bizType() {
      var v = val('type');
      var other = $('[data-other]', form);
      if (other && other.checked) v = val('type_other') || v;
      return v;
    }
    function message() {
      var L = t.labels, lines = ['*' + t.title + '*', ''];
      var rows = [['plan', val('plan')], ['name', val('name')], ['biz', val('biz')], ['type', bizType()], ['goals', val('goals')],
                  ['channels', val('channels')], ['volume', val('volume')], ['current', val('current')], ['notes', val('notes')]];
      rows.forEach(function (r) { if (r[1]) lines.push(L[r[0]] + ': ' + r[1]); });
      lines.push('', t.ending);
      return lines.join('\n');
    }
    function refresh() {
      var msg = message();
      send.setAttribute('href', waBase + '?text=' + encodeURIComponent(msg));
      if (summary) {
        summary.textContent = '';
        var h = document.createElement('b'); h.textContent = t.summary;
        summary.appendChild(h);
        summary.appendChild(document.createTextNode(msg.replace(/\*/g, '')));
      }
    }
    function showErr(step, text) {
      var e = $('[data-err]', step);
      if (!e) return;
      e.textContent = text || '';
      e.hidden = !text;
    }
    function check(i) {
      var step = steps[i], msg = '';
      if (i === 0) {
        if (!bizType()) msg = t.need_type;
        else if (!val('name')) msg = t.need_name;
      } else if (i === 1) {
        if (!val('goals')) msg = t.need_goals;
      }
      showErr(step, msg);
      if (msg) { track('form_error', { step: i + 1 }); }
      return !msg;
    }
    function go(i) {
      current = i;
      steps.forEach(function (s, k) { s.classList.toggle('is-active', k === i); });
      if (stepNum) stepNum.textContent = t.step.replace('{n}', i + 1);
      if (bar) bar.style.width = ((i + 1) / steps.length * 100) + '%';
      refresh();
      var top = form.getBoundingClientRect().top + window.scrollY - 100;
      if (window.scrollY > top) window.scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' });
      var first = $('input, textarea, button', steps[i]);
      if (first && finePointer) first.focus({ preventScroll: true });
      track('form_step', { step: i + 1 });
    }
    function finish() {
      steps.forEach(function (s) { s.classList.remove('is-active'); s.hidden = true; });
      $('.intake-top', form).hidden = true;
      done.hidden = false;
      try { localStorage.setItem('mz_intake_sent', '1'); } catch (e) {}
    }

    form.addEventListener('change', function (e) {
      if (e.target.name === 'type' && otherField) {
        var other = $('[data-other]', form);
        otherField.hidden = !(other && other.checked);
        if (!otherField.hidden && finePointer) otherField.focus();
      }
      showErr(steps[current], '');
      refresh();
    });
    form.addEventListener('input', refresh);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    $$('[data-next]', form).forEach(function (b) { b.addEventListener('click', function () { if (check(current)) go(current + 1); }); });
    $$('[data-back]', form).forEach(function (b) { b.addEventListener('click', function () { go(current - 1); }); });
    form.addEventListener('keydown', function (e) {   // Enter moves forward instead of submitting
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); var n = $('[data-next]', steps[current]); if (n) n.click(); }
    });
    send.addEventListener('click', function (e) {
      if (!check(0)) { e.preventDefault(); go(0); check(0); return; }
      if (!check(1)) { e.preventDefault(); go(1); check(1); return; }
      refresh();
      track('form_submit', { business: bizType(), goals: val('goals') });
      setTimeout(finish, 400);
    });
    $('[data-again]', form).addEventListener('click', function () {
      done.hidden = true; $('.intake-top', form).hidden = false;
      steps.forEach(function (s) { s.hidden = false; });
      try { localStorage.removeItem('mz_intake_sent'); } catch (e) {}
      go(0);
    });

    // Pre-select the plan from ?plan= (set by the pricing buttons).
    var wanted = (location.search.match(/[?&]plan=([a-z]+)/) || [])[1];
    if (wanted) { var pr = $('[data-plan="' + wanted + '"]', form); if (pr) pr.checked = true; }

    // A visitor who already sent the request goes straight to booking.
    var sent = false;
    try { sent = localStorage.getItem('mz_intake_sent') === '1'; } catch (e) {}
    if (sent) finish(); else { refresh(); }
  })();

  // ---- Founder offer: hidden everywhere once no spots are left (FOUNDER_SPOTS_LEFT in build.sh) ----
  (function () {
    var m = document.querySelector('meta[name="founder-left"]');
    var left = m ? parseInt(m.getAttribute('content'), 10) : 0;
    if (!(left > 0)) root.classList.add('founder-full');
    if (left >= 10) root.classList.add('founder-fresh');
    // Live count from Whop (api/founder-spots.mjs); keeps the built number if unavailable.
    if (left > 0 && window.fetch) {
      fetch('/api/founder-spots').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || typeof j.left !== 'number') return;
        document.querySelectorAll('[data-fl]').forEach(function (el) { el.textContent = String(j.left); });
        if (j.left <= 0) root.classList.add('founder-full');
        root.classList.toggle('founder-fresh', j.left >= 10);
      }).catch(function () {});
    }
  })();

  // Opening a Whop checkout = start of a purchase.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href*="whop.com"]');
    if (!a) return;
    var plan = (a.getAttribute('data-start') || '').replace('plan-', '');
    if (typeof window.fbq === 'function') window.fbq('track', 'InitiateCheckout', { content_name: plan, currency: 'JOD' });
    track('checkout_click', { plan: plan, page_path: location.pathname });
  });

  // Count clicks that lead into the form (top of the funnel).
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-start]');
    if (a) track('start_click', { link_location: a.getAttribute('data-start'), page_path: location.pathname });
  });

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

  // ---- Visits for the owner dashboard (/admin) ------------------------
  // A random id kept in this browser (no name, no email), the page, and where the visitor came from.
  // The first source is remembered, so a sign-up days later is still credited to the Reel that brought them.
  (function () {
    if (!PROD_HOST.test(location.hostname) || /^\/admin/.test(location.pathname)) return;
    var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
    var vid = ls('mz_vid');
    if (!vid) { vid = 'v' + Math.random().toString(36).slice(2) + Date.now().toString(36); ls('mz_vid', vid); }
    var qs = new URLSearchParams(location.search);
    var ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    var source = (qs.get('utm_source') || qs.get('src') || '').toLowerCase().slice(0, 60);
    if (!source && ref && !PROD_HOST.test(ref)) {
      source = /instagram/.test(ref) ? 'instagram' : /facebook|fb\.|messenger/.test(ref) ? 'facebook'
        : /google\./.test(ref) ? 'google' : /whatsapp|wa\.me/.test(ref) ? 'whatsapp' : /tiktok/.test(ref) ? 'tiktok'
        : /linkedin|lnkd/.test(ref) ? 'linkedin' : ref.replace(/^www\./, '').slice(0, 60);
    }
    if (!source && qs.get('fbclid')) source = 'instagram';
    var campaign = (qs.get('utm_campaign') || qs.get('utm_content') || '').slice(0, 100);
    if (source && !ls('mz_src')) ls('mz_src', JSON.stringify({ s: source, c: campaign }));
    fetch('/api/dashboard-config').then(function (r) { return r.ok ? r.json() : null; }).then(function (cfg) {
      if (!cfg || !cfg.url || !cfg.anonKey) return;
      fetch(cfg.url + '/rest/v1/page_views', {
        method: 'POST', keepalive: true,
        headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ visitor: vid.slice(0, 64), path: location.pathname.slice(0, 200), source: source || null, campaign: campaign || null })
      }).catch(function () {});
    }).catch(function () {});
  })();
})();

/* Phones: one bar at the bottom (try it free + WhatsApp) instead of a floating button that covers the page.
   Hidden while a "try it" button, the demo's question box or the sign-up form is on screen, and while typing. */
(function () {
  var bar = document.querySelector('[data-mcta]'); if (!bar) return;
  if (/^\/(dashboard|checkout|admin|start|en\/start)/.test(location.pathname) || document.querySelector('[data-view]') || !('IntersectionObserver' in window)) { bar.remove(); return; }
  document.documentElement.classList.add('has-mcta');
  var seen = new Set(), typing = false;
  function paint() { bar.classList.toggle('is-on', !seen.size && !typing); }
  var io = new IntersectionObserver(function (l) { l.forEach(function (e) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); }); paint(); });
  document.querySelectorAll('.hero .btn-row, [data-ob], [data-rdemo-live], main a.btn-primary').forEach(function (n) { io.observe(n); });
  document.addEventListener('focusin', function (e) { typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range'; paint(); });
  document.addEventListener('focusout', function () { typing = false; paint(); });
})();
