/* Mowazef AI — owner dashboard (/admin). Reads everything from one Supabase function (admin_overview),
   which only answers for emails listed in public.admins. Sign-in is shared with /dashboard. */
(function () {
  'use strict';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var msg = $('[data-adm-msg]');
  var sb, days = 30, data = null, filter = 'all';

  var SRC = { instagram: 'إنستغرام', facebook: 'فيسبوك', google: 'جوجل', whatsapp: 'واتساب', tiktok: 'تيك توك', linkedin: 'لينكدإن', direct: 'مباشر / غير معروف' };
  var TYPE = { store: 'متجر', clinic: 'عيادة', restaurant: 'مطعم', salon: 'صالون', realestate: 'عقارات', travel: 'سياحة', training: 'تدريب', other: 'غيره' };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return Number(n || 0).toLocaleString('en-US'); }
  function pct(a, b) { return b ? Math.round(a / b * 100) + '%' : '–'; }
  function srcName(s) { return SRC[s] || s || '–'; }
  function ago(iso) {
    var d = (Date.now() - new Date(iso).getTime()) / 864e5;
    if (d < 1 / 24) return 'هلأ';
    if (d < 1) return 'قبل ' + Math.round(d * 24) + ' ساعة';
    if (d < 2) return 'مبارح';
    return 'قبل ' + Math.round(d) + ' يوم';
  }

  function render() {
    var d = data;
    $('[data-k="visitors"]').textContent = num(d.visitors);
    $('[data-k="views"]').textContent = num(d.views) + ' زيارة صفحة';
    $('[data-k="signups"]').textContent = num(d.signups);
    $('[data-k="signups_r"]').textContent = pct(d.signups, d.visitors) + ' من الزوار';
    $('[data-k="tried"]').textContent = num(d.tried);
    $('[data-k="tried_r"]').textContent = pct(d.tried, d.signups) + ' من اللي سجّلوا';
    $('[data-k="paid"]').textContent = num(d.paid);
    $('[data-k="paid_new"]').textContent = num(d.paid_new) + ' جداد بهالفترة';
    $('[data-k="mrr"]').textContent = '$' + num(d.mrr_usd);

    // Funnel: visitors → sign-ups → tried → paid (new in this period)
    var steps = [['زاروا الموقع', d.visitors], ['سجّلوا', d.signups], ['جرّبوا البوت', d.tried], ['دفعوا', d.paid_new]];
    var top = Math.max(1, d.visitors, d.signups);
    $('[data-funnel]').innerHTML = steps.map(function (s, i) {
      var prev = i ? steps[i - 1][1] : 0;
      return '<div class="adm-step"><span>' + s[0] + '</span><i style="width:' + Math.max(1, s[1] / top * 100) + '%"></i><b>' + num(s[1]) +
        (i ? ' <small>' + pct(s[1], prev) + '</small>' : '') + '</b></div>';
    }).join('');

    // Daily chart
    var by = d.by_day || [], maxV = Math.max(1, Math.max.apply(null, by.map(function (x) { return Math.max(x.v, x.s); })));
    $('[data-chart]').innerHTML = by.map(function (x) {
      return '<div class="col" title="' + esc(x.d) + ': ' + x.v + ' زائر، ' + x.s + ' تسجيل"><div class="v" style="height:' + (x.v / maxV * 100) + '%"></div>' +
        (x.s ? '<div class="s" style="height:' + (x.s / maxV * 100) + '%"></div>' : '') + '</div>';
    }).join('');

    function list(el, rows, key, label) {
      var max = Math.max(1, Math.max.apply(null, rows.map(function (r) { return r.visitors; })));
      el.innerHTML = rows.length ? rows.map(function (r) {
        return '<li><span class="' + (key === 'path' ? 'ltr' : '') + '">' + esc(label(r[key])) + '</span><b>' + num(r.visitors) + '</b><i style="--w:' + (r.visitors / max * 100) + '%"></i></li>';
      }).join('') : '<li><span>لسا ما في زيارات.</span></li>';
    }
    list($('[data-sources]'), d.sources || [], 'source', srcName);
    list($('[data-pages]'), d.pages || [], 'path', function (p) { return p; });

    renderClients();
  }

  function daysLeft(iso) {
    var n = Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5);
    return n <= 0 ? 'عم توقف' : n === 1 ? 'ضايل يوم' : n === 2 ? 'ضايل يومين' : 'ضايل ' + n + ' أيام';
  }

  // 7 free days on the client's own number, and payments made outside Whop. First click asks, second click does it.
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-tstart],[data-tpaid]'); if (!b || b.disabled) return;
    var start = b.hasAttribute('data-tstart'), label = b.textContent;
    if (!b.hasAttribute('data-sure')) {
      b.setAttribute('data-sure', ''); b.textContent = 'متأكدة؟';
      setTimeout(function () { if (!b.disabled) { b.removeAttribute('data-sure'); b.textContent = label; } }, 4000);
      return;
    }
    b.disabled = true; b.textContent = '…';
    sb.rpc(start ? 'admin_start_trial' : 'admin_confirm_paid', { p_email: b.getAttribute(start ? 'data-tstart' : 'data-tpaid') }).then(function (r) {
      var ok = !r.error && r.data && r.data.ok;
      b.textContent = ok ? 'تم ✓' : 'ما زبط';
      setTimeout(fetchData, 1200);
    });
  });

  // Names of the ready-made examples (dashboard.js, EXAMPLES). A trial still on one has not told us its business yet,
  // so the example's name and type are not shown as theirs.
  var EXAMPLES = ['متجر لمسة', 'عيادة الابتسامة لطب الأسنان', 'بيت الزعتر', 'صالون لمسة جمال', 'دار للعقارات', 'رحلات الأفق', 'أكاديمية المهارات'];
  function renderClients() {
    var rows = (data.clients || []).filter(function (c) {
      if (filter === 'paid') return c.paid;
      if (filter === 'live') return !c.paid && !!c.trial_ends;
      if (filter === 'follow') return !c.paid && !c.trial_ends && c.tried > 0;
      if (filter === 'untried') return !c.paid && !c.tried;
      return true;
    });
    $('[data-empty]').hidden = rows.length > 0;
    $('[data-clients]').innerHTML = rows.map(function (c) {
      var state = c.paid ? '<span class="adm-tag adm-tag--paid">مشترك' + (c.plan ? ' · ' + esc(c.plan) : '') + '</span>'
        : c.trial_ends && c.status === 'active' ? '<span class="adm-tag adm-tag--hot">7 أيام · ' + daysLeft(c.trial_ends) + '</span>'
        : c.trial_ends ? '<span class="adm-tag">خلصت الـ7 أيام</span>'
        : c.status === 'trial' ? (c.tried >= 10 ? '<span class="adm-tag adm-tag--hot">خلّص التجربة</span>' : '<span class="adm-tag">تجربة</span>')
        : '<span class="adm-tag">' + esc(c.status) + '</span>';
      var wa = String(c.whatsapp || '').replace(/\D/g, ''), onExample = EXAMPLES.indexOf(c.name) >= 0;
      var shown = onExample ? String(c.email || '').split('@')[0] : c.name, kind = onExample ? 'جرّب المثال الجاهز' : TYPE[c.type] || c.type;
      var hi = 'هلا' + (onExample || !c.name ? '' : ' ' + c.name) + '، معك آية من موظف AI 👋 شفت إنك جرّبت البوت على موقعنا، كيف لقيته؟';
      var acts = (wa ? '<a class="wa" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(hi) + '">واتساب</a>' : '') +
        (c.email ? '<a href="mailto:' + esc(c.email) + '">إيميل</a>' : '') +
        (c.email && !c.paid && c.status === 'trial' && !c.trial_ends ? '<button type="button" data-tstart="' + esc(c.email) + '">فعّل 7 أيام</button>' : '') +
        (c.email && !c.paid && c.trial_ends ? '<button type="button" data-tpaid="' + esc(c.email) + '">دفع كاش/تحويل</button>' : '');
      return '<tr><td><b>' + esc(shown || '–') + '</b>' + (kind ? ' <span class="adm-tag">' + esc(kind) + '</span>' : '') + '<small>' + esc(c.email) + '</small></td>' +
        '<td>' + state + '</td><td>' + num(c.tried) + '/10</td><td>' + num(c.convs) + '</td>' +
        '<td>' + esc(srcName(c.source)) + (c.campaign ? '<small>' + esc(c.campaign) + '</small>' : '') + '</td>' +
        '<td title="' + esc(new Date(c.created).toLocaleString('ar-JO', { timeZone: 'Asia/Amman' })) + '">' + ago(c.created) + '</td>' +
        '<td><div class="adm-act">' + acts + '</div></td></tr>';
    }).join('');
  }

  function fetchData() {
    msg.textContent = 'عم نحمّل…';
    sb.rpc('admin_overview', { p_days: days }).then(function (r) {
      if (r.error) {
        msg.textContent = /not allowed/i.test(r.error.message) ? 'هاد الإيميل ما إله صلاحية يفتح لوحة المبيعات.' : 'صار خطأ: ' + r.error.message;
        $('[data-adm-app]').hidden = true; return;
      }
      data = r.data; msg.textContent = ''; $('[data-adm-app]').hidden = false; render(); loadMeta(); loadPages();
    });
  }


  // ---- Messenger / Instagram connection queue ----
  var MST = { requested: 'بانتظارك', in_progress: 'عم تربطي', connected: 'مربوط ✓', problem: 'مشكلة (بدنا من العميل)' };
  function loadMeta() {
    sb.rpc('admin_meta_requests').then(function (r) {
      var rows = r.error ? [] : (r.data || []);
      var open = rows.filter(function (x) { return x.status === 'requested' || x.status === 'problem'; }).length;
      var cnt = $('[data-meta-count]'); cnt.hidden = !open; cnt.textContent = open + ' جديد';
      $('[data-meta-empty]').hidden = rows.length > 0;
      $('[data-meta-rows]').innerHTML = rows.map(function (x) {
        var ig = String(x.instagram || '').replace(/^@/, '');
        var opts = Object.keys(MST).map(function (k) { return '<option value="' + k + '"' + (k === x.status ? ' selected' : '') + '>' + MST[k] + '</option>'; }).join('');
        return '<tr data-cid="' + esc(x.client_id) + '"><td><b>' + esc(x.name || '–') + '</b><small>' + esc(x.email) + '</small>' + (x.note ? '<small style="direction:rtl;text-align:right">' + esc(x.note) + '</small>' : '') + '</td>' +
          '<td>' + esc(x.page || '–') + '</td>' +
          '<td>' + (ig ? '<a href="https://instagram.com/' + encodeURIComponent(ig) + '" target="_blank" rel="noopener" dir="ltr">@' + esc(ig) + '</a>' : '–') + '</td>' +
          '<td>' + ago(x.requested) + '</td>' +
          '<td><select data-ms>' + opts + '</select></td>' +
          '<td><input data-mn maxlength="500" value="' + esc(x.admin_note || '') + '" placeholder="مثلاً: ما وصلتنا الدعوة، ضيفنا كمان مرة"></td>' +
          '<td><div class="adm-act"><button type="button" data-msave>احفظ</button></div></td></tr>';
      }).join('');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-msave]'); if (!b) return;
    var tr = b.closest('tr');
    b.disabled = true; b.textContent = '…';
    sb.rpc('admin_set_meta', { p_client: tr.getAttribute('data-cid'), p_status: $('[data-ms]', tr).value, p_note: $('[data-mn]', tr).value.trim() || null }).then(function (r) {
      b.disabled = false; b.textContent = r.error ? 'ما زبط' : 'انحفظ ✓';
      setTimeout(loadMeta, 900);
    });
  });

  // ---- Pages shared with Mowazef AI (filled by the n8n auto-connect workflow) ----
  function loadPages() {
    sb.rpc('admin_meta_pages').then(function (r) {
      var rows = r.error ? [] : (r.data || []);
      $('[data-pages-empty]').hidden = rows.length > 0;
      $('[data-pages-rows]').innerHTML = rows.map(function (x) {
        var state = x.error ? '<span class="adm-tag adm-tag--hot" title="' + esc(x.error) + '">مشكلة بالربط</span>'
          : x.subscribed ? '<span class="adm-tag adm-tag--paid">البوت شغال ✓</span>' : '<span class="adm-tag">عم نجهّز</span>';
        var who = x.client_email ? '<small>' + esc(x.client_email) + '</small>'
          : '<div class="adm-act"><input data-pe placeholder="إيميل العميل" dir="ltr"><button type="button" data-passign="' + esc(x.page_id) + '">اربط</button></div>';
        return '<tr><td><b>' + esc(x.page_name || x.page_id) + '</b><small>' + esc(x.page_id) + '</small></td><td>' + (x.ig_username ? '@' + esc(x.ig_username) : '–') + '</td><td>' + who + '</td><td>' + state + '</td><td>' + ago(x.connected_at) + '</td></tr>';
      }).join('');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-passign]'); if (!b) return;
    var email = $('[data-pe]', b.closest('tr')).value.trim(); if (!email) return;
    b.disabled = true;
    sb.rpc('admin_assign_page', { p_page: b.getAttribute('data-passign'), p_email: email }).then(function (r) {
      b.disabled = false; b.textContent = r.data && r.data.ok ? 'انربطت ✓' : 'ما لقينا العميل';
      setTimeout(function () { loadPages(); loadMeta(); }, 900);
    });
  });

  $$('[data-days]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-days]').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
      days = Number(b.getAttribute('data-days')); fetchData();
    });
  });
  $$('[data-f]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-f]').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
      filter = b.getAttribute('data-f'); if (data) renderClients();
    });
  });
  $('[data-adm-refresh]').addEventListener('click', fetchData);

  if (!window.supabase) { msg.textContent = 'ما قدرنا نحمّل اللوحة. جرّبي كمان مرة.'; return; }
  fetch('/api/dashboard-config').then(function (r) { return r.ok ? r.json() : null; }).then(function (cfg) {
    if (!cfg || !cfg.url) { msg.textContent = 'اللوحة لسا مش جاهزة.'; return; }
    sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, detectSessionInUrl: false, flowType: 'pkce' } });
    sb.auth.getSession().then(function (r) {
      if (!(r.data && r.data.session)) { msg.textContent = ''; $('[data-adm-login]').hidden = false; return; }
      fetchData();
    });
  }).catch(function () { msg.textContent = 'ما قدرنا نوصل. تأكدي من الإنترنت.'; });
})();
