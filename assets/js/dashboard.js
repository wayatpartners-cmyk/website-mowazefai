// Client dashboard: sign in by email link, then show plan usage.
// The anon key is public by design; Row Level Security in Supabase limits every client to their own rows.
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var STATUS = { active: 'فعّال', trial: 'تجربة', paused: 'موقوف', cancelled: 'ملغي' };
  var fmtDate = function (d) {
    try { return new Date(d).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return String(d).slice(0, 10); }
  };
  var num = function (n) { return Number(n || 0).toLocaleString('en-US'); };

  function show(view) {
    var fromLogin = view === 'app' && document.body.classList.contains('is-auth');
    $$('[data-view]').forEach(function (el) { el.hidden = el.getAttribute('data-view') !== view; });
    if (fromLogin) window.scrollTo(0, 0);   // the sign-up form leaves a phone scrolled halfway down
    document.body.classList.toggle('is-auth', view === 'login');
    document.body.classList.toggle('app-mode', view === 'app');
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

  // Sign in / create account. Create: email + password, then one code by email to confirm the address.
  // Sign in: email + password. Forgot the password (or an old account without one): a code by email.
  // Google sign-in shows only once it is switched on in Supabase.
  var OTP_LEN = 8, authMode = 'signin', loginEmail = '', resendTimer = null, verifyType = 'email';
  var loginForm = $('form[data-login]');
  function loginMsg(t, isErr) {
    var m = $('[data-login-msg]'); m.hidden = !t; m.textContent = t || ''; m.classList.toggle('is-error', !!isErr);
  }
  function authStep(step) {
    $('[data-google-wrap]').classList.toggle('is-off', step !== 'email');   // not while typing the email code
    $$('[data-auth-step]').forEach(function (el) { el.hidden = el.getAttribute('data-auth-step') !== step; });
  }
  function setMode(mode) {
    authMode = mode;
    $$('[data-auth-tab]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-auth-tab') === mode ? 'true' : 'false'); });
    $('[data-auth-title]').textContent = mode === 'signup' ? 'أنشئ حسابك.' : 'أهلاً فيك من جديد.';
    $('[data-auth-sub]').textContent = mode === 'signup'
      ? 'جرّب بوت بيحكي عن شغلك إنت بأقل من دقيقة: 10 ردود ببلاش، بدون بطاقة.'
      : 'ادخل بإيميلك وكلمة السر.';
    loginForm.elements.password.setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
    $('[data-pass-hint]').hidden = mode !== 'signup';
    $('[data-auth-submit]').textContent = mode === 'signup' ? 'إنشاء الحساب' : 'تسجيل الدخول';
    $('[data-signin-only]').hidden = mode !== 'signin';
    $$('[data-signup-only]').forEach(function (el) { el.hidden = mode !== 'signup'; });
    authStep('email'); loginMsg('');
  }
  $$('[data-auth-tab]').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.getAttribute('data-auth-tab')); });
  });
  $('[data-eye]').addEventListener('click', function () {
    var p = loginForm.elements.password, show = p.type === 'password';
    p.type = show ? 'text' : 'password';
    this.setAttribute('aria-label', show ? 'خبّي كلمة السر' : 'اعرض كلمة السر');
    this.setAttribute('aria-pressed', show ? 'true' : 'false');
  });
  // The code boxes: typing moves on, backspace moves back, pasting fills them all.
  var otpBox = $('[data-otp]');
  for (var oi = 0; oi < OTP_LEN; oi++) {
    var bx = document.createElement('input');
    bx.type = 'text'; bx.inputMode = 'numeric'; bx.maxLength = OTP_LEN; bx.autocomplete = oi === 0 ? 'one-time-code' : 'off';
    bx.setAttribute('aria-label', 'الرقم ' + (oi + 1));
    otpBox.appendChild(bx);
  }
  var boxes = $$('input', otpBox);
  function otpValue() { return boxes.map(function (b) { return b.value; }).join(''); }
  function fillOtp(digits, from) {
    digits = String(digits).replace(/\D/g, '');
    for (var i = 0; i < digits.length && from + i < OTP_LEN; i++) boxes[from + i].value = digits[i];
    var next = Math.min(from + digits.length, OTP_LEN - 1); boxes[next].focus();
    if (otpValue().length === OTP_LEN) $('form[data-code]').requestSubmit();
  }
  boxes.forEach(function (b, i) {
    b.addEventListener('input', function () {
      var v = b.value.replace(/\D/g, ''); b.value = '';
      if (v) fillOtp(v, i);
    });
    b.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace' && !b.value && i > 0) { boxes[i - 1].value = ''; boxes[i - 1].focus(); e.preventDefault(); }
      if (e.key === 'ArrowLeft' && i < OTP_LEN - 1) boxes[i + 1].focus();
      if (e.key === 'ArrowRight' && i > 0) boxes[i - 1].focus();
    });
    b.addEventListener('paste', function (e) {
      var t = (e.clipboardData || window.clipboardData).getData('text'); e.preventDefault(); fillOtp(t, 0);
    });
  });
  function cooldown() {
    var r = $('[data-resend]'), n = 60; r.disabled = true;
    if (resendTimer) clearInterval(resendTimer);
    r.textContent = 'ابعت الرمز كمان مرة (' + n + ')';
    resendTimer = setInterval(function () {
      if (--n <= 0) { clearInterval(resendTimer); resendTimer = null; r.disabled = false; r.textContent = 'ابعت الرمز كمان مرة'; return; }
      r.textContent = 'ابعت الرمز كمان مرة (' + n + ')';
    }, 1000);
  }
  function codeStep(email, type, note) {
    loginEmail = email; verifyType = type;
    $('[data-auth-email]').textContent = email;
    var gm = $('[data-gmail]'); if (gm) gm.hidden = !/@(gmail|googlemail)\.com$/i.test(email);
    $('[data-code-title]').textContent = type === 'signup' ? 'أكّد إيميلك.' : 'اكتب رمز التحقق.';
    boxes.forEach(function (b) { b.value = ''; });
    authStep('code'); loginMsg(note || ''); cooldown();
    setTimeout(function () { boxes[0].focus(); }, 30);
  }
  function rateMsg(m) { return /rate|seconds|security/i.test(m) ? 'استنى دقيقة قبل ما تطلب رمز جديد، واستعمل آخر إيميل وصلك.' : ''; }
  // A code to sign in without the password (forgot it, or an account made before passwords).
  // pass: what the person typed for an account that already exists. Saved only after the code proves the email is theirs.
  var pendingPass = '';
  function sendCode(email, note, pass) {
    pendingPass = pass || '';
    return sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + '/dashboard' } }).then(function (r) {
      if (r.error) {
        var m = r.error.message || '';
        if (/signups? not allowed|not found/i.test(m)) {
          setMode('signup'); loginForm.elements.email.value = email;
          loginMsg('ما لقينا حساب بهالإيميل. اختار كلمة سر واكبس «إنشاء الحساب».', true);
        } else loginMsg(rateMsg(m) || 'ما زبط نبعت الرمز: ' + m, true);
        return false;
      }
      codeStep(email, 'email', note || 'بعتنالك رمز دخول. بعد ما تدخل، بتقدر تعمل كلمة سر جديدة من لوحتك.');
      try { sessionStorage.setItem('mz_set_pass', '1'); } catch (e) {}
      return true;
    });
  }
  function resendSignup(email) {
    return sb.auth.resend({ type: 'signup', email: email, options: { emailRedirectTo: location.origin + '/dashboard' } }).then(function (r) {
      if (r.error) { loginMsg(rateMsg(r.error.message || '') || 'ما زبط نبعت الرمز: ' + r.error.message, true); return false; }
      return true;
    });
  }
  function readEmail() {
    var email = loginForm.elements.email.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { loginMsg('اكتب إيميل صحيح.', true); loginForm.elements.email.focus(); return ''; }
    return email;
  }
  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = readEmail(); if (!email) return;
    var pass = loginForm.elements.password.value;
    if (pass.length < (authMode === 'signup' ? 8 : 6)) {
      loginMsg(authMode === 'signup' ? 'كلمة السر لازم تكون 8 أحرف أو أكثر.' : 'اكتب كلمة السر.', true);
      loginForm.elements.password.focus(); return;
    }
    var phone = '';
    if (authMode === 'signup' && loginForm.elements.phone) {
      phone = String(loginForm.elements.phone.value || '').replace(/[^\d+]/g, '');
      if (phone.replace(/\D/g, '').length < 9) { loginMsg('اكتب رقم واتساب صحيح، مثلاً 0791234567. عليه بنبعتلك رابط التجربة.', true); loginForm.elements.phone.focus(); return; }
      // Kept for checkPhone() too, so the number is saved even if the account already exists.
      try { var ob0 = JSON.parse(localStorage.getItem('mz_onboard') || 'null') || {}; ob0.phone = phone; ob0.email = ob0.email || email; ob0.ts = ob0.ts || Date.now(); localStorage.setItem('mz_onboard', JSON.stringify(ob0)); } catch (e) {}
    }
    // Consent to follow-up email/WhatsApp: only when the person ticks the box (never pre-ticked).
    var consent = !!(authMode === 'signup' && loginForm.elements.consent && loginForm.elements.consent.checked);
    var btn = $('[data-auth-submit]'); btn.disabled = true; loginMsg('');
    if (authMode === 'signup') {
      // The phone also rides in the user's metadata: the database saves it on the client row at sign-up,
      // even when the email is confirmed on another device.
      sb.auth.signUp({ email: email, password: pass, options: { emailRedirectTo: location.origin + '/dashboard', data: { phone: phone, marketing_consent: consent } } }).then(function (r) {
        btn.disabled = false;
        var m = (r.error && r.error.message) || '';
        var exists = /already|registered/i.test(m) || (!r.error && r.data && r.data.user && Array.isArray(r.data.user.identities) && !r.data.user.identities.length);
        if (exists) {
          // Never a dead end: same password → straight in; otherwise a code by email lets them in.
          btn.disabled = true; loginMsg('هالإيميل إله حساب عنا، عم ندخّلك…');
          sb.auth.signInWithPassword({ email: email, password: pass }).then(function (s) {
            if (!s.error) { btn.disabled = false; return; }
            return sendCode(email, 'هالإيميل إله حساب من قبل 👌 بعتنالك رمز، اكتبه وبتدخل فوراً. وكلمة السر اللي كتبتها هلأ بتصير كلمة سرك.', pass)
              .then(function () { btn.disabled = false; });
          }, function () { btn.disabled = false; loginMsg('ما قدرنا نوصل. تأكد من الإنترنت وجرّب كمان مرة.', true); });
          return;
        }
        if (r.error) {
          loginMsg(/password/i.test(m) ? 'كلمة السر ضعيفة. اختار كلمة أطول فيها أحرف وأرقام.' : (rateMsg(m) || 'ما زبط نعمل الحساب: ' + m), true); return;
        }
        ga('sign_up', { method: 'email' });
        if (r.data && r.data.session) return;   // no confirmation needed: signed in already
        codeStep(email, 'signup', 'بعتنالك رمز على إيميلك عشان نتأكد إنه إلك. هاد بس أول مرة، بعدها بتدخل بكلمة السر.');
      });
    } else {
      sb.auth.signInWithPassword({ email: email, password: pass }).then(function (r) {
        btn.disabled = false;
        if (!r.error) return;
        var m = r.error.message || '';
        if (/not confirmed/i.test(m)) {
          resendSignup(email).then(function (ok) { if (ok) codeStep(email, 'signup', 'إيميلك لسا مش مأكّد. بعتنالك رمز، اكتبه هون.'); });
        } else if (/invalid/i.test(m)) {
          loginMsg('الإيميل أو كلمة السر غلط. إذا نسيتها، أو حسابك قديم وما إله كلمة سر، اكبس «نسيت كلمة السر؟».', true);
        } else loginMsg(rateMsg(m) || 'ما زبط الدخول: ' + m, true);
      });
    }
  });
  $('[data-otp-login]').addEventListener('click', function () {
    var email = readEmail(); if (email) sendCode(email);
  });
  $('[data-resend]').addEventListener('click', function () {
    if (!loginEmail) return;
    (verifyType === 'signup' ? resendSignup(loginEmail) : sendCode(loginEmail, '', pendingPass)).then(function (ok) {
      if (ok) { cooldown(); loginMsg('بعتنالك رمز جديد. استعمل هاد بس.'); }
    });
  });
  $('[data-change-email]').addEventListener('click', function () { authStep('email'); loginMsg(''); loginForm.elements.email.focus(); });
  $('form[data-code]').addEventListener('submit', function (e) {
    e.preventDefault();
    var code = otpValue();
    if (code.length < OTP_LEN) { loginMsg('اكتب الرمز كامل (' + OTP_LEN + ' أرقام).', true); return; }
    var btn = e.target.querySelector('button'); btn.disabled = true; loginMsg('');
    sb.auth.verifyOtp({ email: loginEmail, token: code, type: verifyType }).then(function (r) {
      btn.disabled = false;
      if (r.error) {
        loginMsg('الرمز غلط أو انتهى. تأكد إنه من آخر إيميل وصلك، أو اطلب رمز جديد.', true);
        boxes.forEach(function (b) { b.value = ''; }); boxes[0].focus();
        return;
      }
      if (pendingPass && verifyType === 'email') {
        var np = pendingPass; pendingPass = '';
        sb.auth.updateUser({ password: np }).then(function (u) {
          if (u.error) return;   // the password box on the dashboard stays open for them
          try { sessionStorage.removeItem('mz_set_pass'); } catch (x) {}
          $('[data-pass-box]').hidden = true;
        });
      }
    });
  });
  // Google: only when the provider is switched on in Supabase.
  fetch(cfg.url + '/auth/v1/settings', { headers: { apikey: cfg.anonKey } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (j && j.external && j.external.google) $('[data-google-wrap]').hidden = false;
  }).catch(function () {});
  function googleIn() {
    ga('login_google');
    sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/dashboard' } }).then(function (r) {
      if (r && r.error) loginMsg('ما زبط الدخول بـGoogle هلأ. ادخل بالإيميل.', true);
    });
  }
  $('[data-google]').addEventListener('click', googleIn);
  // Password from the dashboard: for accounts made before passwords, or to change it.
  $('form[data-pass-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var p = e.target.elements.password.value, msg = $('[data-pass-msg]');
    if (p.length < 8) { msg.textContent = 'كلمة السر لازم تكون 8 أحرف أو أكثر.'; return; }
    var btn = e.target.querySelector('button'); btn.disabled = true;
    sb.auth.updateUser({ password: p }).then(function (r) {
      btn.disabled = false;
      if (r.error) {
        var m = r.error.message || '';
        msg.textContent = /different/i.test(m) ? 'هاي نفس كلمة السر القديمة.' : /reauth|recent/i.test(m) ? 'لأمانك، اطلع وادخل برمز على الإيميل، وبعدين غيّرها.' : 'ما زبط نحفظها: ' + m;
        return;
      }
      e.target.reset(); msg.textContent = 'انحفظت. المرة الجاية ادخل بإيميلك وكلمة السر.';
      try { sessionStorage.removeItem('mz_set_pass'); } catch (x) {}
      setTimeout(function () { $('[data-pass-box]').hidden = true; }, 2500);
    });
  });
  try { if (sessionStorage.getItem('mz_set_pass')) { $('[data-pass-box]').hidden = false; $('[data-pass-box]').open = true; } } catch (e) {}

  $$('[data-signout]').forEach(function (b) {
    b.addEventListener('click', function () { sb.auth.signOut().then(function () { show('login'); }); });
  });

  // ---- Layout: trial = 3 steps (try → biz → launch); paid = 4 tabs (setup, bot, inbox, account) ----
  // The chat comes before the questions: in the 30 days to 28 Dec 2026, 43 of 74 sign-ups never sent the bot one message.
  var PANES_TRIAL = ['try', 'biz', 'launch'], PANES_PAID = ['overview', 'bot', 'connect', 'inbox', 'leads', 'account'], curPane = '';
  var PANE_TITLES = { overview: 'نظرة عامة', bot: 'البوت', connect: 'الربط', inbox: 'المحادثات', leads: 'العملاء المحتملين', account: 'الحساب والباقة',
    'try': '1 · جرّب البوت', biz: '2 · علّمه شغلك', launch: '3 · شغّله' };
  function goPane(p, noScroll) {
    var list = isTrial ? PANES_TRIAL : PANES_PAID;
    if (list.indexOf(p) < 0) p = list[0];
    curPane = p;
    $$('[data-pane]').forEach(function (el) { el.classList.toggle('pane-off', el.getAttribute('data-pane').split(' ').indexOf(p) < 0); });
    $$('[data-nav-paid] [data-go], [data-nav-trial] [data-go]').forEach(function (b) {
      b.setAttribute('aria-current', b.getAttribute('data-go') === p ? 'page' : 'false');
    });
    var tt = $('[data-pane-title]'); if (tt) tt.textContent = PANE_TITLES[p] || '';
    if (isTrial) {
      var at = list.indexOf(p);
      $$('[data-nav-trial] button').forEach(function (b) { b.classList.toggle('is-done', list.indexOf(b.getAttribute('data-go')) < at); });
      paintExample();
      if (p === 'launch') { var c = $('[data-trial-cta]'); if (c) c.hidden = false; paintLaunch(); }
    }
    try { history.replaceState(null, '', location.pathname + '#' + p); } catch (e) {}
    if (!noScroll) { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); } }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-go]');
    if (b) { e.preventDefault(); goPane(b.getAttribute('data-go')); }
  });
  // Launch step: the bot itself answers what worries the client. Prepared answers, no tokens.
  function paintLaunch() {
    var f = $('[data-bot-form]'), n = f ? f.elements.business_name.value.trim() : '', b = $('[data-lc-biz]');
    if (b) b.textContent = n && exampleFields(f).indexOf('business_name') < 0 ? ' عند ' + n : '';
  }
  (function () {
    var chat = $('[data-lc-chat]'), box = $('[data-lc-chips]'), busy = false, asked = 0; if (!chat) return;
    function add(cls, text) { var p = document.createElement('p'); p.className = cls; p.textContent = text; chat.appendChild(p); chat.scrollTop = chat.scrollHeight; return p; }
    $$('[data-fear]', box).forEach(function (c) {
      c.addEventListener('click', function () {
        if (busy) return; busy = true;
        add('c', c.getAttribute('data-fear')); ga('launch_fear', { fear: c.getAttribute('data-fear') });
        var t = add('b is-typing', '•••');
        setTimeout(function () {
          t.remove(); add('b', c.getAttribute('data-answer')); c.classList.add('is-used'); busy = false;
          if (++asked === 2) setTimeout(function () { add('b', 'ارتحت؟ يلا نبلّش 🚀'); }, 900);
        }, 750);
      });
    });
  })();
  // Show the simulator: its own step for trial clients, the bot tab for paid ones.
  function showSim() {
    if (isTrial) { goPane('try'); return; }
    goPane('bot', true);
    var sim = $('[data-sim]'); if (sim && sim.scrollIntoView) sim.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // Setup checklist for paid clients: connect a channel → approve the bot → live.
  var setupState = { wa: false, meta: false, bot: 'draft' };
  function paintSetup() {
    var list = $('[data-setup]'); if (!list) return;
    var connected = setupState.wa || setupState.meta, approved = setupState.bot === 'approved' || setupState.bot === 'live';
    var done = { paid: true, connect: connected, approve: approved, live: connected && approved };
    var now = !connected ? 'connect' : !approved ? 'approve' : '';
    $$('li', list).forEach(function (li) {
      var k = li.getAttribute('data-st');
      li.classList.toggle('is-done', !!done[k]); li.classList.toggle('is-now', k === now);
    });
    var t = $('[data-st-connect]');
    if (t) t.textContent = setupState.wa ? 'واتساب مربوط ✓' : setupState.meta ? 'ماسنجر وإنستغرام مربوطين ✓' : 'امسح رمز الواتساب تحت، أو ابعتلنا طلب ربط صفحاتك.';
    var ga = $('[data-go-approve]'); if (ga) ga.hidden = approved;
    var live = connected && approved;
    var card = $('[data-setup-card]'); if (card) card.classList.toggle('is-live', live);
    var pill = $('[data-bot-pill]');
    if (pill && !isTrial) {
      pill.textContent = live ? 'البوت شغّال' : !approved ? 'بحاجة موافقتك' : 'اربط واتساب أو صفحاتك';
      pill.className = 'app-pill ' + (live ? 'is-ok' : 'is-warn');
    }
    var kb = $('[data-k-bot]'), kbs = $('[data-k-bot-sub]');
    if (kb) { kb.textContent = live ? 'شغّال' : !approved ? 'مسودة' : 'جاهز'; kb.className = 'kpi-status ' + (live ? 'is-ok' : 'is-warn'); }
    if (kbs) kbs.textContent = live ? 'بيرد 24 ساعة' : !approved ? 'بحاجة موافقتك' : 'اربط قناة عشان يرد';
    var hs = $('[data-hello-sub]');
    if (hs && !isTrial) hs.textContent = live ? 'هاد اللي عمله موظفك الذكي هالشهر.' : 'كم خطوة وبوتك بيبلّش يرد على زباينك.';
  }
  (function () {
    var ga = $('[data-go-approve]');
    if (ga) ga.addEventListener('click', function () {
      goPane('bot', true);
      var b = $('[data-bot-approve]'); if (b && b.scrollIntoView) { b.scrollIntoView({ behavior: 'smooth', block: 'center' }); b.classList.add('is-pulse'); }
    });
  })();
  // Business info: quick questions (quick-setup.js) for new clients, all fields in one view for editing.
  // Both write to the same form, so saving is unchanged.
  var quick = null;
  function setupWizard(form) {
    if (quick || !window.mzQuick) return;
    setupProducts(form);
    quick = window.mzQuick({
      products: function () { return products; },
      // Watch a ready-made example; the client's own answers are not touched.
      example: function (key) { newSession(); showSim(); demoKey = key; playDemo(key); },
      form: form, root: $('[data-quick]'), clientId: botClientId,
      clean: function () { clearExample(form); },
      save: function () { demoKey = ''; return saveForm(form); },
      setBooking: function (on, wh) { setBooking(form, { booking_enabled: on, work_hours: wh || (on && !$$('[data-wh-on]:checked').length ? DEFAULT_WH : null) }); },
      showAll: function () { showFields(); },
      finish: function () { ga('quick_setup_done'); newSession(); showSim(); autoChat(0, isTrial ? 1 : 2, 0); }
    });
    // Trial clients: the questions come first, the ready-made examples after them.
    var ex = document.getElementById('bot');
    if (isTrial && ex && ex.parentNode === form.parentNode) { ex.parentNode.insertBefore(form, ex); ex.parentNode.insertBefore($('[data-train-home]'), form); }
    $('[data-quick-open]').addEventListener('click', function () { showQuick(true); });
  }
  // Review: what the bot learned, what is missing, how it should reply (train-review.js).
  var review = null;
  function openReview(note, step) {
    var form = $('[data-bot-form]'), root = $('[data-review]');
    if (!review && window.mzReview) review = window.mzReview({
      form: form, root: root, readStyle: readStyle, products: products,
      save: function () { demoKey = ''; return saveForm(form); },
      onClose: function () { pickSetupView(form); },
      finish: function () { ga('review_done'); newSession(); showSim(); autoChat(0, isTrial ? 1 : 2, 0); }
    });
    if (!review) { newSession(); showSim(); return; }
    clearExample(form); goPane(isTrial ? 'biz' : 'bot', true); review.open(note, step);
  }
  $$('[data-open-review]').forEach(function (b) { b.addEventListener('click', function () { openReview('', 3); }); });
  // Chat screenshots → how the owner replies. Same reader as the business files, asked for style only.
  var STYLE_ASK = 'هاي سكرين شوتات من محادثات بين صاحب الشغل وزباينه. صاحب الشغل هو صاحب الموبايل: فقاعاته الخضرا أو الزرقا، والزبون فقاعاته البيضا أو الرمادية. المطلوب أسلوب صاحب الشغل بالرد، مش معلومات الشغل. ' +
    'بخانة rules اكتب سطر يبدأ بـ «أسلوب صاحب الشغل:» فيه وصف قصير لأسلوبه: الترحيب، الكلمات اللي بيكررها، الإيموجي، وطول الرد. وبعده لحد 5 أسطر، كل سطر يبدأ بـ «مثال من ردودي:» وفيه رد حقيقي منه بالحرف. بدون أسماء زباين ولا أرقام تلفونات ولا عناوين.';
  function readStyle(files) {
    var imgs = [];
    return files.filter(function (f) { return /^image\//.test(f.type); }).slice(0, 4).reduce(function (p, f) {
      return p.then(function () { return imgB64(f); }).then(function (d) { imgs.push({ type: 'image/jpeg', data: d }); }, function () {});
    }, Promise.resolve()).then(function () {
      if (!imgs.length) throw new Error('ما قدرنا نفتح الصورة. جرّب سكرين شوت ثاني.');
      return sb.auth.getSession();
    }).then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token; if (!token) throw new Error('سجّل دخول من جديد وجرّب.');
      return fetch(READ_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: token, text: STYLE_ASK, images: imgs }) })
        .catch(function () { throw new Error('ما قدرنا نوصل. تأكد من الإنترنت وجرّب.'); });
    }).then(function (res) { return res.json().catch(function () { return {}; }); }).then(function (j) {
      if (j.error === 'slow down') throw new Error('رفعت صور كثير هالساعة. جرّب كمان شوي.');
      var out = String((j.draft && j.draft.rules) || '').split('\n').map(function (l) { return l.trim(); })
        .filter(function (l) { return (l.indexOf('أسلوب صاحب الشغل:') === 0 || l.indexOf('مثال من ردودي:') === 0) && !/[\d٠-٩][\d٠-٩ -]{7,}/.test(l); })
        .filter(function (l) { return l.indexOf('مثال') !== 0 || !/[\d٠-٩]/.test(l); }).slice(0, 6);   // no prices in examples: they go out of date
      if (!out.length) throw new Error('ما لقينا ردود واضحة إلك بالصورة. جرّب سكرين شوت فيه أكثر من رد منك.');
      ga('style_learned');
      return out;
    });
  }
  function showFields() { document.documentElement.classList.remove('mz-quick'); $('[data-form-title]').textContent = 'معلومات شغلك'; if (quick) quick.close(); $('[data-fields]').hidden = false; }
  function showQuick(focus) { if (!quick) { showFields(); return; } document.documentElement.classList.add('mz-quick'); $('[data-form-title]').textContent = 'خلّينا نجهّز بوتك 🤖'; $('[data-fields]').hidden = true; quick.open(pickedExample || (autoEx ? '' : demoKey), focus); }
  // After the saved info loads: real info → all fields; empty or still an example → questions.
  function pickSetupView(form) { if (hasRealInfo(form)) showFields(); else showQuick(false); }

  // A new trial opens on a working chat: the bot of a ready-made example, with questions to tap. The example is saved
  // only when the first message is sent, so somebody who signs up and leaves is not recorded as that kind of business.
  // pendingEx: the example to save with the first message. savedEx: the example the bot is answering from now.
  // autoEx: we chose that example, not them, so the questions still ask what their business is.
  var pendingEx = '', savedEx = '', autoEx = false, AUTO_KEY = 'mz_ex_auto';
  var TRY_ASKS = {
    store: ['قديش فستان السهرة؟', 'بتوصلوا لإربد؟ وقديش؟', 'غالي، في خصم؟'],
    clinic: ['قديش التبييض؟ وبيوجع؟', 'فاتحين يوم الجمعة؟', 'ضرسي بوجعني، بدي موعد'],
    restaurant: ['شو عندكم فطور لـ4 أشخاص؟', 'بتوصلوا؟ وقديش؟', 'لأي ساعة فاتحين؟'],
    salon: ['قديش الصبغة؟', 'بدي موعد الخميس', 'البروتين غالي، بيستاهل؟'],
    realestate: ['بدور على شقة إيجار بخلدا', 'قديش عمولتكم؟', 'في شقق مفروشة؟'],
    travel: ['قديش العقبة لعيلة من 4؟', 'السعر شامل الفطور؟', 'كيف بحجز؟'],
    training: ['قديش دورة الإنجليزي؟', 'في شهادة؟', 'بقدر أدفع على دفعات؟']
  };
  function exampleOf(v) { var x = EXAMPLES.filter(function (e) { return e.v.business_name === v.business_name && e.v.services === v.services; })[0]; return x ? x.key : ''; }
  function paintExample() {
    var key = isTrial ? pendingEx || savedEx : '', ex = EXAMPLES.filter(function (e) { return e.key === key; })[0];
    $('[data-sim]').classList.toggle('is-example', !!ex);
    $('[data-try-first]').hidden = !ex;
    if (ex) $('[data-try-biz]').textContent = ex.v.business_name;
    $$('[data-try-example]').forEach(function (b) { b.hidden = !ex; });
    $$('[data-try-own]').forEach(function (b) { b.hidden = !!ex; });
    [['biz', !!savedEx], ['launch', !savedEx]].forEach(function (x) {
      $$('[data-nav-trial] [data-go="' + x[0] + '"]').forEach(function (b) { b.classList.toggle('is-ready', isTrial && setLeft.used > 0 && x[1]); });
    });
    var box = $('[data-try-chips]'); box.hidden = !ex;
    if (!ex || box.getAttribute('data-for') === key) return;
    box.setAttribute('data-for', key); box.textContent = '';
    TRY_ASKS[key].forEach(function (q) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = q;
      b.addEventListener('click', function () { if (demoActive) newSession(); if (simBusy) return; sendToBot(q); this.remove(); });
      box.appendChild(b);
    });
  }
  function ensureExample() {
    var form = $('[data-bot-form]'), key = pendingEx; pendingEx = '';
    if (!key || hasRealInfo(form)) { paintExample(); return Promise.resolve(); }
    fillForm(form, EXAMPLES.filter(function (e) { return e.key === key; })[0].v);
    autoEx = pickedExample !== key;
    try { if (autoEx) localStorage.setItem(AUTO_KEY, key); else localStorage.removeItem(AUTO_KEY); } catch (e) {}
    return saveForm(form).then(function (r) { if (r.error) { pendingEx = key; throw r.error; } demoKey = key; });
  }
  // One message from the person trying the bot. They play the customer.
  function sendToBot(text) {
    if (!text || simBusy) return;
    simBusy = true; simMsg('');
    say('customer', text);
    var hold = pendingEx ? bubble('bot typing', 'عم يكتب…') : null;
    ensureExample().then(function () { if (hold) hold.remove(); return botReply(text).then(paintExample, function () {}); },
      function () { if (hold) hold.remove(); simBusy = false; simMsg('ما قدرنا نوصل للبوت هلأ. جرّب كمان شوي.'); });
  }

  // The ready-made examples hold made-up prices and addresses. These keep them out of a real bot.
  var pickedExample = '', EX_LABELS = { business_name: 'اسم الشغل', about: 'عن الشغل', services: 'الخدمات', prices: 'الأسعار', hours: 'الدوام', location: 'العنوان', booking: 'طريقة الطلب', faq: 'الأسئلة المتكررة' };
  function exampleFields(form) {
    return Object.keys(EX_LABELS).filter(function (k) {
      var v = form.elements[k].value.trim();
      return v && EXAMPLES.some(function (x) { return x.v[k] === v; });
    });
  }
  function hasRealInfo(form) {
    var ex = exampleFields(form);
    return ['services', 'prices', 'hours', 'location', 'faq', 'about'].some(function (k) { return form.elements[k].value.trim() && ex.indexOf(k) < 0; });
  }
  function clearExample(form) {
    var ex = exampleFields(form); if (!ex.length) return;
    var src = EXAMPLES.filter(function (x) { return ex.some(function (k) { return x.v[k] === form.elements[k].value.trim(); }); })[0];
    ex.forEach(function (k) { form.elements[k].value = ''; });
    ['business_type', 'city', 'rules', 'handoff_contact'].forEach(function (k) { if (src.v[k] && form.elements[k].value.trim() === src.v[k]) form.elements[k].value = ''; });
    if (src.v.booking_enabled) setBooking(form, { booking_enabled: false });
  }

  function countLeads(cid) {
    var since = new Date(Date.now() - 30 * 864e5).toISOString();
    sb.from('bot_leads').select('id', { count: 'exact', head: true }).eq('client_id', cid).gte('created_at', since).then(function (r) {
      var el = $('[data-k-leads]'); if (el && r && typeof r.count === 'number') el.textContent = num(r.count);
    });
  }
  (function () { var t = $('[data-top-try]'); if (t) t.addEventListener('click', function () { showSim(); }); })();

  function render(u, days) {
    var used = Number(u.conv_used || 0), limit = Number(u.conv_limit || 0);
    var pct = limit > 0 ? Math.min(100, Math.round(used / limit * 100)) : 0;
    var trial = u.status === 'trial';
    try { if (u.client_key) localStorage.setItem('mz_client_key', u.client_key); } catch (e) {}
    try { localStorage.setItem('mz_has_account', '1'); } catch (e) {}
    isTrial = trial;
    $$('[data-trial]').forEach(function (el) { el.hidden = !trial; });
    $$('[data-paid-only]').forEach(function (el) { el.hidden = trial; });
    $$('[data-email]').forEach(function (el) { el.textContent = userEmail; });
    if (trial) $('[data-bot-approve]').hidden = true;
    $('[data-name]').textContent = u.name;
    userName = u.name || '';
    $('[data-plan]').textContent = trial ? 'تجربة مجانية' : 'باقة ' + (u.plan_name || u.plan || '');
    $$('[data-used]').forEach(function (el) { el.textContent = num(used); });
    $$('[data-limit]').forEach(function (el) { el.textContent = limit > 0 ? num(limit) : 'بدون حد'; });
    $$('[data-bar]').forEach(function (bar) {
      bar.setAttribute('aria-valuemax', String(limit || 0));
      bar.setAttribute('aria-valuenow', String(used));
      bar.classList.toggle('is-warn', pct >= 80);
    });
    $$('[data-bar-fill]').forEach(function (el) { el.style.width = pct + '%'; });
    var pn = $('[data-plan-name]'); if (pn) pn.textContent = 'باقة ' + (u.plan_name || u.plan || '');
    var rs = $('[data-renew-short]'); if (rs) rs.textContent = u.period_end ? 'بتتجدد ' + fmtDate(u.period_end) : '';
    var kc = $('[data-k-convs]'); if (kc) kc.textContent = num(used);
    var kcs = $('[data-k-convs-sub]'); if (kcs) kcs.textContent = limit > 0 ? 'من ' + num(limit) : '';
    var kl = $('[data-k-left]'); if (kl) kl.textContent = limit > 0 ? num(Math.max(0, limit - used)) : '∞';
    var hs = $('[data-hello-sub]'); if (hs && trial) hs.textContent = 'علّم البوت شغلك، وبيصير يجاوب من معلوماتك إنت.';
    var tp = $('[data-bot-pill]'); if (tp && trial) { tp.textContent = 'تجربة مجانية'; tp.className = 'app-pill is-trial'; }
    var tt = $('[data-top-try]'); if (tt) tt.hidden = trial;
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
    $$('[data-nav-paid]').forEach(function (el) { el.hidden = trial; });
    $$('[data-nav-trial]').forEach(function (el) { el.hidden = !trial; });
    var want = (location.hash || '').replace('#', '');
    if (want === 'bot' && trial) want = 'biz';
    if (want === 'setup') want = 'overview';
    goPane((trial ? PANES_TRIAL : PANES_PAID).indexOf(want) >= 0 ? want : '', true);
    setupBot(u);
    setupWizard($('[data-bot-form]'));
    paintSetup();
    loadFeatures().then(function () {
      setupKb(); applyFollowLock(); setupSimAgents();
      if (!trial) { setupReports(); setupAgents(); setupWidget(); }
    });
    if (!trial) { loadLeads(u.client_id); loadAppts(u.client_id); setupAccount(); setupThreads(); countLeads(u.client_id); }
    if (!trial) { setupWa(); setupMeta(u.client_id); paintLiveTrial(u.client_id); }
  }

  // 7 free days on the client's own number: how long is left and how to keep the bot on.
  function paintLiveTrial(cid) {
    sb.from('clients').select('status,trial_ends_at,whop_membership_id').eq('id', cid).maybeSingle().then(function (r) {
      var c = r && r.data, box = $('[data-live-trial]');
      if (!c || !box || !c.trial_ends_at || c.whop_membership_id) return;
      var over = c.status !== 'active', n = Math.max(1, Math.ceil((new Date(c.trial_ends_at).getTime() - Date.now()) / 864e5));
      $('[data-lt-title]').textContent = over ? 'خلصت الـ7 أيام، والبوت وقف يرد' : 'تجربتك المجانية: ' + (n === 1 ? 'ضايل يوم واحد' : n === 2 ? 'ضايل يومين' : 'ضايل ' + n + ' أيام');
      $('[data-lt-text]').textContent = over
        ? 'معلوماتك محفوظة. اشترك، والبوت بيرجع يرد على زباينك على نفس الرقم.'
        : 'اربط رقمك، جرّب البوت، ووافق عليه. بتخلص التجربة ' + fmtDate(c.trial_ends_at) + '، وإذا ما اشتركت البوت بيوقف وما بتدفع إشي.';
      box.hidden = false;
      var st = $('[data-st="paid"]');
      if (st) { $('b', st).textContent = over ? 'خلصت تجربتك المجانية' : 'تجربتك المجانية شغّالة'; $('span', st).textContent = over ? 'اشترك عشان البوت يرجع يرد.' : '7 أيام ببلاش، بدون دفع.'; st.classList.toggle('is-done', !over); }
      ['[data-renew]', '[data-renew-short]'].forEach(function (s) { var el = $(s); if (el) el.textContent = ''; });
    });
  }

  // GA4 funnel events (site.js loads gtag when GA_ID is set; silent otherwise).
  function ga(name, params) { try { if (typeof window.gtag === 'function') window.gtag('event', name, params || {}); } catch (e) {} }

  // ---- Bot setup: business info (bot_configs) → simulated chat → approve ----
  var SIM_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-sim';
  var BOT_FIELDS = ['business_name', 'business_type', 'city', 'tone', 'about', 'services', 'prices', 'hours', 'location', 'booking', 'faq', 'rules', 'handoff_contact', 'offers'];
  var BOT_STATUS = { draft: ['مسودة', ''], approved: ['تمت الموافقة، عم نربطه بصفحاتك', 'is-approved'], live: ['شغّال على صفحاتك', 'is-live'] };
  var botReady = false, simSession = '', transcript = [], simBusy = false, isTrial = false, userEmail = '', botClientId = null;
  var LIMIT_MSG = {
    demo_limit: 'الزبون الافتراضي خلّص لليوم. جرّب إنت: اكتب أي سؤال تحت كأنك زبون.',
    trial_limit: 'خلصت ردودك التجريبية العشرة. اشترك من «اختار باقتك» عشان تكمّل وتشغّل البوت على صفحاتك.',
    daily_limit: 'وصلت حد التجربة لليوم. بتقدر تكمّل بكرا.',
    inactive: 'اشتراكك موقوف. جدّده من صفحة الباقات عشان ترجع تجرّب.'
  };
  // The offer shows once the client has seen the bot reply (many stop after 1 or 2 replies), or the trial is used up.
  function setLeft(n) {
    if (typeof n !== 'number') return;
    $$('[data-trial-left]').forEach(function (el) { el.textContent = String(n); });
    var used = setLeft.used = 10 - n, cta = $('[data-trial-cta]');
    if (isTrial && used >= 1 && !setLeft.first) { setLeft.first = true; ga('trial_first_reply'); }
    if (cta && isTrial && (used >= 1 || n <= 0)) {
      if (cta.hidden) ga('trial_engaged', { replies_used: used });
      cta.hidden = false;
      paintExample();
      // Point to the offer from inside the chat, where the customer is looking. On an example they are sent to
      // their own business first (see botReply).
      if (!setLeft.told) setTimeout(function () {
        if (setLeft.told || savedEx) return;
        setLeft.told = true;
        var nb = bubble('note', '👇 عجبك؟ بتشغّله على واتساب تبعك خلال دقايق. شوف عرض المؤسسين');
        nb.style.cursor = 'pointer'; nb.style.textDecoration = 'underline';
        nb.addEventListener('click', function () { if (isTrial) goPane('launch'); else cta.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
      }, 1200);
      $('[data-trial-cta-title]').textContent = n <= 0 ? 'خلصت ردودك التجريبية. عجبك البوت؟' : 'شفت كيف بيرد؟ 🎉';
    }
  }

  function setBotStatus(st) {
    setupState.bot = st; paintSetup();
    var b = $('[data-bot-status]'); var s = BOT_STATUS[st] || BOT_STATUS.draft;
    b.textContent = s[0]; b.className = 'dash-badge ' + s[1];
  }
  function newSession() {
    if (typeof stopDemoAudio === 'function') stopDemoAudio();
    if (demoActive) { demoRun++; demoActive = false; simBusy = false; }
    if (typeof resetFeats === "function") resetFeats();
    simSession = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    transcript = [];
    var chat = $('[data-sim-chat]'); chat.textContent = '';
    bubble('note', 'محادثة جديدة. اكتب كأنك زبون، أو خلّي الزبون الافتراضي يبلّش.');
    $('[data-try-chips]').removeAttribute('data-for'); paintExample();   // the questions to tap come back
  }
  function bubble(role, text) {
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm ' + role; d.textContent = /^bot/.test(role) ? String(text).replace(/\*\*(.+?)\*\*/g, '$1') : text;
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d;
  }
  function simMsg(t) { $('[data-sim-msg]').textContent = t || ''; }


  // Ready-made examples per business type: the customer sees a working bot in seconds, then edits.
  var DRAFT_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-draft';
  var READ_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-read';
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

  // Recorded demo conversations for the ready-made examples: they play like a video and cost no tokens.
  // Each one shows what the system really does (night replies, voice notes, photos, orders, bookings,
  // reminders, English, handing over to staff, the owner's alert). The chat stays clean like WhatsApp;
  // the features light up in the rail under it. The client's own questions still go to the real bot.
  var FEATS = [
    ['reply24', '⚡', 'بيرد بثواني، 24 ساعة'],
    ['night', '🌙', 'بيرد بعد الدوام وبالليل'],
    ['voice', '🎤', 'بيفهم الرسائل الصوتية'],
    ['photo', '🖼️', 'بيفهم الصور'],
    ['catalog', '📸', 'بيبعت صور منتجاتك'],
    ['prices', '💰', 'بيعرف أسعارك وخدماتك'],
    ['objection', '🤝', 'بيقنع المتردد وبيبيع أكثر'],
    ['order', '🛒', 'بياخد الطلب كامل'],
    ['book', '📅', 'بيحجز بجدولك'],
    ['remind', '⏰', 'بيذكّر الزبون بموعده'],
    ['notify', '🔔', 'بيبعتلك إشعار فوري'],
    ['english', '🌍', 'بيرد بأي لغة وبأي لهجة'],
    ['handoff', '👤', 'بيحوّل لموظف وقت اللزوم']
  ];
  var DEMOS = {
    store: [
      { t: 'اليوم · 1:12 بالليل', f: 'night' },
      { img: { k: 'gown', t: 'فستان سهرة أسود طويل' }, c: 'هاد متوفر عندكم؟ 😍', f: 'photo' },
      { b: 'أهلين فيكِ 🌷 آه حبيبتي، هاد فستان السهرة الأسود الطويل. متوفر من S لـ XXL وسعره 45 دينار.', f: 'prices' },
      { c: 'حلو كثير بس شوي غالي 🙈' },
      { b: 'بفهمك 💕 بس قماشه كريب ثقيل وما بيتجعّد، وبيضل معك سنين. ولو أخدتي معه قطعة ثانية التوصيل عليكِ ببلاش، وعنا عبايات من 20 دينار بتلبق عليه، متل هاي 👇', f: 'objection' },
      { bimg: { k: 'abaya', c: 'عباية سودا مطرّزة · 25 دينار' }, f: 'catalog' },
      { voice: { t: 'طيب بدي الفستان مقاس L، وعباية سودا مقاس L كمان. اسمي رنا ورقمي 0791234567، والعنوان إربد شارع الجامعة جنب مجمع الشيخ خليل', d: '0:14' }, f: 'voice' },
      { b: 'تم يا رنا ✅\n• فستان سهرة أسود L: 45 دينار\n• عباية سودا مطرّزة L: 25 دينار\nالمجموع 70 دينار، والتوصيل لإربد مجاني 🎁\nالدفع كاش عند الاستلام أو CliQ، وبيوصلك خلال يوم أو يومين.', f: 'order' },
      { notify: { t: '🛒 طلب جديد · 70 دينار', d: 'رنا · فستان أسود L + عباية L · إربد · كاش عند الاستلام' }, f: 'notify' },
      { t: 'زبونة ثانية · 9:40 الصبح' },
      { c: 'Hi! Can I exchange a dress if the size doesn\'t fit?' },
      { b: 'Hi! 😊 Yes, you can exchange within 3 days as long as the item is in its original condition. Our sizes go from S to XXL.', f: 'english' },
      { c: 'Thanks. Also I have a problem with an old order' },
      { b: 'So sorry about that 🙏 I\'ve passed your chat to our customer service team, and someone will reply to you here shortly.', f: 'handoff' },
      { notify: { t: '👤 زبونة بدها موظف', d: 'مشكلة بطلب قديم · المحادثة محوّلة لخدمة العملاء' } }
    ],
    clinic: [
      { t: 'اليوم · 11:40 بالليل', f: 'night' },
      { voice: { t: 'مرحبا، ضرسي بوجعني كثير من يومين وما عم بقدر أنام، بدي احجز عند الدكتور بأقرب وقت', d: '0:07' }, f: 'voice' },
      { b: 'سلامتك 🙏 أقرب موعد بكرا الساعة 10:30 الصبح أو 4 العصر، والكشفية 10 دنانير. وإذا صار في ورم أو الوجع زاد كثير، تعال أول ما نفتح الساعة 10.', f: 'prices' },
      { img: { k: 'xray', t: 'صورة أشعة بانوراما للأسنان' }, c: 'وهاي صورة أشعة عملتها قبل شهر', f: 'photo' },
      { b: 'وصلت صورة الأشعة 👍 هاي أشعة بانوراما لكل الأسنان، والدكتور رح يشوفها بالكشف ويحكيلك بالزبط شو الوضع. أثبتلك 10:30؟' },
      { c: 'آه 10:30، اسمي ليث 0790000111. وبتقبلوا تأمين نات هيلث؟' },
      { b: 'تم يا ليث ✅ موعدك بكرا الساعة 10:30 الصبح، كشف (وجع ضرس)، بعيادة الابتسامة: خلدا، شارع وصفي التل، مجمع النخيل، الطابق الثاني.\nوآه منقبل نات هيلث، جيب بطاقة التأمين معك 🙂', f: 'book' },
      { notify: { t: '📅 تم حجز موعد جديد', d: 'ليث · بكرا 10:30 الصبح · كشف وجع ضرس · 0790000111 · تأمين نات هيلث' }, f: 'notify' },
      { t: 'تاني يوم · 8:30 الصبح' },
      { b: 'صباح الخير ليث 🌤️ تذكير بموعدك اليوم الساعة 10:30 بعيادة الابتسامة. إذا بدك تغيّر الموعد، ردّ علينا هون.', f: 'remind' },
      { c: 'تمام جاي إن شاء الله، شكراً 🙏' },
      { b: 'بنستناك، سلامتك! 🌷' },
      { t: 'مريض ثاني · 2:15 الظهر' },
      { c: 'Hello, do you do teeth whitening? Does it hurt?' },
      { b: 'Hello! 😊 Yes, whitening is 120 JD. It doesn\'t hurt, though some people feel mild sensitivity for a day or two. Would you like to book a slot?', f: 'english' }
    ],
    restaurant: [
      { t: 'اليوم · 6:20 الصبح، قبل ما نفتح', f: 'night' },
      { c: 'صباح الخير، فاتحين؟ بدي فطور للعيلة' },
      { b: 'صباح النور 🌿 بنفتح الساعة 7، بس بتقدر تطلب هلأ وبنجهّزلك أول طلب. الفطور العائلي (4 أشخاص) بـ12 دينار، ومنقوشة الزعتر 0.75 والجبنة 1.25.', f: 'prices' },
      { bimg: { k: 'breakfast', c: 'الفطور العائلي · 12 دينار' }, f: 'catalog' },
      { voice: { t: 'بدي فطور عائلي وزيدلي 4 مناقيش زعتر و2 جبنة، على شارع الجامعة عمارة 14 الطابق الثالث. أحمد، 0787654321', d: '0:11' }, f: 'voice' },
      { b: 'تمام يا أحمد 👌 بتحب نزيدلك صحن حمص بـ1.5؟ مع فطور عيلة بيخلص بسرعة 😄', f: 'objection' },
      { c: 'هههه آه زيد' },
      { b: 'تم ✅\n• فطور عائلي: 12\n• 4 زعتر: 3\n• 2 جبنة: 2.5\n• صحن حمص: 1.5\n• توصيل: 1\nالمجموع 20 دينار. أول طلب بيطلع الساعة 7 وبيوصلك سخن 🔥', f: 'order' },
      { notify: { t: '🛒 طلب توصيل جديد · 20 دينار', d: 'أحمد · فطور عائلي + 6 مناقيش + حمص · شارع الجامعة عمارة 14' }, f: 'notify' },
      { t: 'زبون ثاني · 11:15 الصبح' },
      { c: 'Hi! Do you have vegetarian options?' },
      { b: 'Hi! 🌿 Yes, all our manakish, foul, hummus and falafel are vegetarian. Delivery inside Irbid is 1 JD. Would you like to order?', f: 'english' },
      { c: 'Great. Can you cater a party of 30 people on Friday?' },
      { b: 'Absolutely 🙌 Event orders need 2 days\' notice. I\'ve passed your chat to our manager to agree on the menu and the price with you.', f: 'handoff' },
      { notify: { t: '👤 طلب مناسبة · 30 شخص', d: 'الجمعة · المحادثة محوّلة لمدير المطعم' } }
    ],
    salon: [
      { img: { k: 'hair', t: 'قصة بوب قصيرة مع هايلايت فاتح' }, c: 'بدي متل هيك، بتعملوها؟', f: 'photo' },
      { b: 'أكيد حبيبتي 💕 هاي قصة بوب قصيرة مع هايلايت فاتح. القص والسشوار 15 دينار والصبغة من 35، يعني حوالي 50 دينار.', f: 'prices' },
      { c: 'امم شوي كثير' },
      { b: 'بفهمك 🌸 بس صبغاتنا خالية من الفورمالين وبتحافظ على شعرك. ونصيحة: البروتين بعد الصبغة بيثبّت اللون وبيخلّي الشعر يلمع، من 60 دينار، وبتعمليه بنفس الزيارة.', f: 'objection' },
      { voice: { t: 'خلص بدي القص والصبغة هالمرة، الخميس العصر إذا في مجال. اسمي سارة 0795551234', d: '0:06' }, f: 'voice' },
      { b: 'الخميس فاضي عنا الساعة 4 العصر أو 6 المسا. أي واحد بناسبك؟' },
      { c: '4' },
      { b: 'تم يا سارة ✅ حجزتلك قص وصبغة الخميس الساعة 4 العصر، عبدون، شارع القاهرة، بناية 12. بنستناكِ 💕', f: 'book' },
      { notify: { t: '📅 تم حجز موعد جديد', d: 'سارة · الخميس 4:00 العصر · قص وصبغة · 0795551234' }, f: 'notify' },
      { t: 'الخميس · 2:00 الظهر' },
      { b: 'مرحبا سارة 🌸 تذكير بموعدك اليوم الساعة 4 العصر بصالون لمسة جمال. بنستناكِ!', f: 'remind' },
      { t: 'زبونة ثانية · 10:30 بالليل', f: 'night' },
      { c: 'Hi, where are you located and when are you open?' },
      { b: 'Hi! 💅 We\'re in Abdoun, Cairo Street, building 12. We\'re open Saturday to Thursday, 10am to 9pm. Would you like me to book you an appointment?', f: 'english' }
    ],
    realestate: [
      { voice: { t: 'مرحبا، بدور على شقة إيجار 3 غرف بخلدا أو الصويفية، ميزانيتي لحد 450 بالشهر', d: '0:07' }, f: 'voice' },
      { b: 'أهلين 🏡 الإيجارات عنا بتبلّش من 300 دينار، وبنلاقيلك خيارات 3 غرف بخلدا والصويفية ضمن ميزانيتك، مفروش أو فاضي. شو بتفضّل؟', f: 'prices' },
      { c: 'فاضية، وطابق أول أو ثاني' },
      { b: 'عنا متل هاي مثلاً بخلدا 👇 والمستشار بيأكدلك شو المتوفر بالزبط حسب طلبك.' },
      { bimg: { k: 'living', c: 'شقة 3 غرف فاضية · خلدا · 420 دينار بالشهر' }, f: 'catalog' },
      { img: { k: 'building', t: 'عمارة سكنية حديثة' }, c: 'وهاي العمارة عاجبتني بالصويفية، في فيها إشي؟', f: 'photo' },
      { b: 'حلوة 👌 عمارة حديثة وبلكوناتها واسعة. من الصورة ما بقدر أأكدلك إذا فيها شقة فاضية، بس المستشار العقاري رح يتأكد ويرجعلك. ابعتلي اسمك ورقمك والوقت اللي بناسبك للزيارة.', f: 'handoff' },
      { c: 'محمد 0791112233، بعد الساعة 5' },
      { b: 'تمام يا محمد ✅ سجّلت طلبك:\n• شقة فاضية 3 غرف، طابق أول أو ثاني\n• خلدا أو الصويفية، لحد 450 دينار\n• زيارة بعد الساعة 5\nالمستشار بيرجعلك اليوم. عمولة المكتب نص شهر إيجار.', f: 'order' },
      { notify: { t: '🔔 عميل جديد بدّه زيارة', d: 'محمد · شقة فاضية 3 غرف · خلدا أو الصويفية · لحد 450 · بعد 5' }, f: 'notify' },
      { c: 'وإذا بدي أشتري بعدين، في تمويل؟' },
      { b: 'آه، بنساعدك بالتواصل مع البنوك للتمويل 🏦 والشقق للبيع عنا بتبلّش من 65 ألف دينار، وعمولة البيع 2%.' },
      { t: 'عميل ثاني · 11:30 بالليل', f: 'night' },
      { c: 'Hi, do you have furnished apartments for rent in west Amman?' },
      { b: 'Hi! 🏡 Yes, we have furnished and unfurnished apartments in west Amman, with rents starting from 300 JD a month. Share your name, number and budget, and our consultant will arrange a viewing.', f: 'english' }
    ],
    travel: [
      { c: 'مرحبا، شو عندكم رحلات الشهر الجاي؟' },
      { b: 'أهلين ✈️ عنا:\n• العقبة 3 ليالي من 140 للشخص\n• البتراء ووادي رم يومين 95\n• تركيا 6 ليالي من 520\n• عمرة من 450\nكلها شاملة الإقامة والمواصلات والفطور. شو بيستهويك؟', f: 'prices' },
      { voice: { t: 'إحنا عيلة، أنا وزوجتي وولدين، واحد عمره 4 وواحد 9، وبدنا إشي آخر أسبوع بالشهر', d: '0:08' }, f: 'voice' },
      { b: 'حلو! للعيلة العقبة بتجنن 🏖️ وابنك اللي عمره 4 إله خصم 50%. يعني تقريباً 490 دينار للعيلة كاملة بدل 560.' },
      { bimg: { k: 'aqaba', c: 'العقبة · 3 ليالي · شاملة الإقامة والفطور' }, f: 'catalog' },
      { c: 'تركيا أحلى بس غالية كثير' },
      { b: 'معك حق إنها أغلى 🙂 بس الـ520 شاملة 6 ليالي إقامة وفطور ومواصلات، يعني أقل من 90 دينار باليوم للشخص. وإذا بدكم توفّروا، العقبة تجربة حلوة كثير للولاد.', f: 'objection' },
      { c: 'خلص العقبة. كيف بحجز؟' },
      { b: 'الحجز بعربون 30%، يعني حوالي 147 دينار، والباقي قبل الرحلة بأسبوع. الدفع CliQ أو بالمكتب. ابعتلي اسمك ورقمك وبثبتلكم المقاعد.' },
      { c: 'خالد 0789990000' },
      { b: 'تم يا خالد ✅ حجزتلكم مبدئياً العقبة 3 ليالي آخر أسبوع بالشهر لعيلة من 4. موظف الحجوزات بيبعتلك تفاصيل دفع العربون اليوم.', f: 'order' },
      { notify: { t: '🔔 حجز رحلة جديد', d: 'خالد · العقبة 3 ليالي · عيلة من 4 · حوالي 490 دينار · عربون 147' }, f: 'notify' },
      { t: 'زبون ثاني · 10:50 بالليل', f: 'night' },
      { c: 'Hi, do you organize Petra and Wadi Rum trips?' },
      { b: 'Hi! 🏜️ Yes, our Petra and Wadi Rum trip is 2 days for 95 JD per person, including accommodation, transport and breakfast. How many people are you?', f: 'english' },
      { t: 'زبون من السعودية · 11:20 بالليل' },
      { c: 'هلا، أبي رحلة لوادي رم لشخصين، كم السعر؟' },
      { b: 'هلا والله 🌟 رحلة البتراء ووادي رم يومين بـ95 دينار للشخص، يعني 190 دينار لكم الاثنين، شاملة السكن والمواصلات والفطور. تبغى أحجز لكم؟', f: 'english' }
    ],
    training: [
      { t: 'اليوم · 10:15 بالليل', f: 'night' },
      { voice: { t: 'مرحبا، بدي سجّل إنجليزي بس ما بعرف شو مستواي، وبفضّل المسا بعد الشغل', d: '0:06' }, f: 'voice' },
      { b: 'أهلين 📚 دورة الإنجليزي محادثة بـ45 دينار بالشهر، وفي شعب مسائية من الأحد للخميس لحد 9 المسا. وقبل ما تبلّش بنحدد مستواك عشان تكون بالشعبة الصح.', f: 'prices' },
      { c: 'وعندي ابن عمره 10 سنين، في إشي إله؟' },
      { b: 'أكيد 🌟 دورات الأطفال 35 دينار بالشهر، يوم السبت الصبح. بتحبي أسجّلكم إنتو الثنين؟' },
      { c: 'وكنت بفكر بالبرمجة إلي، بس 120 كثير' },
      { b: 'بفهمك 👍 بس البرمجة بتقدري تدفعيها على دفعات لأنها فوق 100 دينار، ومدتها 8 أسابيع، وبتاخدي شهادة معتمدة من المركز. ممكن تبلّشي بالإنجليزي هلأ والبرمجة الشهر الجاي.', f: 'objection' },
      { c: 'تمام سجّلني إنجليزي، وابني دورة أطفال. أنا دانا 0796667777 وابني يزن' },
      { b: 'تم يا دانا ✅\n• إنجليزي محادثة مسائي: 45 دينار بالشهر\n• دورة أطفال ليزن، السبت الصبح: 35 دينار بالشهر\nبيوصلك موعد تحديد المستوى وأول محاضرة على رقمك.', f: 'order' },
      { notify: { t: '🔔 تسجيل جديد · طالبين', d: 'دانا (إنجليزي مسائي) + يزن (أطفال) · 80 دينار بالشهر · 0796667777' }, f: 'notify' },
      { t: 'السبت · 8:00 الصبح' },
      { b: 'صباح الخير دانا ☀️ تذكير: أول حصة ليزن اليوم الصبح بأكاديمية المهارات، الزرقاء الجديدة شارع 36. بالتوفيق!', f: 'remind' },
      { t: 'طالب ثاني · 4:30 العصر' },
      { c: 'Hi, is there a certificate at the end of the design course?' },
      { b: 'Hi! 🎨 Yes, you get an accredited certificate from the academy. The graphic design course is 6 weeks for 90 JD. Would you like to register?', f: 'english' }
    ]
  };
  var demoKey = '';   // the example the form still holds (cleared as soon as the client edits it)
  var demoRun = 0, demoActive = false;
  function buildFeats() {
    var box = $('[data-demo-feats]'); if (!box || box.childNodes.length) return;
    FEATS.forEach(function (f) {
      var s = document.createElement('span'); s.className = 'feat'; s.setAttribute('data-feat', f[0]);
      var i = document.createElement('i'); i.textContent = f[1]; i.setAttribute('aria-hidden', 'true'); s.appendChild(i);
      s.appendChild(document.createTextNode(f[2]));
      box.appendChild(s);
    });
  }
  function resetFeats() {
    buildFeats();
    var box = $('[data-demo-feats]'); if (!box) return;
    box.classList.remove('playing');
    $$('.feat', box).forEach(function (s) { s.classList.remove('on', 'now'); });
    var cap = $('[data-demo-cap]'); if (cap) cap.textContent = '';
  }
  function lightFeat(key) {
    var box = $('[data-demo-feats]'); if (!box) return;
    var s = $('[data-feat="' + key + '"]', box); if (!s) return;
    $$('.feat.now', box).forEach(function (x) { x.classList.remove('now'); });
    s.classList.add('on', 'now');
    var cap = $('[data-demo-cap]');
    if (cap) { var f = FEATS.filter(function (x) { return x[0] === key; })[0]; cap.textContent = f ? f[1] + ' ' + f[2] : ''; }
  }
  function demoTime(t) {
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm note time'; d.textContent = t;
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
  }
  var DEMO_MEDIA = 'https://grqpmmytvjojfyjjjnzr.supabase.co/storage/v1/object/public/demo/';
  var demoSound = true;
  try { demoSound = localStorage.getItem('mz_demo_sound') !== 'off'; } catch (e) {}
  var demoAudio = null;
  function stopDemoAudio() { if (demoAudio) { try { demoAudio.pause(); } catch (e) {} demoAudio = null; } $$('.m.voice.is-playing').forEach(function (x) { x.classList.remove('is-playing'); }); }
  function fmtSec(t) { t = Math.max(0, Math.round(t || 0)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }
  // Plays a demo voice note in its bubble (wave fills as it plays). Calls done() when it ends, or soon if sound is off or blocked.
  function playVoice(d, key, done) {
    stopDemoAudio();
    var finished = false;
    function end() { if (finished) return; finished = true; d.classList.remove('is-playing'); $$('.wave i', d).forEach(function (x) { x.style.background = ''; }); $('.play', d).textContent = '▶'; if (demoAudio && demoAudio._d === d) demoAudio = null; if (done) done(); }
    if (!demoSound || typeof Audio === 'undefined') { setTimeout(end, 1600); return; }
    var a = new Audio(DEMO_MEDIA + 'voice_' + key + '.mp3'); a._d = d; demoAudio = a;
    var small = $('small', d);
    a.addEventListener('loadedmetadata', function () { if (small && isFinite(a.duration)) small.textContent = fmtSec(a.duration); });
    a.addEventListener('timeupdate', function () { if (a.duration) { var fr = a.currentTime / a.duration; $$('.wave i', d).forEach(function (x, i, arr) { x.style.background = (i / arr.length) < fr ? '#128c4a' : ''; }); if (small) small.textContent = fmtSec(a.duration - a.currentTime); } });
    a.addEventListener('ended', end);
    a.addEventListener('error', function () { setTimeout(end, 1200); });
    d.classList.add('is-playing'); $('.play', d).textContent = '❚❚';
    var p = a.play(); if (p && p.catch) p.catch(function () { setTimeout(end, 1600); });
    setTimeout(function () { if (!finished && (!a.duration || a.paused)) end(); }, 25000);
  }
  function demoVoice(v, key) {
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm customer voice'; d.style.setProperty('--p', '0');
    var p = document.createElement('button'); p.type = 'button'; p.className = 'play'; p.textContent = '▶'; p.setAttribute('aria-label', 'شغّل الرسالة الصوتية'); d.appendChild(p);
    var w = document.createElement('span'); w.className = 'wave';
    [6, 12, 18, 10, 20, 14, 8, 16, 22, 12, 6, 14, 18, 9, 15, 11, 7, 13, 19, 10, 15, 9, 17, 12].forEach(function (h, i, arr) { var x = document.createElement('i'); x.style.height = h + 'px'; x.style.setProperty('--i', String(i / arr.length)); w.appendChild(x); });
    d.appendChild(w);
    var t = document.createElement('small'); t.textContent = v.d; d.appendChild(t);
    if (key) p.addEventListener('click', function () { if (d.classList.contains('is-playing')) { stopDemoAudio(); return; } var was = demoSound; demoSound = true; playVoice(d, key, null); demoSound = was; });
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
    return d;
  }
  function demoPhoto(img, caption) {
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm customer photo';
    var ph = document.createElement('img'); ph.className = 'ph'; ph.alt = 'صورة: ' + img.t; ph.src = DEMO_MEDIA + 'img_' + img.k + '.jpg';
    ph.addEventListener('load', function () { chat.scrollTop = chat.scrollHeight; });
    d.appendChild(ph);
    if (caption) { var c = document.createElement('span'); c.textContent = caption; d.appendChild(c); }
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
  }
  // A photo the bot sends (a product from the client's catalog).
  function botPhoto(url, caption) {
    if (!/^https:\/\//.test(String(url || ''))) return;
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm bot photo';
    var ph = document.createElement('img'); ph.className = 'ph'; ph.alt = caption || 'صورة'; ph.src = url;
    ph.addEventListener('load', function () { chat.scrollTop = chat.scrollHeight; });
    d.appendChild(ph);
    if (caption) { var c = document.createElement('span'); c.textContent = caption; d.appendChild(c); }
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
  }
  function preloadDemo(key) {
    (DEMOS[key] || []).forEach(function (s) {
      var k = (s.img && s.img.k) || (s.bimg && s.bimg.k);
      if (k) { var im = new Image(); im.src = DEMO_MEDIA + 'img_' + k + '.jpg'; }
    });
    if (demoSound && typeof Audio !== 'undefined' && (DEMOS[key] || []).some(function (s) { return s.voice; })) { try { var a = new Audio(); a.preload = 'auto'; a.src = DEMO_MEDIA + 'voice_' + key + '.mp3'; } catch (e) {} }
  }
  function demoNotify(n) {
    var chat = $('[data-sim-chat]');
    var d = document.createElement('div'); d.className = 'm note notify';
    var top = document.createElement('small'); top.textContent = 'واتساب صاحب الشغل · هلأ'; d.appendChild(top);
    var b = document.createElement('b'); b.textContent = n.t; d.appendChild(b);
    var s = document.createElement('span'); s.textContent = n.d; d.appendChild(s);
    chat.appendChild(d); chat.scrollTop = chat.scrollHeight;
  }
  function playDemo(key) {
    var steps = DEMOS[key]; if (!steps) return;
    resetFeats();
    var box = $('[data-demo-feats]'); if (box) box.classList.add('playing');
    var run = ++demoRun;
    simBusy = true; demoActive = true;
    preloadDemo(key);
    var i = 0, firstBot = true;
    function live() { return run === demoRun; }
    function later(fn, ms) { setTimeout(function () { if (live()) fn(); }, ms); }
    function next() {
      if (i >= steps.length) {
        simBusy = false; demoActive = false;
        $$('.feat.now', box || document).forEach(function (x) { x.classList.remove('now'); });
        var cap = $('[data-demo-cap]'); if (cap) cap.textContent = '✨ هاد كله بيعمله البوت تبعك لحاله. هلأ جرّب إنت: اكتب أي سؤال تحت كأنك زبون.';
        bubble('note', 'هيك بيرد على زباينك. هلأ جرّب إنت، أو غيّر المعلومات لمعلومات شغلك.');
        return;
      }
      var s = steps[i++];
      if (s.t) { demoTime(s.t); if (s.f) lightFeat(s.f); later(next, 900); return; }
      if (s.notify) { demoNotify(s.notify); if (s.f) lightFeat(s.f); later(next, 1800); return; }
      if (s.bimg) {
        var tb = bubble('bot typing', '📷 عم يبعت صورة…');
        later(function () { tb.remove(); botPhoto(DEMO_MEDIA + 'img_' + s.bimg.k + '.jpg', s.bimg.c); transcript.push({ role: 'bot', text: '[صورة: ' + s.bimg.c + ']' }); if (s.f) lightFeat(s.f); later(next, 1800); }, 1100);
        return;
      }
      var who = (s.b ? 'bot' : 'customer');
      var typing = bubble(who + ' typing', who === 'customer' ? (s.voice ? '🎤 عم يسجّل رسالة صوتية…' : (s.img ? '📷 عم يبعت صورة…' : 'عم يكتب…')) : 'عم يكتب…');
      var text = s.b || s.c || (s.voice && s.voice.t) || '';
      var wait = s.voice ? 1800 : Math.min(2300, 800 + text.length * 14);
      later(function () {
        typing.remove();
        if (s.voice) {
          var vd = demoVoice(s.voice, key); transcript.push({ role: 'customer', text: s.voice.t });
          if (s.f) lightFeat(s.f);
          playVoice(vd, key, function () { if (live()) later(next, 700); });
          return;
        }
        else if (s.img) { demoPhoto(s.img, s.c); transcript.push({ role: 'customer', text: '[صورة: ' + s.img.t + '] ' + (s.c || '') }); }
        else say(who, text);
        if (who === 'bot' && firstBot) { firstBot = false; lightFeat('reply24'); }
        if (s.f) { if (who === 'bot' && s.f !== 'reply24') later(function () { lightFeat(s.f); }, 350); else lightFeat(s.f); }
        later(next, who === 'customer' ? 900 : Math.min(2600, 1200 + text.length * 6));
      }, wait);
    }
    next();
  }

  // Reply style: four styles with a sample. A value saved before (a dialect) stays as its own choice.
  function ensureTone(form, v) {
    var s = form.elements.tone; v = String(v || '').trim(); if (!v) return;
    if (!Array.prototype.some.call(s.options, function (o) { return o.value === v; })) { var o = document.createElement('option'); o.value = v; o.textContent = v; s.appendChild(o); }
  }
  function paintTone(form) {
    var box = $('[data-tone-ex]'), v = form.elements.tone.value, t = (window.mzTones || []).filter(function (x) { return x[0] === v; })[0];
    if (!box) return;
    $('[data-tone-reply]', box).textContent = t ? t[2] : 'رد ودود بلهجة ' + v + '، وبيتحوّل للهجة الزبون لما يحكي معه.';
  }

  // What the bot really gets: read back from my_context, the same function the n8n bot calls.
  var knowTimer = null;
  function paintKnow() {
    clearTimeout(knowTimer);
    knowTimer = setTimeout(function () {
      Promise.all([sb.rpc('my_context'), sb.from('kb_docs').select('id', { count: 'exact', head: true })]).then(function (rs) {
        var c = rs[0] && rs[0].data, box = $('[data-know]'); if (!c || !box) return;
        if (savedEx) { box.hidden = true; return; }   // what it knows is the example's, not theirs
        var has = function (k) { return !!String(c[k] || '').trim(); }, files = (rs[1] && rs[1].count) || 0, prods = (c.products || []).length;
        var live = has('offers') && (!c.offers_until || c.offers_until >= new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10));
        var items = [['نوع الشغل', has('business_type'), 'business_type'], ['الخدمات أو المنتجات' + (prods ? ' (' + prods + ')' : ''), has('services') || prods > 0, 'services'],
          ['الأسعار', String(c.prices || '').replace(/العروض الحالية[\s\S]*/, '').trim() !== '', 'prices'], ['ساعات الدوام', has('hours'), 'hours'], ['العنوان', has('location'), 'location'],
          ['طريقة الطلب', has('booking'), 'booking'], ['الأسئلة المتكررة', has('faq'), 'faq'], ['مين يستلم الزبون', has('handoff_contact'), 'handoff_contact']];
        var ok = items.filter(function (x) { return x[1]; }).length, extra = [['العروض', live, 'offers'], ['ملفات' + (files ? ' (' + files + ')' : ''), files > 0, ''], ['صور منتجات' + ((c.catalog || []).length ? ' (' + c.catalog.length + ')' : ''), (c.catalog || []).length > 0, '']];
        box.hidden = ok < 2;
        $('[data-know-pct]').textContent = Math.round(ok / items.length * 100) + '%';
        $('[data-know-note]').textContent = ok === items.length ? 'كل المعلومات الأساسية وصلت للبوت ✓' : 'هاي المعلومات اللي وصلت فعلاً للبوت. اكبس على الناقص وكمّله، فبيجاوب أحسن.';
        var list = $('[data-know-list]'); list.textContent = '';
        items.concat(extra).forEach(function (x) {
          var b = document.createElement('button'); b.type = 'button'; b.className = x[1] ? 'is-ok' : ''; b.textContent = (x[1] ? '✓ ' : '+ ') + x[0];
          b.addEventListener('click', function () {
            var f = $('[data-bot-form]'); if (x[2]) { showFields(); f.elements[x[2]].scrollIntoView({ behavior: 'smooth', block: 'center' }); f.elements[x[2]].focus({ preventScroll: true }); }
            else { var t = $(x[0].indexOf('صور') === 0 ? '#products' : '#train'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          });
          list.appendChild(b);
        });
      }).catch(function () {});
    }, 500);
  }

  // Bookings in the client's own calendar: a private feed Google Calendar and iPhone subscribe to.
  $$('[data-cal]').forEach(function (box) {
    var feed = '', msg = $('[data-cal-msg]', box);
    $('[data-cal-show]', box).addEventListener('click', function () {
      var btn = this; btn.disabled = true; msg.textContent = '';
      sb.rpc('my_calendar_token').then(function (r) {
        btn.disabled = false;
        if (r.error || !r.data) { msg.textContent = 'ما قدرنا نجهّز الرابط. جرّب كمان شوي.'; return; }
        feed = location.host + '/api/calendar?k=' + r.data;
        $('[data-cal-google]', box).href = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent('webcal://' + feed);
        $('[data-cal-apple]', box).href = 'webcal://' + feed;
        $('[data-cal-links]', box).hidden = false; btn.hidden = true;
      });
    });
    $('[data-cal-copy]', box).addEventListener('click', function () {
      var url = 'https://' + feed;
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { msg.textContent = 'انسخ الرابط ✓'; }, function () { msg.textContent = url; });
    });
  });

  function fillForm(form, v) {
    ensureTone(form, v.tone);
    BOT_FIELDS.forEach(function (k) { if (form.elements[k] && v[k] != null) form.elements[k].value = v[k]; });
    if (v.booking_enabled != null) setBooking(form, v);
    paintTone(form);
  }
  function saveForm(form) {
    if (products) products.sync();
    var row = { client_id: botClientId };
    BOT_FIELDS.forEach(function (k) { if (form.elements[k]) row[k] = form.elements[k].value.trim(); });
    row.offers_until = form.elements.offers_until.value || null;
    var bk = readBooking(form);
    Object.keys(bk).forEach(function (k) { row[k] = bk[k]; });
    var fl = readFollow(form);
    Object.keys(fl).forEach(function (k) { row[k] = fl[k]; });
    return sb.from('bot_configs').upsert(row, { onConflict: 'client_id' }).then(function (r) {
      if (!r.error) { paintKnow(); savedEx = exampleOf(row); if (!savedEx) pendingEx = ''; paintExample(); }
      return r;
    });
  }

  // Files picked on the homepage before sign-up (IndexedDB, this browser only); read once, then removed.
  function takeOnboardFiles() {
    return new Promise(function (resolve) {
      if (!window.indexedDB) { resolve([]); return; }
      try {
        var rq = indexedDB.open('mz_onboard', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('files'); };
        rq.onerror = function () { resolve([]); };
        rq.onsuccess = function () {
          try {
            var tx = rq.result.transaction('files', 'readwrite'), st = tx.objectStore('files'), g = st.get('pending');
            g.onsuccess = function () { var v = g.result || []; st.delete('pending'); resolve(Array.isArray(v) ? v : []); };
            g.onerror = function () { resolve([]); };
          } catch (e) { resolve([]); }
        };
      } catch (e) { resolve([]); }
    });
  }

  function imgB64(f) {
    return new Promise(function (resolve, reject) {
      if (typeof createImageBitmap !== 'function') { reject(new Error('img')); return; }
      createImageBitmap(f).then(function (bmp) {
        var k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
        var cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
        var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.82).split(',')[1]);
      }).catch(function () { reject(new Error('img')); });
    });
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
        if (simBusy && !demoActive) return;
        $$('button', types).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        if (custom) custom.hidden = true;
        pickedExample = ex.key; autoEx = false; try { localStorage.removeItem(AUTO_KEY); } catch (e) {}
        // Never write an example over the client's own info: just play the demo.
        if (hasRealInfo(form)) { newSession(); demoKey = ex.key; showSim(); playDemo(ex.key); return; }
        showQuick(false);
        fillForm(form, ex.v);
        saveForm(form).then(function (r) {
          if (r.error) { simMsg('ما زبط نحفظ المثال: ' + r.error.message); return; }
          newSession(); demoKey = ex.key;
          showSim();
          playDemo(ex.key);
        });
      });
      types.appendChild(b);
    });
    // Not in the list: the client describes their business, and Claude writes a first draft (n8n).
    var custom = $('[data-biz-custom]'), cmsg = $('[data-biz-custom-msg]');
    var other = document.createElement('button');
    other.type = 'button'; other.textContent = 'شغل ثاني ✏️'; other.setAttribute('aria-pressed', 'false');
    other.addEventListener('click', function () {
      $$('button', types).forEach(function (x) { x.setAttribute('aria-pressed', x === other ? 'true' : 'false'); });
      custom.hidden = false; custom.elements.desc.focus();
    });
    types.appendChild(other);
    custom.addEventListener('submit', function (e) {
      e.preventDefault();
      var desc = custom.elements.desc.value.trim();
      if (desc.length < 3 || simBusy) { cmsg.textContent = 'اكتب شو شغلك بكلمتين على الأقل.'; return; }
      var btn = custom.querySelector('button'); btn.disabled = true;
      cmsg.textContent = 'عم نكتبلك مسودة عن شغلك… بتاخد حوالي 15 ثانية.';
      sb.auth.getSession().then(function (r) {
        var token = r.data && r.data.session && r.data.session.access_token;
        if (!token) throw new Error('signin');
        return fetch(DRAFT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: token, text: desc }) });
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) { if (!res.ok || !j.draft) throw new Error(j.error || ('HTTP ' + res.status)); return j.draft; });
      }).then(function (d) {
        btn.disabled = false;
        if (d.booking_enabled) d.work_hours = DEFAULT_WH;
        clearExample(form); fillForm(form, d); showFields();
        cmsg.textContent = 'كتبنالك مسودة عن شغلك. الأسعار والدوام والعنوان تقديرية: غيّرها لمعلوماتك الحقيقية واحفظ.';
        $('[data-bot-saved]').textContent = 'هاي مسودة. غيّر الأسعار والدوام والعنوان لمعلومات شغلك واحفظ.';
        return saveForm(form).then(function (r) {
          if (r.error) { simMsg('ما زبط نحفظ المسودة: ' + r.error.message); return; }
          demoKey = '';
          openReview('هاي مسودة. الأسعار والدوام والعنوان تقديرية: غيّرها لمعلوماتك الحقيقية.');
        });
      }).catch(function (err) {
        btn.disabled = false;
        cmsg.textContent = err.message === 'slow down' ? 'كتبت مسودات كثير هالساعة. جرّب كمان شوي، أو جاوب على الأسئلة السريعة.'
          : 'ما زبط نكتب المسودة هلأ. جرّب كمان مرة، أو جاوب على الأسئلة السريعة.';
      });
    });
    // Uploaded files or photos about the business (menu, price list, catalog): Claude reads them (n8n),
    // fills the form, and what they say goes into the knowledge base so the bot answers from it.
    var readMsg = $('[data-read-msg]'), readIn = $('[data-read-file]'), readDrop = $('[data-read-drop]');
    function toB64(f) { return imgB64(f); }
    // page: text already read from the client's website ({ name, text }), see api/read-link.mjs.
    function readFiles(list, page) {
      var files = Array.prototype.slice.call(list || []).slice(0, 8);
      if (!files.length && !page || simBusy && !demoActive) return Promise.resolve();
      if (demoActive) newSession();
      var imgs = [], texts = [], docs = [], i = 0, skipped = [], longScan = false;
      if (page) { texts.push('# ' + page.name + '\n' + page.text); docs.push({ name: page.name, size: new Blob([page.text]).size, text: page.text }); }
      readDrop.classList.add('is-busy');
      readMsg.textContent = page ? 'قرأنا موقعك ✓ البوت عم يتدرّب عليه… بتاخد حوالي 20 ثانية.' : 'عم نقرأ ملفاتك… بتاخد حوالي 20 ثانية.';
      function next() {
        if (i >= files.length) return Promise.resolve();
        var f = files[i++];
        if (/^image\//.test(f.type)) {
          if (imgs.length >= 4) { skipped.push(f.name); return next(); }
          return toB64(f).then(function (d) { imgs.push({ type: 'image/jpeg', data: d, name: f.name, size: f.size }); }, function () { skipped.push(f.name); }).then(next);
        }
        if (f.size > 50 * 1048576) { skipped.push(f.name); return next(); }
        var isPdf = /\.pdf$/i.test(f.name), shots = !isPdf ? Promise.resolve(0)
          : pdfPages(f, 4 - imgs.length).then(function (l) { l.forEach(function (d) { imgs.push({ type: 'image/jpeg', data: d, name: f.name, size: 0, pdf: true }); }); return l.length; }, function () { return 0; });
        return shots.then(function (n) { return fileText(f).then(null, function (e) { if (n) return ''; throw e; }).then(function (t) {
          t = String(t || '').trim();
          if (!t && n) { imgs.forEach(function (x) { if (x.name === f.name) x.scan = true; }); if (n >= 4) longScan = true; return; }
          if (t) { texts.push('# ' + f.name + '\n' + t); docs.push({ name: f.name, size: f.size, text: t }); } else skipped.push(f.name);
        }); }).then(next, function () { skipped.push(f.name); return next(); });
      }
      return next().then(function () {
        if (!imgs.length && !texts.length) throw new Error('nothing');
        return sb.auth.getSession();
      }).then(function (r) {
        var token = r.data && r.data.session && r.data.session.access_token;
        if (!token) throw new Error('signin');
        return fetch(READ_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ token: token, text: (PRICE_ASK + texts.join('\n\n')).slice(0, 15000), images: imgs.map(function (x) { return { type: x.type, data: x.data }; }) }) });
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) { if (!res.ok || !j.draft) throw new Error(j.error || ('HTTP ' + res.status)); return j; });
      }).then(function (j) {
        var d = {};
        Object.keys(j.draft).forEach(function (k) { if (k !== 'booking_enabled' && String(j.draft[k] || '').trim()) d[k] = j.draft[k]; });
        if (j.draft.booking_enabled && !form.elements.booking_enabled.checked) { d.booking_enabled = true; d.work_hours = DEFAULT_WH; }
        $$('button', types).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        if (custom) custom.hidden = true;
        // Reply choices and learned style stay when more files are read.
        var kept = form.elements.rules.value.split('\n').filter(function (l) { return /^(اسمك|مهمتك الأساسية|طول الرد|الإيموجي|البيع|إذا ما عرفت الجواب|أسلوب صاحب الشغل|مثال من ردودي|السعر ثابت|إذا الزبون فاوض عالسعر):/.test(l); });
        clearExample(form);
        if (d.rules && kept.length) d.rules = String(d.rules).split('\n').filter(function (l) { return kept.indexOf(l) < 0; }).concat(kept).join('\n');
        fillForm(form, d); showFields();
        if (products) {
          // Lines that are really products become products; the rest (delivery, offers) stays as text.
          var pr = products.parse(d.prices || ''), fromSite = (page && page.products) || [];
          if (fromSite.length || pr.products.length > 1) {
            if (d.prices) form.elements.prices.value = pr.rest.join('\n');
            products.merge(fromSite.length ? fromSite : pr.products); products.save();
          }
        }
        // The files' own text, and what Claude read in the photos, go to the knowledge base.
        var kb = docs.map(function (x) { return kbReplace(x.name, x.size, x.text).catch(function () {}); });
        var pics = imgs.filter(function (x) { return !x.pdf || x.scan; });   // a PDF with real text is already saved as text
        if (j.kb_text && pics.length) kb.push(kbAdd('من الصور: ' + pics.map(function (x) { return x.name; }).join('، ').slice(0, 100),
          imgs.reduce(function (a, x) { return a + Number(x.size || 0); }, 0) || new Blob([j.kb_text]).size, j.kb_text).catch(function () {}));
        return Promise.all(kb).then(function () {
          if (typeof loadKb === 'function' && $('[data-kb-list]')) loadKb();
          return saveForm(form);
        });
      }).then(function (r) {
        if (r && r.error) { readMsg.textContent = 'قرأنا الملفات بس ما زبط نحفظ: ' + r.error.message; return; }
        readMsg.textContent = 'تمام ✅ قرأنا ملفاتك وعبّينا معلومات شغلك' + (skipped.length ? ' (ما قدرنا نقرأ: ' + skipped.join('، ') + ')' : '') + '. راجعها، وشوف البوت كيف بيرد.';
        demoKey = '';
        openReview((page ? 'قرأنا موقعك.' : 'قرأنا ملفاتك.') + ' راجعه بسرعة، وصلّح أي إشي مش مزبوط.' + (skipped.length ? ' ما قدرنا نقرأ: ' + skipped.join('، ') + '.' : '') + (longScan ? ' قرأنا أول 4 صفحات بس من الـ PDF، لأنه صور.' : ''));
      }).catch(function (err) {
        var m = err && err.message;
        readMsg.textContent = m === 'nothing' ? 'ما قدرنا نقرأ هالملفات. جرّب صورة أوضح، أو PDF أو Word أو Excel.'
          : m === 'slow down' ? 'قرأت ملفات كثير هالساعة. جرّب كمان شوي.'
          : m === 'signin' ? 'سجّل دخول من جديد وجرّب.'
          : 'ما زبط نقرأ الملفات هلأ. جرّب كمان مرة.';
      }).then(function () { readDrop.classList.remove('is-busy'); });
    }
    var LINK_ERR = { signin: 'سجّل دخول من جديد وجرّب.', 'bad link': 'الرابط مش زابط. اكتبه هيك: www.mystore.com',
      social: 'إنستغرام وفيسبوك ما بيسمحوا نقرأ الصفحة من الرابط. ارفع صور المنيو أو الأسعار، أو جاوب على الأسئلة السريعة.',
      empty: 'فتحنا الموقع بس ما لقينا فيه معلومات مكتوبة. ارفع صورة أو ملف بدالها.', unreachable: 'ما قدرنا نفتح الموقع. تأكد من الرابط، أو ارفع صورة أو ملف.' };
    var linkForm = $('[data-link-form]');
    if (linkForm) linkForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var url = linkForm.elements.url.value.trim();
      if (!url) { readMsg.textContent = LINK_ERR['bad link']; linkForm.elements.url.focus(); return; }
      if (simBusy && !demoActive || readDrop.classList.contains('is-busy')) return;
      readDrop.classList.add('is-busy'); readMsg.textContent = 'عم نفتح موقعك ونقرأ صفحاته…';
      sb.auth.getSession().then(function (r) {
        var token = r.data && r.data.session && r.data.session.access_token; if (!token) throw new Error('signin');
        return fetch('/api/read-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token, url: url }) });
      }).then(function (res) { return res.json().catch(function () { return {}; }); }).then(function (j) {
        if (!j.ok) throw new Error(j.error || 'unreachable');
        ga('trained_from_link');
        return readFiles([], { name: j.name, text: j.text, products: j.products });
      }).catch(function (err) { readDrop.classList.remove('is-busy'); readMsg.textContent = LINK_ERR[err && err.message] || LINK_ERR.unreachable; });
    });
    if (readIn) {
      readIn.addEventListener('change', function () { var fl = readIn.files; readFiles(fl).then(function () { readIn.value = ''; }); });
      ['dragenter', 'dragover'].forEach(function (ev) { readDrop.addEventListener(ev, function (e) { e.preventDefault(); readDrop.classList.add('is-over'); }); });
      ['dragleave', 'drop'].forEach(function (ev) { readDrop.addEventListener(ev, function () { readDrop.classList.remove('is-over'); }); });
      readDrop.addEventListener('drop', function (e) { e.preventDefault(); readFiles(e.dataTransfer && e.dataTransfer.files); });
    }
    // Started on the homepage: the business type and files they picked there (kept in this browser only).
    var ob = null;
    try { ob = JSON.parse(localStorage.getItem('mz_onboard') || 'null'); localStorage.removeItem('mz_onboard'); } catch (e) { ob = null; }
    if (ob && Date.now() - Number(ob.ts || 0) < 6 * 3600e3) {
      takeOnboardFiles().then(function (files) {
        if (files && files.length) { if (isTrial) goPane('biz', true); var rb = $('[data-read-drop]'); if (rb && rb.scrollIntoView) rb.scrollIntoView({ behavior: 'smooth', block: 'center' }); readFiles(files); return; }
        // The business type picked on the homepage: the questions start from there.
        if (/^(store|clinic|restaurant|salon|other)$/.test(ob.type || '')) { pickedExample = ob.type; if (quick && quick.isOpen()) quick.open(pickedExample); }
      });
    }
    sb.from('bot_configs').select('*').eq('client_id', u.client_id).maybeSingle().then(function (r) {
      var c = (r && r.data) || {};
      if (!c.business_name) c.business_name = u.name;
      ensureTone(form, c.tone);
      BOT_FIELDS.forEach(function (k) { if (form.elements[k] && c[k] != null) form.elements[k].value = c[k]; });
      form.elements.offers_until.value = c.offers_until || '';
      paintTone(form); form.elements.tone.addEventListener('change', function () { paintTone(form); });
      paintKnow();
      setBooking(form, c);
      setFollow(form, c);
      savedEx = demoKey = exampleOf(c);
      try { autoEx = !!savedEx && localStorage.getItem(AUTO_KEY) === savedEx; } catch (e) {}
      var real = hasRealInfo(form), fresh = isTrial && !savedEx && !real && !c.updated_at;
      if (products) products.load(c.products, c.catalog);
      setBotStatus(c.status || 'draft');
      pickSetupView(form);
      paintLaunch();
      if (fresh) {
        pendingEx = demoKey = ob && TRY_ASKS[ob.type] ? ob.type : 'store';
        // Already asked the bot on the homepage: straight to their own business.
        var asked = null; try { asked = JSON.parse(localStorage.getItem('mz_demo_left') || 'null'); } catch (e) {}
        if (asked && asked.n < 3 && Date.now() - asked.t < 864e5 && curPane === 'try') goPane('biz', true);
      } else if (isTrial && !savedEx && !real && curPane === 'try') goPane('biz', true);   // started their own info and stopped: back to it
      paintExample();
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
    var snd = $('[data-demo-sound]');
    if (snd) {
      var paintSnd = function () { snd.textContent = demoSound ? '🔊' : '🔇'; snd.setAttribute('aria-pressed', demoSound ? 'true' : 'false'); snd.setAttribute('aria-label', demoSound ? 'سكّر صوت الفيديو' : 'شغّل صوت الفيديو'); };
      paintSnd();
      snd.addEventListener('click', function () { demoSound = !demoSound; try { localStorage.setItem('mz_demo_sound', demoSound ? 'on' : 'off'); } catch (e) {} if (!demoSound) stopDemoAudio(); paintSnd(); });
    }

    $('[data-sim-form]').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = e.target.elements.text; var text = input.value.trim();
      if (text && demoActive) newSession();
      if (!text || simBusy) return;
      input.value = '';
      sendToBot(text);
    });

    // The simulated customer: the recorded demo while the form still holds an example (no tokens);
    // otherwise a short live chat about the client's own info.
    $('[data-sim-auto]').addEventListener('click', function () {
      if (simBusy && !demoActive) return;
      newSession();
      var k = demoKey || (isTrial ? pendingEx || savedEx : '');
      if (k && DEMOS[k]) playDemo(k); else autoChat(0, isTrial ? 2 : 4);
    });
    form.addEventListener('input', function () { demoKey = ''; });

    $('[data-bot-approve]').addEventListener('click', function () {
      if (!transcript.some(function (m) { return m.role === 'bot'; })) { simMsg('جرّب البوت بمحادثة وحدة على الأقل قبل ما توافق.'); return; }
      var fake = exampleFields(form);
      if (fake.length) { simMsg('لسا في معلومات من المثال الجاهز، مش من شغلك: ' + fake.map(function (k) { return EX_LABELS[k]; }).join('، ') + '. غيّرها واحفظ قبل ما يبلّش البوت يرد.'); return; }
      if (!window.confirm('متأكد إنك راضي عن ردود البوت؟ بعد الموافقة بنربطه بصفحاتك.')) return;
      sb.rpc('approve_my_bot').then(function (r) {
        if (r.data && r.data.reason === 'subscribe_first') { location.href = '/pricing'; return; }
        if (r.error || !r.data || !r.data.ok) { simMsg('ما زبطت الموافقة. احفظ معلومات شغلك أول، وجرّب كمان مرة.'); return; }
        setBotStatus('approved');
        simMsg(setupState.wa ? 'تمام! البوت صار شغّال على واتساب، وبيرد على زباينك من هلأ 🎉' : 'تمام! البوت جاهز. اربط واتساب أو صفحاتك من تبويب «التشغيل» وبيبلّش يرد.');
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

  // ---- Products: each with its own price, details and photo (products.js) ----
  var products = null;
  function setupProducts(form) {
    if (products || !window.mzProducts) return;
    products = window.mzProducts({
      form: form, root: $('#products'), upload: uploadPhoto, readPhotos: readPhotos,
      persist: function (items, catalog) {
        demoKey = '';
        return sb.from('bot_configs').upsert({ client_id: botClientId, products: items, catalog: catalog, prices: form.elements.prices.value }, { onConflict: 'client_id' });
      }
    });
  }
  function uploadPhoto(file) {
    if (file.size > 15 * 1024 * 1024) return Promise.reject(new Error('الصورة كبيرة كثير. اختار صورة أصغر من 15 ميغا.'));
    return sb.auth.getSession().then(function (r) {
      var uid = r.data && r.data.session && r.data.session.user && r.data.session.user.id;
      if (!uid) throw new Error('سجّل دخول من جديد وجرّب.');
      return shrinkImage(file).then(function (blob) {
        var path = uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.jpg';
        return sb.storage.from('catalog').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false }).then(function (up) {
          if (up.error) throw new Error('ما زبط نرفع الصورة. جرّب كمان مرة.');
          return sb.storage.from('catalog').getPublicUrl(path).data.publicUrl;
        });
      });
    });
  }
  // Product photos → name, colour and what is visible. Prices and sizes are never guessed.
  // How prices should come back, so each product keeps its own details.
  var PRICE_ASK = 'ملاحظة لخانة prices: كل منتج أو خدمة بسطر لحاله بهالشكل: «الاسم: السعر | المقاسات: … | الألوان: … | الخامة: … | التفاصيل: …». اكتب بس المعلومات الموجودة، واحذف الخانة اللي ما إلها معلومة، ولا تخترع.\n\n';
  var PHOTO_ASK = 'هاي صور منتجات، كل صورة منتج واحد. بخانة prices اكتب سطر لكل صورة بالترتيب بهالشكل بالزبط: «صورة 1 | الاسم: اسم قصير بيميّز القطعة | الألوان: اللون الظاهر | الخامة: بس إذا واضحة أو مكتوبة | التفاصيل: وصف قصير للي مبيّن بالصورة، بدون ملاحظات لصاحب المتجر | السعر: بس إذا مكتوب عالصورة | المقاسات: بس إذا مكتوبة». لا تخترع سعر ولا مقاسات ولا خامة، واترك الخانة فاضية.';
  function readPhotos(files) {
    var out = [], parts = [];
    for (var i = 0; i < files.length; i += 4) parts.push([i, files.slice(i, i + 4)]);
    return sb.auth.getSession().then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token;
      return parts.reduce(function (p, part) {
        return p.then(function () { return Promise.all(part[1].map(imgB64)); }).then(function (l) {
          return fetch(READ_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: token, text: PHOTO_ASK, images: l.map(function (d) { return { type: 'image/jpeg', data: d }; }) }) });
        }).then(function (res) { return res.json(); }).then(function (j) {
          String((j.draft && j.draft.prices) || '').split('\n').forEach(function (l) {
            var m = l.match(/صورة\s*([\d٠-٩]+)/); if (!m) return;
            var n = Number(m[1].replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); })), d = {};
            l.split('|').slice(1).forEach(function (x) {
              var c = x.indexOf(':'), k = x.slice(0, c), v = x.slice(c + 1).trim(); if (c < 0 || !v || /^[-–.،]+$/.test(v)) return;
              if (/اسم/.test(k)) d.name = v; else if (/لون|ألوان/.test(k)) d.colors = v; else if (/خامة|قماش/.test(k)) d.material = v; else if (/تفاصيل/.test(k)) d.details = v; else if (/سعر/.test(k)) d.price = v; else if (/مقاس/.test(k)) d.sizes = v;
            });
            if (n >= 1 && n <= part[1].length) out[part[0] + n - 1] = d;
          });
        }, function () {});
      }, Promise.resolve());
    }).then(function () { return out; });
  }
  // Shrinks a photo in the browser before upload (max 1080px, JPEG), so it loads fast on WhatsApp.
  function shrinkImage(file) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type) || typeof createImageBitmap !== 'function') { resolve(file); return; }
      createImageBitmap(file).then(function (bmp) {
        var k = Math.min(1, 1080 / Math.max(bmp.width, bmp.height));
        var cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
        cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
        cv.toBlob(function (bl) { resolve(bl || file); }, 'image/jpeg', 0.82);
      }).catch(function () { resolve(file); });
    });
  }
  // ---- Conversations the bot answered (WhatsApp and website), newest first ----
  function chanIcon(c) { c = String(c || ''); return /واتس|whats/i.test(c) ? '🟢' : (/موقع|web/i.test(c) ? '🌐' : (/انست|إنست|insta/i.test(c) ? '📸' : '💬')); }
  function threadWho(t) {
    var digits = String(t.phone || t.customer_id || '').replace(/@.*/, '').replace(/\D/g, '');
    if (t.name) return t.name;
    if (digits.length >= 8 && !/موقع|web/i.test(String(t.channel || ''))) return '+' + digits;
    return /موقع|web/i.test(String(t.channel || '')) ? 'زائر الموقع' : 'زبون';
  }
  function threadTime(d) {
    try {
      var x = new Date(d), now = new Date();
      if (x.toDateString() === now.toDateString()) return x.toLocaleTimeString('ar-JO-u-nu-latn', { timeZone: 'Asia/Amman', hour: '2-digit', minute: '2-digit' });
      return x.toLocaleDateString('ar-JO-u-nu-latn', { timeZone: 'Asia/Amman', day: 'numeric', month: 'short' });
    } catch (e) { return ''; }
  }
  var threadsCache = [];
  function loadThreads() {
    var box = $('[data-threads]'); if (!box) return;
    sb.rpc('my_threads', { p_limit: 80 }).then(function (r) {
      var rows = (r && r.data) || [];
      threadsCache = rows;
      var q = ($('[data-threads-q]') || {}).value || '';
      renderThreads(rows, q);
      var c = $('[data-threads-count]'); if (c) c.textContent = rows.length ? num(rows.length) + ' محادثة' : '';
    });
  }
  function renderThreads(rows, q) {
    var box = $('[data-threads]'); box.textContent = '';
    q = String(q || '').trim();
    if (q) rows = rows.filter(function (t) { return (threadWho(t) + ' ' + (t.last_body || '') + ' ' + (t.customer_id || '')).indexOf(q) >= 0; });
    if (!rows.length) {
      var e = document.createElement('li'); e.className = 'threads-empty';
      e.textContent = q ? 'ما في محادثات بهالكلمة.' : 'لسا ما في محادثات. أول ما البوت يرد على زبون على واتساب أو موقعك، بتظهر هون.';
      box.appendChild(e); return;
    }
    rows.forEach(function (t) {
      var li = document.createElement('li');
      var b = document.createElement('button'); b.type = 'button'; b.className = 'thread';
      var av = document.createElement('span'); av.className = 'thread-av'; av.textContent = chanIcon(t.channel); av.setAttribute('aria-hidden', 'true'); b.appendChild(av);
      var mid = document.createElement('span'); mid.className = 'thread-mid';
      var nm = document.createElement('b'); nm.textContent = threadWho(t); mid.appendChild(nm);
      var lp = document.createElement('span'); lp.className = 'thread-last';
      lp.textContent = (t.last_role === 'bot' ? '🤖 ' : '') + String(t.last_body || '').replace(/\s+/g, ' ').slice(0, 90);
      mid.appendChild(lp); b.appendChild(mid);
      var rt = document.createElement('span'); rt.className = 'thread-meta';
      rt.textContent = threadTime(t.last_at) + (t.agent > 1 ? ' · وكيل ' + t.agent : '');
      b.appendChild(rt);
      b.addEventListener('click', function () { openThread(t); });
      li.appendChild(b); box.appendChild(li);
    });
  }
  function openThread(t) {
    var view = $('[data-thread-view]'), list = $('[data-threads-list]');
    list.hidden = true; view.hidden = false;
    $('[data-thread-name]').textContent = threadWho(t);
    $('[data-thread-sub]').textContent = (t.channel || '') + (t.agent > 1 ? ' · وكيل ' + t.agent : '') + ' · ' + num(t.messages) + ' رسالة';
    var wa = $('[data-thread-wa]');
    var isWa = /واتس|whats/i.test(String(t.channel || ''));
    var digits = String((isWa ? t.customer_id : t.phone) || t.phone || '').replace(/@.*/, '').replace(/\D/g, '');
    if (/^07\d{8}$/.test(digits)) digits = '962' + digits.slice(1);
    if (digits.length >= 10 && (isWa || t.phone)) { wa.href = 'https://wa.me/' + digits; wa.hidden = false; } else wa.hidden = true;
    var chat = $('[data-thread-chat]'); chat.textContent = 'عم نحمّل…';
    sb.from('bot_messages').select('role,body,created_at').eq('customer_id', t.customer_id)
      .order('created_at', { ascending: true }).limit(400).then(function (r) {
        chat.textContent = '';
        var rows = (r && r.data) || [], lastDay = '';
        rows.forEach(function (m) {
          var day = ''; try { day = new Date(m.created_at).toLocaleDateString('ar-JO-u-nu-latn', { timeZone: 'Asia/Amman', weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) {}
          if (day && day !== lastDay) { var dv = document.createElement('div'); dv.className = 'm note time'; dv.textContent = day; chat.appendChild(dv); lastDay = day; }
          var d = document.createElement('div'); d.className = 'm ' + (m.role === 'bot' ? 'bot' : 'customer');
          d.textContent = m.body;
          var tm = document.createElement('small'); tm.className = 'm-time';
          try { tm.textContent = new Date(m.created_at).toLocaleTimeString('ar-JO-u-nu-latn', { timeZone: 'Asia/Amman', hour: '2-digit', minute: '2-digit' }); } catch (e) {}
          d.appendChild(tm);
          chat.appendChild(d);
        });
        if (!rows.length) chat.textContent = 'ما في رسائل.';
        chat.scrollTop = chat.scrollHeight;
      });
  }
  function setupThreads() {
    if (!$('[data-threads]')) return;
    $('[data-thread-back]').addEventListener('click', function () { $('[data-thread-view]').hidden = true; $('[data-threads-list]').hidden = false; });
    $('[data-threads-refresh]').addEventListener('click', loadThreads);
    var q = $('[data-threads-q]'); if (q) q.addEventListener('input', function () { renderThreads(threadsCache, q.value); });
    loadThreads();
  }

  // ---- Appointments the bot booked ----
  function apptTime(d) {
    try { return new Date(d).toLocaleString('ar-JO-u-nu-latn', { timeZone: 'Asia/Amman', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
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

  // ---- Plan features (from my_bot): knowledge base size, agents, follow-ups, reports ----
  var FEAT = { kb_mb: 5, agents: 1, followups: false, reports: 'basic' };
  var simAgent = 1, agentLabels = {};
  function loadFeatures() {
    return sb.rpc('my_bot').then(function (r) { if (r && r.data && r.data.features) FEAT = r.data.features; }).catch(function () {});
  }

  // ---- Follow-ups and reminders (Growth and Scale) ----
  var FOLLOW = ['followup_enabled', 'followup_hours', 'followup_text', 'reminder_enabled', 'reminder_hours'];
  function setFollow(form, v) {
    FOLLOW.forEach(function (k) {
      var el = form.elements[k]; if (!el || v[k] == null) return;
      if (el.type === 'checkbox') el.checked = !!v[k]; else el.value = String(v[k]);
    });
  }
  function readFollow(form) {
    if (!FEAT.followups) return {};
    return { followup_enabled: !!form.elements.followup_enabled.checked, followup_hours: Number(form.elements.followup_hours.value) || 24,
      followup_text: form.elements.followup_text.value.trim() || null,
      reminder_enabled: !!form.elements.reminder_enabled.checked, reminder_hours: Number(form.elements.reminder_hours.value) || 24 };
  }
  function applyFollowLock() {
    var on = !!FEAT.followups;
    $('[data-follow-lock]').hidden = on;
    $$('[data-follow-fields] input, [data-follow-fields] select, [data-follow-fields] textarea').forEach(function (el) { el.disabled = !on; });
    $('[data-follow-fields]').classList.toggle('is-locked', !on);
  }

  // ---- Knowledge base: files are read here in the browser, only their text is sent ----
  var kbReady = false;
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var libs = {};
  function loadScript(src) {
    if (libs[src]) return libs[src];
    libs[src] = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { delete libs[src]; no(new Error('load')); };
      document.head.appendChild(s);
    });
    return libs[src];
  }
  // First pages as pictures: menus and price tables read far more accurately than their raw text, and scans have no text.
  function pdfPages(f, max) {
    if (max < 1) return Promise.resolve([]);
    return Promise.all([import(CDN + 'pdfjs-dist@4.10.38/build/pdf.min.mjs'), f.arrayBuffer()]).then(function (a) {
      a[0].GlobalWorkerOptions.workerSrc = CDN + 'pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
      return a[0].getDocument({ data: a[1] }).promise;
    }).then(function (doc) {
      var out = [], i = 0, n = Math.min(doc.numPages, max);
      function next() {
        if (++i > n) return out;
        return doc.getPage(i).then(function (p) {
          var v = p.getViewport({ scale: 1 }), k = Math.min(3, 1568 / Math.max(v.width, v.height)), vp = p.getViewport({ scale: k });
          var cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
          return p.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () { out.push(cv.toDataURL('image/jpeg', 0.82).split(',')[1]); return next(); });
        });
      }
      return next();
    });
  }
  function pdfText(buf) {
    return import(CDN + 'pdfjs-dist@4.10.38/build/pdf.min.mjs').then(function (pdfjs) {
      pdfjs.GlobalWorkerOptions.workerSrc = CDN + 'pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
      return pdfjs.getDocument({ data: buf }).promise;
    }).then(function (doc) {
      var out = [], n = Math.min(doc.numPages, 500), i = 0;
      function next() {
        if (++i > n) return out.join('\n\n');
        return doc.getPage(i).then(function (p) { return p.getTextContent(); }).then(function (tc) {
          var line = [], last = null;
          tc.items.forEach(function (it) {
            if (last !== null && Math.abs(it.transform[5] - last) > 2) { out.push(line.join(' ')); line = []; }
            line.push(it.str); last = it.transform[5];
          });
          out.push(line.join(' '));
          return next();
        });
      }
      return next();
    });
  }
  function fileText(f) {
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    if (ext === 'txt' || ext === 'md' || ext === 'csv') return f.text();
    return f.arrayBuffer().then(function (buf) {
      if (ext === 'pdf') return pdfText(buf);
      if (ext === 'docx') return loadScript(CDN + 'mammoth@1.13.1/mammoth.browser.min.js').then(function () {
        return window.mammoth.extractRawText({ arrayBuffer: buf }).then(function (r) { return r.value; });
      });
      if (ext === 'xlsx' || ext === 'xls') return loadScript(CDN + 'xlsx@0.18.5/dist/xlsx.full.min.js').then(function () {
        var wb = window.XLSX.read(buf, { type: 'array' });
        return wb.SheetNames.map(function (n) { return '# ' + n + '\n' + window.XLSX.utils.sheet_to_csv(wb.Sheets[n]); }).join('\n\n');
      });
      throw new Error('type');
    });
  }
  // About 1,200 characters a piece, cut at paragraph or line ends.
  function chunks(text) {
    var t = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    var out = [], parts = t.split(/\n\n|\n/), cur = '';
    parts.forEach(function (p) {
      p = p.trim(); if (!p) return;
      while (p.length > 1500) { if (cur) { out.push(cur); cur = ''; } out.push(p.slice(0, 1200)); p = p.slice(1200); }
      if ((cur + '\n' + p).length > 1200 && cur) { out.push(cur); cur = p; } else cur = cur ? cur + '\n' + p : p;
    });
    if (cur) out.push(cur);
    return out;
  }
  function mb(b) {
    var n = Number(b || 0);
    if (n < 1048576) return Math.max(n ? 1 : 0, Math.round(n / 1024)) + ' KB';
    var m = n / 1048576; return (m < 10 ? m.toFixed(1) : Math.round(m)).toString().replace('.0', '') + ' MB';
  }
  function kbMsg(t) { $('[data-kb-msg]').textContent = t || ''; }
  // Reading the same website or file again replaces what was saved from it, so old prices don't linger.
  function kbReplace(name, bytes, text) {
    return sb.from('kb_docs').select('id').eq('client_id', botClientId).eq('name', name).then(function (r) {
      var old = ((r && r.data) || []).map(function (x) { return x.id; });
      return kbAdd(name, bytes, text).then(function (d) {
        return old.length ? sb.from('kb_docs').delete().in('id', old).then(function () { return d; }) : d;
      });
    });
  }
  function kbAdd(name, bytes, text) {
    var c = chunks(text);
    if (!c.length) return Promise.reject(new Error('empty'));
    var agent = Number(($('[data-kb-agent]') || {}).value || 0);
    return sb.rpc('kb_add', { p_name: name, p_bytes: bytes, p_agent: agent, p_chunks: c }).then(function (r) {
      if (r.error) throw new Error('save');
      if (!r.data || !r.data.ok) throw new Error((r.data && r.data.reason) || 'save');
      return r.data;
    });
  }
  var KB_ERR = { quota: 'خلصت مساحة قاعدة المعرفة بباقتك. احذف ملف أو رقّي باقتك.', empty: 'ما لقينا نص بالملف. إذا الملف صور (سكان)، انسخ النص والصقه تحت.',
    type: 'هاد نوع ملف ما بنقرأه. ارفع PDF أو Word أو Excel أو CSV أو TXT.', 'too many files': 'وصلت لحد عدد الملفات.', 'too big': 'الملف كبير كثير. قسّمه لأكثر من ملف.', load: 'ما قدرنا نفتح الملف هلأ. جرّب كمان شوي.' };
  function loadKb() {
    sb.from('kb_docs').select('id,name,bytes,chars,agent,created_at').order('created_at', { ascending: false }).then(function (r) {
      var rows = (r && r.data) || [], used = 0, box = $('[data-kb-list]'); box.textContent = '';
      rows.forEach(function (d) { used += Number(d.bytes || 0); });
      var lim = Number(FEAT.kb_mb || 5) * 1048576;
      $('[data-kb-usage]').textContent = mb(used) + ' من ' + mb(lim);
      $('[data-kb-fill]').style.width = Math.min(100, Math.round(used / lim * 100)) + '%';
      if (!rows.length) { var e = document.createElement('li'); e.className = 'leads-empty'; e.textContent = 'لسا ما رفعت ملفات.'; box.appendChild(e); return; }
      rows.forEach(function (d) {
        var li = document.createElement('li');
        var b = document.createElement('b'); b.textContent = d.name; li.appendChild(b);
        var s = document.createElement('span');
        s.textContent = ' · ' + mb(d.bytes) + ' · ' + num(d.chars) + ' حرف' + (FEAT.agents > 1 ? ' · ' + (d.agent ? (agentLabels[d.agent] || 'وكيل ' + d.agent) : 'كل الوكلاء') : '');
        li.appendChild(s);
        var x = document.createElement('button'); x.type = 'button'; x.className = 'btn btn-ghost'; x.textContent = 'احذف';
        x.addEventListener('click', function () {
          if (!window.confirm('متأكد بدك تحذف «' + d.name + '»؟ البوت ما رح يجاوب منه بعدها.')) return;
          sb.from('kb_docs').delete().eq('id', d.id).then(function () { loadKb(); });
        });
        li.appendChild(x);
        box.appendChild(li);
      });
    });
  }
  function fillAgentSelect(sel, withAll) {
    if (!sel) return;
    var cur = sel.value; sel.textContent = '';
    if (withAll) { var o0 = document.createElement('option'); o0.value = '0'; o0.textContent = 'كل الوكلاء'; sel.appendChild(o0); }
    for (var i = 1; i <= Number(FEAT.agents || 1); i++) {
      var o = document.createElement('option'); o.value = String(i); o.textContent = agentLabels[i] || (i === 1 ? 'الوكيل الأساسي' : 'وكيل ' + i);
      sel.appendChild(o);
    }
    if (cur) sel.value = cur;
  }
  function setupKb() {
    if (kbReady) return; kbReady = true;
    var many = Number(FEAT.agents || 1) > 1;
    $('[data-kb-agent-wrap]').hidden = !many;
    fillAgentSelect($('[data-kb-agent]'), true);
    loadKb();
    var input = $('[data-kb-file]');
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []); input.value = '';
      var i = 0, okN = 0;
      function next() {
        if (i >= files.length) { if (okN) kbMsg(okN === 1 ? 'تمام، البوت صار بيجاوب من الملف. جرّبه فوق.' : 'تمام، انضافت ' + num(okN) + ' ملفات. جرّب البوت فوق.'); loadKb(); return; }
        var f = files[i++];
        if (f.size > 50 * 1048576) { kbMsg('«' + f.name + '» أكبر من 50 MB. قسّمه.'); return next(); }
        kbMsg('عم نقرأ «' + f.name + '»…');
        fileText(f).then(function (t) { return kbAdd(f.name, f.size, t); }).then(function () { okN++; next(); })
          .catch(function (e) { kbMsg('«' + f.name + '»: ' + (KB_ERR[e.message] || 'ما زبط نضيفه.')); loadKb(); });
      }
      next();
    });
    $('[data-kb-padd]').addEventListener('click', function () {
      var t = $('[data-kb-ptext]').value.trim(), n = $('[data-kb-pname]').value.trim() || 'نص';
      if (!t) { kbMsg('الصق النص أول.'); return; }
      kbAdd(n, new Blob([t]).size, t).then(function () {
        $('[data-kb-ptext]').value = ''; $('[data-kb-pname]').value = '';
        kbMsg('انضاف. البوت صار بيجاوب منه.'); loadKb();
      }).catch(function (e) { kbMsg(KB_ERR[e.message] || 'ما زبط نضيفه.'); });
    });
  }

  // ---- Reports ----
  var repReady = false;
  function pctChange(a, b) {
    if (!b) return a ? '' : '';
    var p = Math.round((a - b) / b * 100);
    return (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p) + '% عن قبل';
  }
  function tile(box, label, val, prev) {
    var d = document.createElement('div');
    var b = document.createElement('b'); b.textContent = num(val); d.appendChild(b);
    var s = document.createElement('span'); s.textContent = label; d.appendChild(s);
    if (prev != null) {
      var c = pctChange(val, prev);
      if (c) { var m = document.createElement('small'); m.className = val >= prev ? 'up' : 'down'; m.textContent = ' ' + c; d.appendChild(document.createElement('br')); d.appendChild(m); }
    }
    box.appendChild(d);
  }
  function loadReport(days) {
    sb.rpc('my_report', { p_days: days }).then(function (r) {
      var j = (r && r.data) || { level: 'basic' };
      var locked = j.level !== 'weekly' && j.level !== 'detailed';
      $('[data-rep-lock]').hidden = !locked; $('[data-rep-body]').hidden = locked;
      $('[data-rep-range]').hidden = j.level !== 'detailed';
      if (locked) return;
      var t = $('[data-rep-tiles]'); t.textContent = '';
      tile(t, 'محادثة', j.conv, j.conv_prev);
      tile(t, 'زبون', j.customers);
      tile(t, 'زبون رجع حكى', j.returning);
      tile(t, 'عميل محتمل', j.leads, j.leads_prev);
      tile(t, 'موعد انحجز', j.appts, j.appts_prev);
      var conv = j.conv ? Math.round(j.leads / j.conv * 100) : 0;
      var d0 = document.createElement('div'); var b0 = document.createElement('b'); b0.textContent = conv + '%'; d0.appendChild(b0);
      var s0 = document.createElement('span'); s0.textContent = 'من المحادثات صاروا عملاء'; d0.appendChild(s0); t.appendChild(d0);
      var box = $('[data-rep-daily]'); box.textContent = '';
      var daily = j.daily || [], max = Math.max.apply(null, daily.map(function (x) { return x.conv; }).concat([1]));
      var every = daily.length > 31 ? 7 : (daily.length > 14 ? 3 : 1);
      daily.forEach(function (x, i) {
        var col = document.createElement('div');
        var cnt = document.createElement('span'); cnt.textContent = daily.length <= 14 && x.conv ? num(x.conv) : '';
        var bar = document.createElement('i'); bar.style.height = Math.round(x.conv / max * 80) + '%';
        var lab = document.createElement('span'); lab.textContent = i % every === 0 ? x.d.slice(8) + '/' + x.d.slice(5, 7) : '';
        col.title = x.d + ': ' + x.conv + ' محادثة، ' + x.leads + ' عميل محتمل، ' + x.appts + ' موعد';
        col.appendChild(cnt); col.appendChild(bar); col.appendChild(lab); box.appendChild(col);
      });
      var det = j.level === 'detailed';
      $('[data-rep-detailed]').hidden = !det;
      if (!det) return;
      var hb = $('[data-rep-hours]'); hb.textContent = '';
      var hrs = j.hours || [], hm = Math.max.apply(null, hrs.concat([1]));
      hrs.forEach(function (n, h) { var i = document.createElement('i'); i.style.height = Math.max(2, Math.round(n / hm * 100)) + '%'; i.title = h + ':00 · ' + n + ' محادثة'; hb.appendChild(i); });
      var lab = hb.nextElementSibling;
      if (!lab || !lab.classList.contains('rep-hours-l')) {
        lab = document.createElement('div'); lab.className = 'rep-hours-l';
        for (var h = 0; h < 24; h++) { var s = document.createElement('span'); s.textContent = h % 3 === 0 ? String(h) : ''; lab.appendChild(s); }
        hb.parentNode.insertBefore(lab, hb.nextSibling);
      }
      var w = $('[data-rep-words]'); w.textContent = '';
      (j.words || []).forEach(function (x) { var s = document.createElement('span'); s.textContent = x; w.appendChild(s); });
      if (!(j.words || []).length) w.textContent = 'لسا ما في طلبات كفاية.';
      var parts = [];
      var ch = j.channels || {}; Object.keys(ch).forEach(function (k) { parts.push(k + ': ' + num(ch[k])); });
      var ag = j.agents || {};
      if (Number(FEAT.agents) > 1) Object.keys(ag).forEach(function (k) { parts.push((agentLabels[k] || (k === '1' ? 'الوكيل الأساسي' : 'وكيل ' + k)) + ': ' + num(ag[k])); });
      $('[data-rep-split]').textContent = parts.length ? 'المحادثات حسب القناة والرقم: ' + parts.join(' · ') : '';
    });
  }
  function setupReports() {
    if (repReady) return; repReady = true;
    loadReport(7);
    $$('[data-rep-range] button').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('[data-rep-range] button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        loadReport(Number(b.getAttribute('data-days')));
      });
    });
  }

  // ---- Extra agents, each with its own WhatsApp number ----
  var AGENT_FIELDS = [['label', 'اسم الوكيل (مثلاً: فرع الزرقاء)', 'input'], ['business_name', 'اسم الشغل', 'input'], ['about', 'عن الشغل', 'area'],
    ['services', 'الخدمات أو المنتجات', 'area'], ['prices', 'الأسعار', 'area'], ['hours', 'ساعات الدوام', 'area'], ['location', 'الموقع والعنوان', 'area'],
    ['booking', 'كيف الزبون بيحجز أو بيطلب؟', 'area'], ['faq', 'أسئلة متكررة وأجوبتها', 'area'], ['rules', 'قواعد خاصة', 'area'], ['handoff_contact', 'لمين يحوّل', 'input']];
  var agentsReady = false;
  function setupSimAgents() {
    var sel = $('[data-sim-agent]');
    sel.hidden = Number(FEAT.agents || 1) < 2;
    fillAgentSelect(sel, false);
    sel.value = String(simAgent);
  }
  function setupAgents() {
    if (agentsReady) return; agentsReady = true;
    var n = Number(FEAT.agents || 1);
    $('[data-agents-lock]').hidden = n > 1; $('[data-agents-note]').hidden = n < 2;
    var sel = $('[data-sim-agent]');
    sel.addEventListener('change', function () { simAgent = Number(sel.value) || 1; newSession(); });
    if (n < 2) return;
    sb.from('bot_agents').select('*').then(function (r) {
      var rows = {}; ((r && r.data) || []).forEach(function (a) { rows[a.slot] = a; if (a.label) agentLabels[a.slot] = a.label; });
      var box = $('[data-agents]'); box.textContent = '';
      for (var slot = 2; slot <= n; slot++) box.appendChild(agentBox(slot, rows[slot] || {}));
      setupSimAgents(); fillAgentSelect($('[data-kb-agent]'), true); loadKb();
    });
  }
  function agentBox(slot, a) {
    var d = document.createElement('details'); d.className = 'agent-box'; if (!a.label) d.open = true;
    var sm = document.createElement('summary'); sm.textContent = (a.label || 'وكيل ' + slot) + ' · رقم واتساب ' + slot; d.appendChild(sm);
    var f = document.createElement('form'); f.className = 'dash-form';
    AGENT_FIELDS.forEach(function (x) {
      var l = document.createElement('label'); l.textContent = x[1];
      var el = document.createElement(x[2] === 'area' ? 'textarea' : 'input'); el.className = 'field'; el.name = x[0];
      if (x[2] === 'area') el.rows = 2;
      el.maxLength = x[0] === 'faq' ? 6000 : 4000;
      if (x[0] !== 'label') el.placeholder = 'فاضي = نفس الوكيل الأساسي';
      if (a[x[0]] != null) el.value = a[x[0]];
      l.appendChild(el); f.appendChild(l);
    });
    var act = document.createElement('div'); act.className = 'dash-actions';
    var sv = document.createElement('button'); sv.className = 'btn btn-primary'; sv.type = 'submit'; sv.textContent = 'احفظ';
    var tr = document.createElement('button'); tr.className = 'btn btn-ghost'; tr.type = 'button'; tr.textContent = 'جرّب هالوكيل';
    var msg = document.createElement('span'); msg.className = 'dash-note'; msg.setAttribute('role', 'status');
    act.appendChild(sv); act.appendChild(tr); act.appendChild(msg); f.appendChild(act);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var row = { client_id: botClientId, slot: slot, updated_at: new Date().toISOString() };
      AGENT_FIELDS.forEach(function (x) { row[x[0]] = f.elements[x[0]].value.trim() || null; });
      sb.from('bot_agents').upsert(row, { onConflict: 'client_id,slot' }).then(function (r) {
        msg.textContent = r.error ? 'ما انحفظ: ' + r.error.message : 'انحفظ.';
        if (!r.error) { agentLabels[slot] = row.label || ''; sm.textContent = (row.label || 'وكيل ' + slot) + ' · رقم واتساب ' + slot; setupSimAgents(); fillAgentSelect($('[data-kb-agent]'), true); }
      });
    });
    tr.addEventListener('click', function () {
      simAgent = slot; setupSimAgents(); newSession();
      showSim();
    });
    d.appendChild(f);
    // This agent's own WhatsApp number
    var wa = document.createElement('div'); wa.className = 'int-block';
    var h = document.createElement('h4'); h.textContent = 'رقم واتساب ' + slot + ' '; var bd = document.createElement('span'); bd.className = 'dash-badge'; bd.setAttribute('data-wa-status', ''); bd.textContent = 'مش مربوط';
    h.appendChild(bd); wa.appendChild(h);
    var q = document.createElement('div'); q.className = 'wa-qr'; q.setAttribute('data-wa-qr', ''); q.hidden = true;
    var img = document.createElement('img'); img.alt = 'رمز QR لربط واتساب'; img.setAttribute('data-wa-img', ''); q.appendChild(img); wa.appendChild(q);
    var a2 = document.createElement('div'); a2.className = 'dash-actions';
    var cb = document.createElement('button'); cb.className = 'btn btn-primary'; cb.type = 'button'; cb.setAttribute('data-wa-connect', ''); cb.textContent = 'اعرض رمز الربط';
    a2.appendChild(cb); wa.appendChild(a2);
    var wm = document.createElement('p'); wm.className = 'dash-note'; wm.setAttribute('data-wa-msg', ''); wm.setAttribute('role', 'status'); wa.appendChild(wm);
    d.appendChild(wa);
    setupWaFor(wa, slot);
    return d;
  }

  // ---- Chat widget for the client's own website ----
  var widgetReady = false;
  function setupWidget() {
    if (widgetReady) return; widgetReady = true;
    var f = $('[data-widget-form]'), code = $('[data-widget-code]'), msg = $('[data-widget-msg]'), wkey = '';
    sb.rpc('my_widget_key').then(function (r) {
      wkey = (r && r.data) || '';
      if (wkey) code.value = '<script src="' + location.origin + '/widget.js" data-key="' + wkey + '" async></' + 'script>';
    });
    sb.from('bot_configs').select('widget_color,widget_greeting,widget_position').eq('client_id', botClientId).maybeSingle().then(function (r) {
      var c = (r && r.data) || {};
      if (c.widget_color) f.elements.widget_color.value = c.widget_color;
      if (c.widget_position) f.elements.widget_position.value = c.widget_position;
      if (c.widget_greeting) f.elements.widget_greeting.value = c.widget_greeting;
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var row = { widget_color: f.elements.widget_color.value, widget_position: f.elements.widget_position.value,
        widget_greeting: f.elements.widget_greeting.value.trim() || null };
      sb.from('bot_configs').update(row).eq('client_id', botClientId).then(function (r) {
        msg.textContent = r.error ? 'ما انحفظ: ' + r.error.message : 'انحفظ. التغيير بيظهر على موقعك بأول زيارة جاية.';
      });
    });
    $('[data-widget-copy]').addEventListener('click', function () {
      code.select();
      try { navigator.clipboard.writeText(code.value); } catch (e) { try { document.execCommand('copy'); } catch (x) {} }
      msg.textContent = 'انتسخ. الصقه بموقعك.';
    });
    $('[data-widget-preview]').addEventListener('click', function () {
      if (!wkey) return;
      var old = document.querySelector('[data-mowazef-widget]'); if (old) old.remove();
      try { delete window['__mzw_' + wkey]; } catch (e) { window['__mzw_' + wkey] = false; }
      var s = document.createElement('script'); s.src = '/widget.js?v=' + Date.now(); s.setAttribute('data-key', wkey); s.setAttribute('data-preview', '1');
      document.body.appendChild(s);
      msg.textContent = 'الزر تحت على ' + (f.elements.widget_position.value === 'left' ? 'اليسار' : 'اليمين') + '. اكتبله كأنك زائر.';
    });
  }

  // ---- WhatsApp: each client links their own number by scanning a QR code (Evolution API via n8n) ----
  // One number per agent: agent 1 is the card above, agents 2 and 3 have their own boxes.
  var WA_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-wa';
  var waReady = false;
  function waCall(action, agent) {
    return sb.auth.getSession().then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token;
      if (!token) throw new Error('signin');
      return fetch(WA_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ token: token, action: action, agent: agent || 1 }) });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) { if (!res.ok) throw new Error(j.error || ('HTTP ' + res.status)); return j; });
    });
  }
  function waShow(root, j) {
    var badge = $('[data-wa-status]', root), box = $('[data-wa-qr]', root), msg = $('[data-wa-msg]', root), btn = $('[data-wa-connect]', root);
    if (j.state === 'open') {
      if (root.id === 'whatsapp') { setupState.wa = true; paintSetup(); }
      badge.textContent = 'مربوط' + (j.number ? ' · ' + j.number : ''); badge.className = 'dash-badge is-wa';
      box.hidden = true; btn.textContent = 'اربط رقم ثاني'; btn.setAttribute('data-linked', '1');
      var ok = setupState.bot === 'approved' || setupState.bot === 'live';
      msg.textContent = ok ? 'واتساب مربوط، والبوت بيرد على زباينك ✓' : 'واتساب مربوط ✓ آخر خطوة: جرّب البوت ووافق عليه من تبويب «البوت» عشان يبلّش يرد.';
      if (root._waTimer) { clearInterval(root._waTimer); root._waTimer = null; }
      return true;
    }
    badge.textContent = 'مش مربوط'; badge.className = 'dash-badge';
    if (j.qr) {
      $('[data-wa-img]', root).src = j.qr; box.hidden = false;
      msg.textContent = 'امسح الرمز خلال دقيقة. إذا انتهى، اكبس «اعرض رمز الربط» كمان مرة.';
    }
    return false;
  }
  function setupWaFor(root, agent) {
    var btn = $('[data-wa-connect]', root);
    waCall('status', agent).then(function (j) { waShow(root, j); }).catch(function () {});
    btn.addEventListener('click', function () {
      btn.disabled = true; $('[data-wa-msg]', root).textContent = 'عم نجهّز رمز الربط…';
      waCall(btn.getAttribute('data-linked') ? 'reset' : 'connect', agent).then(function (j) {
        btn.disabled = false; btn.removeAttribute('data-linked');
        if (waShow(root, j)) return;
        // WhatsApp QR codes expire in about 40 seconds, so keep a fresh one on screen for 3 minutes.
        var n = 0, msg = $('[data-wa-msg]', root);
        if (root._waTimer) clearInterval(root._waTimer);
        root._waTimer = setInterval(function () {
          n++;
          if (n > 45) {
            clearInterval(root._waTimer); root._waTimer = null;
            $('[data-wa-qr]', root).hidden = true;
            msg.textContent = 'انتهى وقت الرمز. اكبس «اعرض رمز الربط» وامسحه أول ما يطلع.';
            return;
          }
          if (n % 6 === 0) {
            waCall('connect', agent).then(function (k) { if (!waShow(root, k)) msg.textContent = 'الرمز بيتجدد لحاله كل كم ثانية. امسحه من واتساب ← الأجهزة المرتبطة ← ربط جهاز.'; }).catch(function () {});
          } else {
            waCall('status', agent).then(function (k) { if (k.state === 'open') waShow(root, k); }).catch(function () {});
          }
        }, 4000);
      }).catch(function (e) {
        btn.disabled = false;
        $('[data-wa-msg]', root).textContent = e.message === 'subscribe_first' ? 'الربط بيتفعّل بعد الاشتراك.'
          : e.message === 'plan_limit' ? 'هالرقم مش ضمن باقتك. رقّي باقتك عشان تضيف أرقام.' : 'ما قدرنا نجهّز الرمز هلأ. جرّب كمان شوي.';
      });
    });
  }
  // How-to for adding Mowazef AI as a partner: a real screen recording when META_VIDEO is set, otherwise an animated walkthrough.
  var META_VIDEO = ''; // real screen recording; set to '' to fall back to the animation
  function setupMetaGuide() {
    var root = $('[data-mg]'); if (!root) return;
    if (META_VIDEO) {
      var v = $('[data-mg-video]', root); v.poster = '/assets/video/meta-partner.jpg'; v.src = META_VIDEO; v.hidden = false;
      $('[data-mg-stage]', root).hidden = true; $('.mg-ctrl', root).hidden = true; return;
    }
    var CAPS = ['1. الإعدادات ← الأشخاص', '2. دعوة أشخاص ← info@mowazefai.com', '3. صلاحية أساسية ← علّم صفحتك', '4. وصول جزئي (الرسائل) ← دعوة'];
    var frames = $$('[data-f]', root), dots = $$('[data-mg-steps] button', root), cap = $('[data-mg-cap]', root), play = $('[data-mg-play]', root);
    var at = 0, timer = null;
    function go(i) {
      at = (i + frames.length) % frames.length;
      frames.forEach(function (f, k) { f.classList.toggle('is-on', k === at); });
      dots.forEach(function (d, k) { d.classList.toggle('is-on', k <= at); });
      cap.textContent = CAPS[at];
    }
    function run() { stop(); timer = setInterval(function () { go(at + 1); }, 3600); play.textContent = '❚❚'; play.setAttribute('aria-label', 'إيقاف'); }
    function stop() { if (timer) clearInterval(timer); timer = null; play.textContent = '▶'; play.setAttribute('aria-label', 'تشغيل'); }
    dots.forEach(function (d, k) { d.addEventListener('click', function () { go(k); stop(); }); });
    play.addEventListener('click', function () { if (timer) stop(); else run(); });
    go(0);
    if (!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) run(); else stop();
  }
  // ---- Facebook Messenger + Instagram: the client adds us in Meta Business Suite, we connect, status shows here ----
  var metaReady = false;
  var META_LABEL = { requested: 'بانتظارنا', in_progress: 'عم نربط', connected: 'مربوط', problem: 'بدنا منك إشي' };
  function paintMeta(row) {
    setupState.meta = !!(row && row.status === 'connected'); paintSetup();
    var badge = $('[data-meta-status]'), track = $('[data-meta-track]'), steps = $('[data-meta-steps]'), note = $('[data-meta-admin]');
    var ok = $('[data-meta-ok]');
    if (!row) { badge.textContent = 'مش مربوط'; badge.className = 'dash-badge'; track.hidden = true; steps.hidden = false; note.hidden = true; ok.hidden = true; return; }
    ok.hidden = !(row.status === 'requested' || row.status === 'in_progress');
    $('b', ok).textContent = row.status === 'in_progress' ? 'عم نربط صفحتك هلأ' : 'وصلنا طلبك ✓';
    badge.textContent = META_LABEL[row.status] || row.status;
    badge.className = 'dash-badge' + (row.status === 'connected' ? ' is-wa' : '');
    track.hidden = false;
    var order = ['requested', 'in_progress', 'connected'], at = order.indexOf(row.status);
    if (row.status === 'problem') at = 0;
    $$('[data-mt]', track).forEach(function (li, i) {
      li.classList.toggle('is-done', i < at || (i === at && row.status === 'connected'));
      li.classList.toggle('is-now', i === at && row.status !== 'connected');
    });
    var d = $('[data-mt-date]', track);
    try { d.textContent = new Date(row.requested_at).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'Asia/Amman' }); } catch (e) { d.textContent = ''; }
    note.hidden = !row.admin_note; note.textContent = row.admin_note || '';
    // Steps stay open while something is still needed from the client.
    steps.hidden = row.status !== 'problem';
    var f = $('form[data-meta-form]');
    if (row.page) f.elements.page.value = row.page;
    if (row.instagram) f.elements.instagram.value = row.instagram;
    $('[data-meta-form] [type=submit]').textContent = row.status === 'problem' ? 'صلّحتها، جرّبوا كمان مرة' : 'خلصت، أضفتكم';
  }
  function loadMeta(cid) {
    sb.from('meta_connects').select('*').eq('client_id', cid).maybeSingle().then(function (r) { paintMeta(r.error ? null : r.data); });
  }
  function setupMeta(cid) {
    if (metaReady || !$('#meta')) return; metaReady = true;
    setupMetaGuide();
    loadMeta(cid);
    $('[data-meta-copy]').addEventListener('click', function () {
      var t = $('[data-meta-email]').textContent, b = this;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
        var old = b.textContent; b.textContent = 'انتسخ ✓'; setTimeout(function () { b.textContent = old; }, 1800);
      }, function () {});
    });
    $('form[data-meta-form]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, m = $('[data-meta-msg]'), btn = f.querySelector('[type=submit]');
      var page = f.elements.page.value.trim(), ig = f.elements.instagram.value.trim();
      if (!page && !ig) { m.textContent = 'اكتب اسم صفحتك أو حساب إنستغرام.'; return; }
      btn.disabled = true; m.textContent = '';
      sb.rpc('request_meta_connect', { p_page: page, p_instagram: ig, p_note: f.elements.note.value.trim() || null }).then(function (r) {
        btn.disabled = false;
        var j = r.data || {};
        if (r.error || !j.ok) {
          m.textContent = j.reason === 'subscribe_first' ? 'الربط بيتفعّل بعد الاشتراك.' : 'ما زبط نبعت الطلب. جرّب كمان شوي.'; return;
        }
        m.textContent = '';
        var okb = $('[data-meta-ok]'); okb.classList.add('is-new');
        loadMeta(cid);
        setTimeout(function () { $('#meta').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300);
      });
    });
  }

  function setupWa() {
    if (waReady) return; waReady = true;
    setupWaFor($('#whatsapp'), 1);
  }

  function say(role, text) { transcript.push({ role: role, text: text }); bubble(role, text); return Promise.resolve(); }

  function callSim(payload) {
    return sb.auth.getSession().then(function (r) {
      var token = r.data && r.data.session && r.data.session.access_token;
      if (!token) throw new Error('signin');
      payload.token = token; payload.session = simSession; payload.agent = simAgent;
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
      if (isTrial && !botReply.own) setTimeout(function () {
        // Trying a ready-made example proves little: point to the client's own business while replies are left.
        if (botReply.own || !savedEx || !(j.remaining > 0)) return;
        botReply.own = true;
        var nb = bubble('note', 'هاد مثال جاهز. جرّبه على محلك إنت: ابعت صورة أسعارك أو رابط موقعك ←');
        nb.style.cursor = 'pointer'; nb.style.textDecoration = 'underline';
        nb.addEventListener('click', function () { goPane('biz'); });
      }, 1800);
      return say('bot', j.reply || '…').then(function () {
        (Array.isArray(j.images) ? j.images : []).slice(0, 3).forEach(function (im) { botPhoto(im.url, im.caption); });
        var L = j.lead;
        if (L && (L.name || L.phone || L.request)) {
          demoNotify({ t: '🔔 عميل جديد من البوت', d: [L.name, L.phone, L.request].filter(Boolean).join(' · ') });
        }
        var B = j.booking;
        if (B && B.slot) {
          demoNotify({ t: '📅 تم حجز موعد جديد', d: [B.slot, B.name, B.service].filter(Boolean).join(' · ') });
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

  // ---- Trial follow-up: once the client has seen the bot work and we have their number,
  // n8n sends them one WhatsApp follow-up, if they consented. Once per person; failures stay silent. ----
  var FOLLOWUP_URL = 'https://blue-wasp-140187.hostingersite.com/webhook/trial-followup';
  var trialSeen = false, userName = '', userPhone = '';
  function sendFollowup() {
    if (!trialSeen || !isTrial || !userPhone || sendFollowup.done) return;
    sendFollowup.done = true;
    // Only for people who ticked the consent box and have not unsubscribed. Any doubt = no message.
    sb.auth.getSession().then(function (r) {
      var u = r.data && r.data.session && r.data.session.user;
      if (!u || (u.user_metadata || {}).marketing_consent !== true) return;
      return sb.from('clients').select('unsubscribed_at').eq('owner_user_id', u.id).limit(1).then(function (c) {
        var row = !c.error && (c.data || [])[0];
        if (row && !row.unsubscribed_at) postFollowup();
      });
    }).catch(function () {});
  }
  function postFollowup() {
    var key = 'mz_followup_sent:' + (userEmail || userPhone);
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, String(Date.now())); } catch (e) {}
    try {
      fetch(FOLLOWUP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: userName, phone: userPhone })
      }).catch(function () {});
    } catch (e) {}
  }

  // ---- The client's own WhatsApp number (so Aya can reach them). Taken from the homepage sign-up, or asked once here. ----
  var phoneChecked = false;
  function checkPhone() {
    if (phoneChecked) return; phoneChecked = true;
    var box = $('form[data-phone-box]'); if (!box) return;
    var fromHome = '';
    try { var ob = JSON.parse(localStorage.getItem('mz_onboard') || 'null'); fromHome = (ob && ob.phone) || ''; } catch (e) {}
    sb.rpc('my_phone').then(function (r) {
      if (r.error) return;
      if (r.data) { userPhone = fromHome || r.data; sendFollowup(); return; }   // already saved
      if (fromHome) {
        sb.rpc('set_my_phone', { p_phone: fromHome }).then(function (s) {
          if (s.data && s.data.ok) { userPhone = fromHome; sendFollowup(); } else box.hidden = false;
        });
        return;
      }
      box.hidden = false;
    });
    box.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('[data-phone-msg]', box), btn = box.querySelector('[type=submit]');
      var typed = box.elements.phone.value.trim();
      btn.disabled = true; m.textContent = '';
      sb.rpc('set_my_phone', { p_phone: typed }).then(function (r) {
        btn.disabled = false;
        if (r.data && r.data.ok) { userPhone = typed; sendFollowup(); m.textContent = 'انحفظ ✓ شكراً!'; setTimeout(function () { box.hidden = true; }, 1500); }
        else m.textContent = 'الرقم مش واضح. اكتبه هيك: 0791234567 أو مع رمز الدولة.';
      });
    });
  }

  // Where this client first came from (Reels, Google...), saved once for the owner dashboard.
  var sourceSent = false;
  function sendSource() {
    if (sourceSent) return; sourceSent = true;
    var src = null;
    try { src = JSON.parse(localStorage.getItem('mz_src') || 'null'); } catch (e) {}
    if (src && src.s) sb.rpc('set_my_source', { p_source: src.s, p_campaign: src.c || null }).then(function () {}, function () {});
  }
  // Saves the sign-up consent box on the client row once (it rides in the user's metadata,
  // so it works even when the email is confirmed on another device).
  var consentSent = false;
  function sendConsent() {
    if (consentSent) return; consentSent = true;
    sb.auth.getSession().then(function (r) {
      var u = r.data && r.data.session && r.data.session.user; if (!u) return;
      var c = (u.user_metadata || {}).marketing_consent;
      if (typeof c !== 'boolean') return;
      var key = 'mz_consent_sent';
      try { if (localStorage.getItem(key) === u.id) return; } catch (e) {}
      sb.rpc('set_my_consent', { p_consent: c }).then(function (s) {
        if (!s.error) { try { localStorage.setItem(key, u.id); } catch (e) {} }
      }, function () {});
    }, function () {});
  }
  function load() {
    sendSource();
    sendConsent();
    checkPhone();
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

  // Coming back from the email link: ?token_hash=... (any device), or an error from an old-style link.
  var qs = new URLSearchParams(location.search), hs = new URLSearchParams(location.hash.replace(/^#/, ''));
  var tokenHash = qs.get('token_hash');
  var linkError = qs.get('error_description') || hs.get('error_description') || qs.get('error') || hs.get('error');
  function cleanUrl() { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
  // New visitors («جرّبه ببلاش») land on «إنشاء حساب»; people who logged in on this device before see «تسجيل الدخول».
  var hasAccount = false;
  try { hasAccount = !!localStorage.getItem('mz_has_account') || !!localStorage.getItem('mz_client_key'); } catch (e) {}
  if (!hasAccount && !qs.get('start') && !tokenHash) setMode('signup');
  // «المتابعة بـ Google» on the homepage lands here.
  if (qs.get('google')) { cleanUrl(); if (!linkError) sb.auth.getSession().then(function (r) { if (!(r.data && r.data.session)) googleIn(); }); }
  if (qs.get('login')) { setMode('signin'); cleanUrl(); }
  if (qs.get('start')) {
    setMode('signup');
    try { var obe = JSON.parse(localStorage.getItem('mz_onboard') || 'null'); if (obe && obe.email) loginForm.elements.email.value = obe.email; } catch (e) {}
    // Signed up from the homepage: the account exists, only the email code is left.
    var verifyEmail = '';
    try { verifyEmail = sessionStorage.getItem('mz_verify') || ''; sessionStorage.removeItem('mz_verify'); } catch (e) {}
    if (verifyEmail) { loginForm.elements.email.value = verifyEmail; codeStep(verifyEmail, 'signup', 'حسابك انعمل. بعتنالك رمز على إيميلك، اكتبه هون وبتكمّل. هاد بس أول مرة.'); }
    // Homepage sign-up with an email that already has an account: the code gets them in.
    var codeEmail = '';
    try { codeEmail = sessionStorage.getItem('mz_code') || ''; sessionStorage.removeItem('mz_code'); } catch (e) {}
    if (codeEmail && !verifyEmail) { setMode('signin'); loginForm.elements.email.value = codeEmail; sendCode(codeEmail, 'هالإيميل إله حساب من قبل 👌 بعتنالك رمز، اكتبه وبتدخل فوراً.'); }
    cleanUrl();
  }
  function linkFailed() {
    show('login');
    loginMsg('رابط الدخول هاد انتهى أو انستعمل قبل (كل إيميل جديد بيلغي اللي قبله). اكتب إيميلك وبنبعتلك رمز جديد.', true);
  }
  var first = tokenHash
    ? sb.auth.verifyOtp({ token_hash: tokenHash, type: qs.get('type') || 'email' }).then(function (r) { cleanUrl(); if (r.error) { linkFailed(); return true; } })
    : Promise.resolve(linkError ? (cleanUrl(), linkFailed(), true) : false);
  first.then(function (failed) {
    return sb.auth.getSession().then(function (r) {
      if (r.data && r.data.session) { userEmail = (r.data.session.user || {}).email || ''; load(); } else if (!failed) show('login');
    });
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
