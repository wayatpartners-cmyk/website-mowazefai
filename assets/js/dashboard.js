// Client dashboard: sign in by email link, then show plan usage.
// The anon key is public by design; Row Level Security in Supabase limits every client to their own rows.
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var STATUS = { active: 'فعّال', trial: 'تجربة', paused: 'موقوف', cancelled: 'ملغي' };
  var fmtDate = function (d) {
    try { return new Date(d).toLocaleDateString('ar-JO', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return String(d).slice(0, 10); }
  };
  var num = function (n) { return Number(n || 0).toLocaleString('ar-JO'); };

  function show(view) {
    $$('[data-view]').forEach(function (el) { el.hidden = el.getAttribute('data-view') !== view; });
  }
  function fail(msg) {
    var el = $('[data-error]');
    el.textContent = msg; el.hidden = false;
  }

  var sb;
  function start(cfg) {
  sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' }
  });

  $('form[data-login]').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = e.target.email.value.trim();
    var msg = $('[data-login-msg]');
    var btn = e.target.querySelector('button');
    btn.disabled = true;
    sb.auth.signInWithOtp({ email: email, options: { emailRedirectTo: location.origin + '/dashboard' } }).then(function (r) {
      btn.disabled = false;
      msg.hidden = false;
      msg.textContent = r.error
        ? 'ما زبط نبعت الرابط: ' + r.error.message
        : 'بعتنالك رابط الدخول على ' + email + '. افتح إيميلك واكبس عليه (شيّك على الـSpam كمان).';
    });
  });

  $$('[data-signout]').forEach(function (b) {
    b.addEventListener('click', function () { sb.auth.signOut().then(function () { show('login'); }); });
  });

  function render(u, days) {
    var used = Number(u.conv_used || 0), limit = Number(u.conv_limit || 0);
    var pct = limit > 0 ? Math.min(100, Math.round(used / limit * 100)) : 0;
    var trial = u.status === 'trial';
    isTrial = trial;
    $$('[data-trial]').forEach(function (el) { el.hidden = !trial; });
    $$('[data-paid-only]').forEach(function (el) { el.hidden = trial; });
    $$('[data-email]').forEach(function (el) { el.textContent = userEmail; });
    if (trial) $('[data-bot-approve]').hidden = true;
    $('[data-name]').textContent = u.name;
    $('[data-plan]').textContent = trial ? 'تجربة مجانية' : 'باقة ' + (u.plan_name || u.plan || '');
    $('[data-used]').textContent = num(used);
    $('[data-limit]').textContent = limit > 0 ? num(limit) : 'بدون حد';
    var bar = $('[data-bar]');
    bar.setAttribute('aria-valuemax', String(limit || 0));
    bar.setAttribute('aria-valuenow', String(used));
    bar.classList.toggle('is-warn', pct >= 80);
    $('[data-bar-fill]').style.width = pct + '%';
    $('[data-remaining]').textContent = limit > 0
      ? (used >= limit
          ? 'خلصت محادثات باقتك هالشهر، والبوت وقف يرد على المحادثات الجديدة. رقّي باقتك عشان يرجع يرد.'
          : 'ضايلك ' + num(limit - used) + ' محادثة لحد ' + fmtDate(u.period_end) + '.')
      : '';
    $('[data-status]').textContent = STATUS[u.status] || u.status;
    $('[data-renew]').textContent = fmtDate(u.period_end);

    var box = $('[data-days]'); box.textContent = '';
    var max = Math.max.apply(null, days.map(function (d) { return d.n; }).concat([1]));
    days.forEach(function (d) {
      var col = document.createElement('div');
      var cnt = document.createElement('span'); cnt.textContent = d.n ? num(d.n) : '';
      var bar = document.createElement('i'); bar.style.height = Math.round(d.n / max * 80) + '%';
      var lab = document.createElement('span'); lab.textContent = d.label;
      col.title = d.full + ': ' + d.n + ' محادثة';
      col.appendChild(cnt); col.appendChild(bar); col.appendChild(lab);
      box.appendChild(col);
    });
    show('app');
    setupBot(u);
  }

  // ---- Bot setup: business info (bot_configs) → simulated chat → approve ----
  var SIM_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-sim';
  var BOT_FIELDS = ['business_name', 'business_type', 'city', 'tone', 'about', 'services', 'prices', 'hours', 'location', 'booking', 'faq', 'rules', 'handoff_contact'];
  var BOT_STATUS = { draft: ['مسودة', ''], approved: ['تمت الموافقة، عم نربطه بصفحاتك', 'is-approved'], live: ['شغّال على صفحاتك', 'is-live'] };
  var botReady = false, simSession = '', transcript = [], simBusy = false, isTrial = false, userEmail = '';
  var LIMIT_MSG = {
    trial_limit: 'خلصت ردودك التجريبية العشرة. اشترك من «اختار باقتك» عشان تكمّل وتشغّل البوت على صفحاتك.',
    daily_limit: 'وصلت حد التجربة لليوم. بتقدر تكمّل بكرا.',
    inactive: 'اشتراكك موقوف. جدّده من صفحة الباقات عشان ترجع تجرّب.'
  };
  function setLeft(n) { if (typeof n === 'number') $$('[data-trial-left]').forEach(function (el) { el.textContent = String(n); }); }

  function setBotStatus(st) {
    var b = $('[data-bot-status]'); var s = BOT_STATUS[st] || BOT_STATUS.draft;
    b.textContent = s[0]; b.className = 'dash-badge ' + s[1];
  }
  function newSession() {
    simSession = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    transcript = [];
    var chat = $('[data-sim-chat]'); chat.textContent = '';
    bubble('note', 'محادثة جديدة. اكتب كأنك زبون، أو خلّي الزبون الافتراضي يبلّش.');
  }
  function bubble(role, text) {
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm ' + role; d.textContent = text;
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d;
  }
  function simMsg(t) { $('[data-sim-msg]').textContent = t || ''; }

  function setupBot(u) {
    if (botReady) return; botReady = true;
    var form = $('[data-bot-form]');
    sb.from('bot_configs').select('*').eq('client_id', u.client_id).maybeSingle().then(function (r) {
      var c = (r && r.data) || {};
      if (!c.business_name) c.business_name = u.name;
      BOT_FIELDS.forEach(function (k) { if (form.elements[k] && c[k] != null) form.elements[k].value = c[k]; });
      setBotStatus(c.status || 'draft');
    });
    if (isTrial) sb.rpc('use_sim', { p_count: false }).then(function (r) { if (r.data) setLeft(r.data.remaining); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var row = { client_id: u.client_id };
      BOT_FIELDS.forEach(function (k) { if (form.elements[k]) row[k] = form.elements[k].value.trim(); });
      var btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      sb.from('bot_configs').upsert(row, { onConflict: 'client_id' }).then(function (r) {
        btn.disabled = false;
        $('[data-bot-saved]').textContent = r.error ? 'ما انحفظت: ' + r.error.message : 'انحفظت. جرّب البوت تحت عشان تشوف الرد الجديد.';
        if (!r.error) { setBotStatus('draft'); newSession(); }
      });
    });

    newSession();
    $('[data-sim-reset]').addEventListener('click', newSession);

    $('[data-sim-form]').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = e.target.elements.text; var text = input.value.trim();
      if (!text || simBusy) return;
      input.value = '';
      say('customer', text).then(function () { return botReply(text); });
    });

    $('[data-sim-auto]').addEventListener('click', function () {
      if (simBusy) return;
      newSession();
      autoChat(0);
    });

    $('[data-bot-approve]').addEventListener('click', function () {
      if (!transcript.some(function (m) { return m.role === 'bot'; })) { simMsg('جرّب البوت بمحادثة وحدة على الأقل قبل ما توافق.'); return; }
      if (!window.confirm('متأكد إنك راضي عن ردود البوت؟ بعد الموافقة بنربطه بصفحاتك.')) return;
      sb.rpc('approve_my_bot').then(function (r) {
        if (r.data && r.data.reason === 'subscribe_first') { location.href = '/pricing'; return; }
        if (r.error || !r.data || !r.data.ok) { simMsg('ما زبطت الموافقة. احفظ معلومات شغلك أول، وجرّب كمان مرة.'); return; }
        setBotStatus('approved');
        simMsg('تمام! وصلتنا موافقتك، ورح نربط البوت بصفحاتك خلال 24 ساعة ونبعتلك لما يشتغل.');
      });
    });
  }

  function say(role, text) { transcript.push({ role: role, text: text }); bubble(role, text); return Promise.resolve(); }

  function callSim(payload) {
    return sb.auth.getSession().then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token;
      if (!token) throw new Error('signin');
      payload.token = token; payload.session = simSession;
      // text/plain keeps this a simple CORS request (no preflight).
      return fetch(SIM_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload) });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (!res.ok) throw new Error(j.error || ('HTTP ' + res.status));
        return j;
      });
    });
  }

  function botReply(text) {
    simBusy = true; simMsg('');
    var typing = bubble('bot typing', 'عم يكتب…');
    return callSim({ role: 'bot', text: text }).then(function (j) {
      typing.remove(); simBusy = false;
      if (isTrial) setLeft(j.remaining);
      return say('bot', j.reply || '…');
    }).catch(function (e) {
      typing.remove(); simBusy = false;
      if (LIMIT_MSG[e.message] && isTrial) setLeft(0);
      simMsg(e.message === 'signin' ? 'سجّل دخولك من جديد.' : (LIMIT_MSG[e.message] || 'ما قدرنا نوصل للبوت هلأ. جرّب كمان شوي.'));
      throw e;
    });
  }

  function autoChat(turn) {
    if (turn >= 6) { bubble('note', 'خلصت المحادثة التجريبية.'); return; }
    simBusy = true;
    var typing = bubble('customer typing', 'الزبون عم يكتب…');
    callSim({ role: 'customer', transcript: transcript }).then(function (j) {
      typing.remove(); simBusy = false;
      var msg = String(j.message || '').trim();
      if (!msg || msg.indexOf('[انتهت]') === 0) { bubble('note', 'الزبون خلّص المحادثة.'); return; }
      msg = msg.replace('[انتهت]', '').trim();
      return say('customer', msg).then(function () { return botReply(msg); }).then(function () {
        setTimeout(function () { autoChat(turn + 1); }, 700);
      });
    }).catch(function (e) {
      typing.remove(); simBusy = false;
      if (LIMIT_MSG[e.message]) { if (isTrial) setLeft(0); simMsg(LIMIT_MSG[e.message]); return; }
      if (e.message === 'signin') { simMsg('سجّل دخولك من جديد.'); return; }
      simMsg('ما قدرنا نكمّل المحادثة التجريبية. جرّب كمان شوي.');
    });
  }

  function load() {
    sb.from('client_usage').select('*').limit(1).then(function (r) {
      if (r.error) { fail('صار خطأ بتحميل البيانات: ' + r.error.message); return; }
      var u = (r.data || [])[0];
      if (!u) { show('none'); return; }
      var since = new Date(Date.now() - 13 * 864e5); since.setHours(0, 0, 0, 0);
      sb.from('conversations').select('started_at').eq('client_id', u.client_id).gte('started_at', since.toISOString())
        .order('started_at', { ascending: true }).limit(10000).then(function (c) {
          var days = [];
          for (var i = 0; i < 14; i++) {
            var d = new Date(since.getTime() + i * 864e5);
            days.push({ key: d.toDateString(), n: 0, label: String(d.getDate()), full: fmtDate(d) });
          }
          (c.data || []).forEach(function (row) {
            var k = new Date(row.started_at).toDateString();
            for (var j = 0; j < days.length; j++) if (days[j].key === k) { days[j].n++; break; }
          });
          render(u, days);
        });
    });
  }

  sb.auth.getSession().then(function (r) {
    if (r.data && r.data.session) { userEmail = (r.data.session.user || {}).email || ''; load(); } else show('login');
  });
  sb.auth.onAuthStateChange(function (event, session) {
    if (event === 'SIGNED_IN' && session) { userEmail = (session.user || {}).email || ''; load(); }
  });
  }

  // Supabase URL and publishable key come from Vercel env vars, not from this file.
  if (!window.supabase) { fail('اللوحة لسا عم تتجهّز. جرّب كمان شوي.'); return; }
  fetch('/api/dashboard-config').then(function (r) { return r.ok ? r.json() : null; }).then(function (cfg) {
    if (!cfg || !cfg.url || !cfg.anonKey) { fail('اللوحة لسا عم تتجهّز. جرّب كمان شوي.'); return; }
    start(cfg);
  }).catch(function () { fail('ما قدرنا نوصل للوحة. تأكد من الإنترنت وجرّب كمان مرة.'); });
})();
