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
    try { if (u.client_key) localStorage.setItem('mz_client_key', u.client_key); } catch (e) {}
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
    if (!trial) { loadLeads(u.client_id); loadAppts(u.client_id); setupAccount(); }
    if (!trial) setupWa();
  }

  // ---- Bot setup: business info (bot_configs) → simulated chat → approve ----
  var SIM_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-sim';
  var BOT_FIELDS = ['business_name', 'business_type', 'city', 'tone', 'about', 'services', 'prices', 'hours', 'location', 'booking', 'faq', 'rules', 'handoff_contact'];
  var BOT_STATUS = { draft: ['مسودة', ''], approved: ['تمت الموافقة، عم نربطه بصفحاتك', 'is-approved'], live: ['شغّال على صفحاتك', 'is-live'] };
  var botReady = false, simSession = '', transcript = [], simBusy = false, isTrial = false, userEmail = '', botClientId = null;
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


  // Ready-made examples per business type: the customer sees a working bot in seconds, then edits.
  var EXAMPLES = [
    { key: 'store', label: 'متجر أونلاين', v: { business_name: 'متجر لمسة', business_type: 'متجر ملابس نسائية أونلاين', city: 'عمّان',
      about: 'متجر أونلاين لملابس نسائية محتشمة وعصرية، بنوصّل لكل الأردن.',
      services: 'فساتين سهرة\nعبايات يومية\nبلايز وتنانير\nإكسسوارات وشنط',
      prices: 'الفساتين من 25 لـ 60 دينار\nالعبايات من 20 لـ 45 دينار\nالبلايز من 9 لـ 18 دينار\nالتوصيل: عمّان 2 دينار، باقي المحافظات 3 دنانير',
      hours: 'الطلبات 24 ساعة. خدمة العملاء من 10 الصبح لـ 10 المسا كل يوم.',
      location: 'أونلاين. في استلام من خلدا بموعد مسبق.',
      booking: 'الزبونة بتبعت اسم القطعة والمقاس واللون والعنوان. الدفع كاش عند الاستلام أو CliQ. التوصيل خلال يوم أو يومين.',
      faq: 'س: المقاسات؟ ج: من S لـ XXL.\nس: في استبدال؟ ج: آه خلال 3 أيام إذا القطعة بحالتها.\nس: في خصم على أكثر من قطعة؟ ج: قطعتين وأكثر التوصيل مجاني.',
      rules: 'لا تعطي خصومات غير المكتوبة. إذا سألت عن قطعة مش موجودة، اقترح أقرب إشي إلها.', handoff_contact: 'خدمة العملاء', booking_enabled: false } },
    { key: 'clinic', label: 'عيادة', v: { business_name: 'عيادة الابتسامة لطب الأسنان', business_type: 'عيادة أسنان', city: 'عمّان',
      about: 'عيادة أسنان بخلدا فيها طبيبين وأجهزة حديثة، ومتخصصين بتجميل الأسنان.',
      services: 'تنظيف وتلميع\nحشوات تجميلية\nعلاج عصب\nتبييض\nتقويم شفاف\nزراعة',
      prices: 'كشفية 10 دنانير\nتنظيف 25 دينار\nحشوة تجميلية من 30 دينار\nتبييض 120 دينار\nالتقويم والزراعة بعد الكشف',
      hours: 'السبت للخميس من 10 الصبح لـ 8 المسا. الجمعة مسكّر.',
      location: 'خلدا، شارع وصفي التل، مجمع النخيل، الطابق الثاني. في مواقف.',
      booking: 'الحجز بإرسال الاسم ورقم التلفون والوقت المناسب، والعيادة بتأكد الموعد.',
      faq: 'س: بتقبلوا تأمين؟ ج: آه، نات هيلث وميدنت.\nس: التبييض بيوجع؟ ج: لا، ممكن حساسية خفيفة يوم أو يومين.',
      rules: 'لا تعطي تشخيص طبي. أي ألم شديد أو ورم: انصح بالحضور فوراً وحوّل للعيادة.', handoff_contact: 'سكرتيرة العيادة',
      booking_enabled: true, slot_minutes: 30, slot_capacity: 1, work_hours: { '6': ['10:00', '20:00'], '0': ['10:00', '20:00'], '1': ['10:00', '20:00'], '2': ['10:00', '20:00'], '3': ['10:00', '20:00'], '4': ['10:00', '20:00'] } } },
    { key: 'restaurant', label: 'مطعم أو كافيه', v: { business_name: 'بيت الزعتر', business_type: 'مطعم فطور ومناقيش', city: 'إربد',
      about: 'مطعم فطور أردني ومناقيش على الصاج، وعنا قعدة عائلية.',
      services: 'مناقيش زعتر وجبنة ولحمة\nفطور عائلي\nفول وحمص وفلافل\nعصائر طبيعية\nتوصيل وطلبات خارجية',
      prices: 'منقوشة زعتر 0.75\nمنقوشة جبنة 1.25\nفطور عائلي (4 أشخاص) 12 دينار\nصحن حمص 1.5\nالتوصيل داخل إربد 1 دينار',
      hours: 'كل يوم من 7 الصبح لـ 3 العصر.',
      location: 'إربد، شارع الجامعة، جنب دوار القبة.',
      booking: 'الطلب بإرسال الأصناف والعنوان. حجز طاولة للعائلات قبلها بيوم.',
      faq: 'س: في خيارات نباتية؟ ج: آه، كل المناقيش والفول والحمص.\nس: بتعملوا طلبات للمناسبات؟ ج: آه، قبلها بيومين.',
      rules: '', handoff_contact: 'مدير المطعم', booking_enabled: false } },
    { key: 'salon', label: 'صالون تجميل', v: { business_name: 'صالون لمسة جمال', business_type: 'صالون تجميل نسائي', city: 'عمّان',
      about: 'صالون نسائي بعبدون، متخصص بالشعر والمكياج والأظافر.',
      services: 'قص وصبغة\nبروتين وكيراتين\nمكياج سهرة وعرايس\nأظافر وجل\nتنظيف بشرة',
      prices: 'قص وسشوار 15 دينار\nصبغة من 35 دينار\nبروتين من 60 دينار\nمكياج سهرة 40 دينار\nأظافر جل 18 دينار',
      hours: 'من السبت للخميس، 10 الصبح لـ 9 المسا.',
      location: 'عبدون، شارع القاهرة، بناية 12.',
      booking: 'الحجز بموعد: الاسم والخدمة والوقت. بنأكد الموعد على واتساب.',
      faq: 'س: في عروض عرايس؟ ج: آه، باكج كامل بنحكي عنه بالتفصيل.\nس: بتستخدموا منتجات خالية من الفورمالين؟ ج: آه.',
      rules: '', handoff_contact: 'إدارة الصالون',
      booking_enabled: true, slot_minutes: 60, slot_capacity: 2, work_hours: { '6': ['10:00', '21:00'], '0': ['10:00', '21:00'], '1': ['10:00', '21:00'], '2': ['10:00', '21:00'], '3': ['10:00', '21:00'], '4': ['10:00', '21:00'] } } },
    { key: 'realestate', label: 'عقارات', v: { business_name: 'دار للعقارات', business_type: 'مكتب عقاري', city: 'عمّان',
      about: 'مكتب عقاري ببيع وإيجار شقق وأراضي بغرب عمّان.',
      services: 'شقق للبيع\nشقق للإيجار\nأراضي سكنية\nتقييم عقار',
      prices: 'شقق للبيع من 65 ألف دينار\nإيجارات من 300 دينار بالشهر\nعمولة المكتب 2% بيع و50% من شهر إيجار',
      hours: 'السبت للخميس، 9 الصبح لـ 6 المسا.',
      location: 'الصويفية، شارع باريس.',
      booking: 'الزبون بيحكي المنطقة والميزانية وعدد الغرف، وبنرتب زيارة للعقار.',
      faq: 'س: في تمويل؟ ج: بنساعد بالتواصل مع البنوك.\nس: الشقق مفروشة؟ ج: في مفروش وفاضي.',
      rules: 'لا تأكد توفر عقار معيّن، قول إنه الموظف رح يتأكد ويرجعله.', handoff_contact: 'المستشار العقاري', booking_enabled: false } },
    { key: 'travel', label: 'سياحة وسفر', v: { business_name: 'رحلات الأفق', business_type: 'مكتب سياحة وسفر', city: 'عمّان',
      about: 'مكتب سياحة بينظّم رحلات داخلية وخارجية وعمرة.',
      services: 'رحلات العقبة والبتراء ووادي رم\nرحلات تركيا وجورجيا\nعمرة\nحجوزات فنادق وطيران',
      prices: 'العقبة 3 ليالي من 140 دينار للشخص\nالبتراء ووادي رم يومين 95 دينار\nتركيا 6 ليالي من 520 دينار\nعمرة من 450 دينار',
      hours: 'كل يوم من 10 الصبح لـ 8 المسا.',
      location: 'عمّان، الشميساني، شارع عبدالحميد شومان.',
      booking: 'الحجز بعربون 30% وباقي المبلغ قبل الرحلة بأسبوع. الدفع CliQ أو بالمكتب.',
      faq: 'س: الأسعار شاملة؟ ج: شاملة الإقامة والمواصلات والفطور.\nس: في خصم للأطفال؟ ج: تحت 6 سنين 50%.',
      rules: '', handoff_contact: 'موظف الحجوزات', booking_enabled: false } },
    { key: 'training', label: 'مركز تدريب', v: { business_name: 'أكاديمية المهارات', business_type: 'مركز تدريب ودورات', city: 'الزرقاء',
      about: 'مركز دورات باللغات والبرمجة والتصميم، حضوري وأونلاين.',
      services: 'إنجليزي محادثة\nبرمجة للمبتدئين\nتصميم جرافيك\nتسويق رقمي\nدورات للأطفال',
      prices: 'إنجليزي شهر 45 دينار\nبرمجة 8 أسابيع 120 دينار\nتصميم 6 أسابيع 90 دينار\nدورات الأطفال 35 دينار بالشهر',
      hours: 'الأحد للخميس، 3 العصر لـ 9 المسا. السبت دورات أطفال الصبح.',
      location: 'الزرقاء الجديدة، شارع 36.',
      booking: 'التسجيل بالاسم والدورة والرقم، وبيوصله موعد أول محاضرة.',
      faq: 'س: في شهادة؟ ج: آه شهادة معتمدة من المركز.\nس: بقدر أدفع على دفعات؟ ج: آه للدورات فوق 100 دينار.',
      rules: '', handoff_contact: 'إدارة المركز', booking_enabled: false } }
  ];


  // ---- Booking settings (work hours per weekday) ----
  var DAYS = [['6', 'السبت'], ['0', 'الأحد'], ['1', 'الإثنين'], ['2', 'الثلاثاء'], ['3', 'الأربعاء'], ['4', 'الخميس'], ['5', 'الجمعة']];
  function buildWh() {
    var box = $('[data-wh]'); if (!box || box.childNodes.length) return;
    DAYS.forEach(function (d) {
      var row = document.createElement('div'); row.className = 'wh-row';
      row.innerHTML = '<label><input type="checkbox" data-wh-on="' + d[0] + '"> ' + d[1] + '</label>' +
        '<input class="field" type="time" data-wh-from="' + d[0] + '" value="10:00" aria-label="من">' +
        '<input class="field" type="time" data-wh-to="' + d[0] + '" value="18:00" aria-label="لحد">';
      box.appendChild(row);
    });
  }
  function setBooking(form, v) {
    buildWh();
    form.elements.booking_enabled.checked = !!v.booking_enabled;
    if (v.slot_minutes) form.elements.slot_minutes.value = String(v.slot_minutes);
    if (v.slot_capacity) form.elements.slot_capacity.value = String(v.slot_capacity);
    var wh = v.work_hours || null;
    if (wh) DAYS.forEach(function (d) {
      var on = wh[d[0]] && wh[d[0]].length === 2;
      $('[data-wh-on="' + d[0] + '"]').checked = !!on;
      if (on) { $('[data-wh-from="' + d[0] + '"]').value = wh[d[0]][0]; $('[data-wh-to="' + d[0] + '"]').value = wh[d[0]][1]; }
    });
    $('[data-book-fields]').hidden = !form.elements.booking_enabled.checked;
  }
  function readBooking(form) {
    buildWh();
    var wh = {};
    DAYS.forEach(function (d) {
      if ($('[data-wh-on="' + d[0] + '"]').checked) {
        var a = $('[data-wh-from="' + d[0] + '"]').value, b = $('[data-wh-to="' + d[0] + '"]').value;
        if (a && b && a < b) wh[d[0]] = [a, b];
      }
    });
    return { booking_enabled: !!form.elements.booking_enabled.checked, work_hours: wh,
      slot_minutes: Number(form.elements.slot_minutes.value) || 30,
      slot_capacity: Math.min(20, Math.max(1, Number(form.elements.slot_capacity.value) || 1)) };
  }
  var DEFAULT_WH = { '6': ['10:00', '18:00'], '0': ['10:00', '18:00'], '1': ['10:00', '18:00'], '2': ['10:00', '18:00'], '3': ['10:00', '18:00'], '4': ['10:00', '18:00'] };

  function fillForm(form, v) {
    BOT_FIELDS.forEach(function (k) { if (form.elements[k] && v[k] != null) form.elements[k].value = v[k]; });
    if (v.booking_enabled != null) setBooking(form, v);
  }
  function saveForm(form) {
    var row = { client_id: botClientId };
    BOT_FIELDS.forEach(function (k) { if (form.elements[k]) row[k] = form.elements[k].value.trim(); });
    var bk = readBooking(form);
    Object.keys(bk).forEach(function (k) { row[k] = bk[k]; });
    return sb.from('bot_configs').upsert(row, { onConflict: 'client_id' });
  }

  function setupBot(u) {
    if (botReady) return; botReady = true;
    botClientId = u.client_id;
    var form = $('[data-bot-form]');
    var types = $('[data-biz-types]');
    EXAMPLES.forEach(function (ex) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = ex.label; b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        if (simBusy) return;
        $$('button', types).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        fillForm(form, ex.v);
        $('[data-bot-saved]').textContent = 'عبّينالك مثال. غيّر المعلومات لمعلومات شغلك واحفظ.';
        saveForm(form).then(function (r) {
          if (r.error) { simMsg('ما زبط نحفظ المثال: ' + r.error.message); return; }
          newSession();
          var sim = $('[data-sim]'); if (sim && sim.scrollIntoView) sim.scrollIntoView({ behavior: 'smooth', block: 'start' });
          autoChat(0, isTrial ? 3 : 4, 0);
        });
      });
      types.appendChild(b);
    });
    sb.from('bot_configs').select('*').eq('client_id', u.client_id).maybeSingle().then(function (r) {
      var c = (r && r.data) || {};
      if (!c.business_name) c.business_name = u.name;
      BOT_FIELDS.forEach(function (k) { if (form.elements[k] && c[k] != null) form.elements[k].value = c[k]; });
      setBooking(form, c);
      setBotStatus(c.status || 'draft');
    });
    form.elements.booking_enabled.addEventListener('change', function () {
      buildWh();
      if (form.elements.booking_enabled.checked && !$$('[data-wh-on]:checked').length) setBooking(form, { booking_enabled: true, work_hours: DEFAULT_WH });
      $('[data-book-fields]').hidden = !form.elements.booking_enabled.checked;
    });
    if (isTrial) sb.rpc('use_sim', { p_count: false }).then(function (r) { if (r.data) setLeft(r.data.remaining); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      saveForm(form).then(function (r) {
        btn.disabled = false;
        $('[data-bot-saved]').textContent = r.error ? 'ما انحفظت: ' + r.error.message : 'انحفظت. جرّب البوت فوق عشان تشوف الرد الجديد.';
        if (!r.error) newSession();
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
      autoChat(0, isTrial ? 3 : 6);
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

  // ---- Leads the bot captured (bot_leads; Row Level Security shows only this client's) ----
  function loadLeads(cid) {
    sb.from('bot_leads').select('name,phone,request,channel,created_at').eq('client_id', cid)
      .order('created_at', { ascending: false }).limit(30).then(function (r) {
        var box = $('[data-leads]'); box.textContent = '';
        var rows = (r && r.data) || [];
        $('[data-leads-count]').textContent = rows.length ? 'آخر ' + num(rows.length) : '';
        if (!rows.length) {
          var e = document.createElement('li'); e.className = 'leads-empty';
          e.textContent = 'لسا ما في. أول ما زبون يعطي البوت اسمه أو رقمه، بيظهر هون.';
          box.appendChild(e); return;
        }
        rows.forEach(function (l) {
          var li = document.createElement('li');
          var top = document.createElement('div');
          var b = document.createElement('b'); b.textContent = l.name || 'بدون اسم'; top.appendChild(b);
          var t = document.createElement('span'); t.textContent = ' · ' + (l.channel || '') + ' · ' + fmtDate(l.created_at); top.appendChild(t);
          li.appendChild(top);
          if (l.request) { var q = document.createElement('p'); q.textContent = l.request; li.appendChild(q); }
          var ph = String(l.phone || '').replace(/\D/g, '');
          if (ph) { var a = document.createElement('a'); a.href = 'https://wa.me/' + ph; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'كلّمه على واتساب (' + ph + ')'; li.appendChild(a); }
          box.appendChild(li);
        });
      });
  }

  // ---- Appointments the bot booked ----
  function apptTime(d) {
    try { return new Date(d).toLocaleString('ar-JO', { timeZone: 'Asia/Amman', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return String(d); }
  }
  function loadAppts(cid) {
    sb.from('appointments').select('id,starts_at,name,phone,service,status').eq('client_id', cid).eq('status', 'booked')
      .gte('starts_at', new Date(Date.now() - 3600e3).toISOString()).order('starts_at', { ascending: true }).limit(50).then(function (r) {
        var box = $('[data-appts]'); box.textContent = '';
        var rows = (r && r.data) || [];
        $('[data-appts-count]').textContent = rows.length ? num(rows.length) + ' موعد' : '';
        if (!rows.length) { var e = document.createElement('li'); e.className = 'leads-empty'; e.textContent = 'ما في مواعيد جاية.'; box.appendChild(e); return; }
        rows.forEach(function (a) {
          var li = document.createElement('li');
          var top = document.createElement('div');
          var b = document.createElement('b'); b.textContent = apptTime(a.starts_at); top.appendChild(b);
          var t = document.createElement('span'); t.textContent = ' · ' + (a.name || 'بدون اسم') + (a.service ? ' · ' + a.service : ''); top.appendChild(t);
          var x = document.createElement('button'); x.type = 'button'; x.className = 'btn btn-ghost'; x.textContent = 'إلغاء';
          x.addEventListener('click', function () {
            if (!window.confirm('متأكد بدك تلغي هالموعد؟ الوقت برجع فاضي للحجز.')) return;
            sb.rpc('cancel_my_appointment', { p_id: a.id }).then(function () { loadAppts(cid); });
          });
          top.appendChild(x); li.appendChild(top);
          var ph = String(a.phone || '').replace(/\D/g, '');
          if (ph) { var l = document.createElement('a'); l.href = 'https://wa.me/' + ph; l.target = '_blank'; l.rel = 'noopener'; l.textContent = 'كلّمه على واتساب (' + ph + ')'; li.appendChild(l); }
          box.appendChild(li);
        });
      });
  }

  // ---- Account: team (Chatwoot agents), CRM integrations, Google Sheets ----
  var ACCOUNT_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-account';
  var accountReady = false;
  function acct(action, extra) {
    return sb.auth.getSession().then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token;
      if (!token) throw new Error('signin');
      var body = { token: token, action: action };
      Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
      return fetch(ACCOUNT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) { if (!res.ok) throw new Error(j.error || ('HTTP ' + res.status)); return j; });
    });
  }
  function renderTeam(agents) {
    var box = $('[data-team]'); box.textContent = '';
    if (!agents.length) { var e = document.createElement('li'); e.className = 'leads-empty'; e.textContent = 'لسا ما ضفت موظفين.'; box.appendChild(e); return; }
    agents.forEach(function (a) {
      var li = document.createElement('li');
      var b = document.createElement('b'); b.textContent = a.name; li.appendChild(b);
      var s = document.createElement('span');
      s.textContent = ' · ' + a.email + ' · ' + (a.role === 'administrator' ? 'مدير' : 'موظف') + (a.confirmed ? '' : ' · لسا ما فعّل حسابه');
      li.appendChild(s);
      if (a.role === 'agent') {
        var x = document.createElement('button'); x.type = 'button'; x.className = 'btn btn-ghost'; x.textContent = 'شيله';
        x.addEventListener('click', function () {
          if (!window.confirm('متأكد بدك تشيل ' + a.name + ' من فريقك؟')) return;
          acct('team_remove', { id: a.id }).then(function (j) { renderTeam(j.agents || []); }).catch(function () { $('[data-team-msg]').textContent = 'ما زبط. جرّب كمان شوي.'; });
        });
        li.appendChild(x);
      }
      box.appendChild(li);
    });
  }
  function teamError(e) {
    var m = { no_team_account: 'حساب فريقك بيتجهّز بعد أول دفعة. إذا ضل هيك، احكي معنا على واتساب.', email_taken: 'هالإيميل مستعمل بحساب ثاني.', 'bad input': 'تأكد من الاسم والإيميل.' };
    $('[data-team-msg]').textContent = m[e.message] || 'ما زبط. جرّب كمان شوي.';
  }
  function setupAccount() {
    if (accountReady) return; accountReady = true;
    acct('team_list').then(function (j) { renderTeam(j.agents || []); }).catch(teamError);
    $('[data-team-form]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, btn = f.querySelector('button'); btn.disabled = true;
      $('[data-team-msg]').textContent = '';
      acct('team_invite', { name: f.elements.name.value.trim(), email: f.elements.email.value.trim() }).then(function (j) {
        btn.disabled = false; f.reset(); renderTeam(j.agents || []);
        $('[data-team-msg]').textContent = 'تمام. بعتناله إيميل عشان يفعّل حسابه.';
      }).catch(function (err) { btn.disabled = false; teamError(err); });
    });

    var intForm = $('[data-int-form]');
    var INT = ['hubspot_token', 'odoo_url', 'odoo_db', 'odoo_login', 'odoo_key', 'webhook_url'];
    sb.from('client_integrations').select('*').maybeSingle().then(function (r) {
      var c = (r && r.data) || {};
      INT.forEach(function (k) { if (c[k]) intForm.elements[k].value = c[k]; });
    });
    intForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var row = { client_id: botClientId, updated_at: new Date().toISOString() };
      INT.forEach(function (k) { row[k] = intForm.elements[k].value.trim() || null; });
      if (row.webhook_url && !/^https:\/\//.test(row.webhook_url)) { $('[data-int-msg]').textContent = 'رابط الـWebhook لازم يبلّش بـ https://'; return; }
      if (row.odoo_url && !/^https:\/\//.test(row.odoo_url)) { $('[data-int-msg]').textContent = 'رابط Odoo لازم يبلّش بـ https://'; return; }
      sb.from('client_integrations').upsert(row, { onConflict: 'client_id' }).then(function (r) {
        $('[data-int-msg]').textContent = r.error ? 'ما انحفظت: ' + r.error.message : 'انحفظت. اكبس «جرّب الربط» عشان نبعت عميل تجربة.';
      });
    });
    $('[data-int-test]').addEventListener('click', function () {
      var msg = $('[data-int-msg]'); msg.textContent = 'عم نبعت عميل تجربة…';
      acct('int_test').then(function (j) {
        var ok = (j.pushed || []).map(function (x) { return { webhook: 'Webhook', hubspot: 'HubSpot', odoo: 'Odoo' }[x] || x; });
        var bad = Object.keys(j.errors || {});
        msg.textContent = (ok.length ? 'وصل عميل التجربة لـ: ' + ok.join('، ') + '. ' : '') +
          (bad.length ? 'ما زبط مع: ' + bad.join('، ') + ' (تأكد من المعلومات).' : '') +
          (!ok.length && !bad.length ? 'ما في أي تكامل محفوظ لسا.' : '');
      }).catch(function () { msg.textContent = 'ما قدرنا نجرّب هلأ. جرّب كمان شوي.'; });
    });

    $('[data-sheets]').addEventListener('click', function () {
      sb.rpc('my_export_token').then(function (r) {
        if (!r.data) return;
        var base = location.origin + '/api/leads-csv?k=' + r.data;
        $('[data-sheet-leads]').value = '=IMPORTDATA("' + base + '")';
        $('[data-sheet-appts]').value = '=IMPORTDATA("' + base + '&type=appointments")';
        $('[data-dl-leads]').href = base + '&download=1';
        $('[data-dl-appts]').href = base + '&type=appointments&download=1';
        $('[data-sheets-box]').hidden = false;
      });
    });
    $$('[data-sheet-leads],[data-sheet-appts]').forEach(function (i) { i.addEventListener('focus', function () { i.select(); }); });
  }

  // ---- WhatsApp: each client links their own number by scanning a QR code (Evolution API via n8n) ----
  var WA_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-wa';
  var waReady = false, waTimer = null;
  function waCall(action) {
    return sb.auth.getSession().then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token;
      if (!token) throw new Error('signin');
      return fetch(WA_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: token, action: action }) });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) { if (!res.ok) throw new Error(j.error || ('HTTP ' + res.status)); return j; });
    });
  }
  function waShow(j) {
    var badge = $('[data-wa-status]'), box = $('[data-wa-qr]'), msg = $('[data-wa-msg]'), btn = $('[data-wa-connect]');
    if (j.state === 'open') {
      badge.textContent = 'مربوط' + (j.number ? ' · ' + j.number : ''); badge.className = 'dash-badge is-wa';
      box.hidden = true; btn.textContent = 'اربط رقم ثاني';
      msg.textContent = 'واتساب مربوط. البوت بيرد على زباينك أول ما توافق عليه من فوق.';
      if (waTimer) { clearInterval(waTimer); waTimer = null; }
      return true;
    }
    badge.textContent = 'مش مربوط'; badge.className = 'dash-badge';
    if (j.qr) {
      $('[data-wa-img]').src = j.qr; box.hidden = false;
      msg.textContent = 'امسح الرمز خلال دقيقة. إذا انتهى، اكبس «اعرض رمز الربط» كمان مرة.';
    }
    return false;
  }
  function setupWa() {
    if (waReady) return; waReady = true;
    var btn = $('[data-wa-connect]');
    waCall('status').then(waShow).catch(function () {});
    btn.addEventListener('click', function () {
      btn.disabled = true; $('[data-wa-msg]').textContent = 'عم نجهّز رمز الربط…';
      waCall(btn.textContent === 'اربط رقم ثاني' ? 'reset' : 'connect').then(function (j) {
        btn.disabled = false;
        if (waShow(j)) return;
        var n = 0;
        if (waTimer) clearInterval(waTimer);
        waTimer = setInterval(function () {
          if (++n > 40) { clearInterval(waTimer); waTimer = null; return; }
          waCall('status').then(function (k) { if (k.state === 'open') waShow(k); }).catch(function () {});
        }, 4000);
      }).catch(function (e) {
        btn.disabled = false;
        $('[data-wa-msg]').textContent = e.message === 'subscribe_first' ? 'الربط بيتفعّل بعد الاشتراك.' : 'ما قدرنا نجهّز الرمز هلأ. جرّب كمان شوي.';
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
      return say('bot', j.reply || '…').then(function () {
        var L = j.lead;
        if (L && (L.name || L.phone || L.request)) {
          bubble('note lead', '📋 هون البوت سجّل عميل محتمل وبيبعتلك إياه على واتساب: ' + [L.name, L.phone, L.request].filter(Boolean).join(' · '));
        }
        var B = j.booking;
        if (B && B.slot) {
          bubble('note book', '📅 هون البوت بيحجز الموعد بجدولك وبيبعتلك إياه: ' + [B.slot, B.name, B.service].filter(Boolean).join(' · '));
        }
      });
    }).catch(function (e) {
      typing.remove(); simBusy = false;
      if (LIMIT_MSG[e.message] && isTrial) setLeft(0);
      simMsg(e.message === 'signin' ? 'سجّل دخولك من جديد.' : (LIMIT_MSG[e.message] || 'ما قدرنا نوصل للبوت هلأ. جرّب كمان شوي.'));
      throw e;
    });
  }

  function autoChat(turn, max, goal) {
    max = max || 6;
    if (turn >= max) { bubble('note', isTrial ? 'هيك بيرد على زباينك. جرّب إنت اسأله أي سؤال تحت، أو غيّر المعلومات.' : 'خلصت المحادثة التجريبية.'); return; }
    simBusy = true;
    var typing = bubble('customer typing', 'الزبون عم يكتب…');
    callSim({ role: 'customer', transcript: transcript, goal: goal }).then(function (j) {
      typing.remove(); simBusy = false;
      var msg = String(j.message || '').trim();
      if (!msg || msg.indexOf('[انتهت]') === 0) { bubble('note', 'الزبون خلّص المحادثة.'); return; }
      msg = msg.replace('[انتهت]', '').trim();
      return say('customer', msg).then(function () { return botReply(msg); }).then(function () {
        setTimeout(function () { autoChat(turn + 1, max, goal); }, 700);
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
