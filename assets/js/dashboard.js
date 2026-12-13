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

  $('[data-login]').addEventListener('submit', function (e) {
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
    $('[data-name]').textContent = u.name;
    $('[data-plan]').textContent = 'باقة ' + (u.plan_name || u.plan || '');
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
    if (r.data && r.data.session) load(); else show('login');
  });
  sb.auth.onAuthStateChange(function (event, session) {
    if (event === 'SIGNED_IN' && session) load();
  });
  }

  // Supabase URL and publishable key come from Vercel env vars, not from this file.
  if (!window.supabase) { fail('اللوحة لسا عم تتجهّز. جرّب كمان شوي.'); return; }
  fetch('/api/dashboard-config').then(function (r) { return r.ok ? r.json() : null; }).then(function (cfg) {
    if (!cfg || !cfg.url || !cfg.anonKey) { fail('اللوحة لسا عم تتجهّز. جرّب كمان شوي.'); return; }
    start(cfg);
  }).catch(function () { fail('ما قدرنا نوصل للوحة. تأكد من الإنترنت وجرّب كمان مرة.'); });
})();
