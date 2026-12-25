/* After the bot reads a client's files or website: show what it learned, ask only for what is missing,
   and let the client choose how it replies, including learning their own style from chat screenshots.
   Everything is kept in the existing bot form (choices and style are lines in the "rules" field).
   Used by dashboard.js: window.mzReview({ form, root, save, finish, readStyle, onClose }) */
(function () {
  'use strict';
  var FIELDS = [['business_name', 'اسم الشغل', 'مثلاً: متجر لمسة', 120], ['services', 'شو بتبيع أو بتقدّم', 'كل منتج أو خدمة بسطر', 4000], ['prices', 'الأسعار', 'مثلاً: فستان سهرة 45 دينار', 4000],
    ['hours', 'الدوام', 'السبت للخميس، 10 الصبح لـ 8 المسا', 600], ['location', 'العنوان', 'المنطقة والشارع، أو: أونلاين بس', 600], ['booking', 'كيف الزبون بيطلب أو بيحجز', 'مثلاً: بيبعت الاسم والعنوان والرقم', 1500],
    ['handoff_contact', 'لمين يحوّل إذا ما عرف الجواب', 'الاسم ورقم الواتساب', 200], ['faq', 'أسئلة متكررة', 'س: في تبديل؟ ج: آه خلال 3 أيام', 6000]];
  var OPTIONAL = ['faq'];
  // prefix of the line saved in "rules", the question, and the choices [chip, instruction]
  var CHOICES = [
    ['طول الرد:', 'طول الرد', [['⚡ قصير', 'قصير ومباشر، سطر أو سطرين.'], ['📝 مفصّل', 'مفصّل ويشرح للزبون كل إشي بيهمه.']]],
    ['الإيموجي:', 'إيموجي', [['😊 آه', 'استعمل إيموجي وحدة أو ثنتين بالرد.'], ['🚫 لا', 'بدون أي إيموجي.']]],
    ['البيع:', 'مع الزبون', [['🛍️ يقترح ويبيع', 'اقترح منتجات مناسبة وشجّع الزبون يكمّل الطلب.'], ['💬 يجاوب بس', 'جاوب على قد السؤال، بدون اقتراحات بيع.']]],
    ['إذا ما عرفت الجواب:', 'إذا ما عرف الجواب', [['🙋 يحوّله عليّ', 'لا تخمّن، واحكي للزبون إنك رح تحوّله للمسؤول.'], ['📞 ياخد رقمه', 'لا تخمّن، وخد اسم الزبون ورقمه عشان المسؤول يرجعله.']]]
  ];
  var STYLE = 'أسلوب صاحب الشغل:', SAMPLE = 'مثال من ردودي:', RULES_MAX = 4000;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  window.mzReview = function (o) {
    var form = o.form, root = o.root, busy = false;
    function get(k) { return form.elements[k].value.trim(); }
    function lines() { return form.elements.rules.value.split('\n').filter(function (l) { return l.trim(); }); }
    function ruleOf(p) { var l = lines().filter(function (x) { return x.indexOf(p) === 0; })[0]; return l ? l.slice(p.length).trim() : ''; }
    function setRule(p, v) { form.elements.rules.value = lines().filter(function (x) { return x.indexOf(p) !== 0; }).concat(v ? [p + ' ' + v] : []).join('\n'); }
    function setStyle(list) {
      var keep = lines().filter(function (x) { return x.indexOf(STYLE) !== 0 && x.indexOf(SAMPLE) !== 0; });
      form.elements.rules.value = keep.concat(list).join('\n').slice(0, RULES_MAX);
    }

    function row(f, missing) {
      var r = el('div', 'rv-row' + (missing ? ' is-missing' : '')), k = f[0];
      var head = el('div', 'rv-head'); head.appendChild(el('b', '', (missing ? '' : '✓ ') + f[1])); r.appendChild(head);
      var one = ['business_name', 'handoff_contact', 'hours', 'location'].indexOf(k) >= 0;
      function edit() {
        var i = el(one ? 'input' : 'textarea', 'field'); if (!one) i.rows = Math.min(8, Math.max(2, get(k).split('\n').length)); i.maxLength = f[3];
        i.value = get(k); i.placeholder = f[2]; i.setAttribute('aria-label', f[1]);
        i.addEventListener('input', function () { form.elements[k].value = i.value; });
        return i;
      }
      if (missing) { r.appendChild(edit()); return r; }
      var v = el('p', 'rv-val', get(k)); r.appendChild(v);
      head.appendChild(btn('qz-link', 'عدّل', function () { var i = edit(); r.replaceChild(i, v); this.remove(); i.focus(); }));
      return r;
    }
    function chips(c) {
      var r = el('div', 'rv-pick'); r.appendChild(el('span', '', c[1])); var box = el('div', 'qz-opts'); r.appendChild(box);
      c[2].forEach(function (x) {
        var b = btn('qz-chip', x[0], function () {
          var on = b.getAttribute('aria-pressed') !== 'true'; setRule(c[0], on ? x[1] : '');
          Array.prototype.forEach.call(box.children, function (n) { n.setAttribute('aria-pressed', n === b && on ? 'true' : 'false'); });
        });
        b.setAttribute('aria-pressed', ruleOf(c[0]) === x[1] ? 'true' : 'false'); box.appendChild(b);
      });
      return r;
    }
    function styleBox() {
      var w = el('div', 'rv-style'); w.appendChild(el('b', '', '📸 علّمه يحكي زيك'));
      w.appendChild(el('p', 'dash-note', 'ارفع لحد 4 سكرين شوت من محادثاتك مع الزباين، والبوت بيتعلّم أسلوبك وكلماتك. الأفضل تغطي أسماء الزباين وأرقامهم.'));
      var got = el('div', 'rv-got'), msg = el('p', 'dash-note'); msg.setAttribute('role', 'status');
      function show() {
        got.textContent = ''; var st = ruleOf(STYLE), ex = lines().filter(function (l) { return l.indexOf(SAMPLE) === 0; });
        if (!st && !ex.length) return;
        if (st) got.appendChild(el('p', 'rv-desc', st));
        ex.forEach(function (l) {
          var p = el('p', 'rv-bubble', l.slice(SAMPLE.length).trim());
          var x = btn('rv-x', '×', function () { form.elements.rules.value = lines().filter(function (y) { return y !== l; }).join('\n'); show(); }); x.setAttribute('aria-label', 'احذف هالمثال');
          p.appendChild(x); got.appendChild(p);
        });
      }
      var lab = el('label', 'btn btn-ghost', 'ارفع سكرين شوت'), inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.hidden = true; lab.appendChild(inp);
      inp.addEventListener('change', function () {
        var fl = Array.prototype.slice.call(inp.files || []); inp.value = ''; if (!fl.length || busy) return;
        busy = true; lab.classList.add('is-busy'); msg.textContent = 'عم يتعلّم أسلوبك… حوالي 15 ثانية.';
        o.readStyle(fl).then(function (list) { setStyle(list); show(); msg.textContent = 'تعلّم أسلوبك ✓ احذف أي مثال ما بدك إياه.'; }, function (e) { msg.textContent = e && e.message; })
          .then(function () { busy = false; lab.classList.remove('is-busy'); });
      });
      w.appendChild(got); w.appendChild(lab); w.appendChild(msg); show();
      return w;
    }
    // Short screens: 1 what it learned, 2 the products, 3 how it replies.
    var home = document.querySelector('[data-products-home]'), shop = document.getElementById('products');
    function unhost() { if (home && shop && shop.parentNode !== home) home.appendChild(shop); }
    function draw(step, note) {
      unhost(); root.textContent = '';
      var top = el('div', 'rv-top'); top.appendChild(el('h3', '', step === 1 ? 'هاد اللي تعلّمه البوت 👀' : step === 2 ? 'منتجاتك وأسعارها 🛍️' : 'كيف بدك إياه يرد؟ 🎛️')); top.appendChild(el('span', 'dash-note', step + ' من 3')); root.appendChild(top);
      root.appendChild(el('p', 'dash-note', step === 1 ? (note || 'راجعه بسرعة. البوت بيجاوب زباينك من هالمعلومات.') : step === 2 ? 'كل قطعة بسعرها ومواصفاتها. هاد اللي بيخلّي جوابه دقيق.' : 'اختار اللي بيشبهك. كله اختياري، وبتقدر تغيّره بأي وقت.'));
      var msg = el('p', 'dash-note rv-msg'), nav = el('div', 'qz-nav'); msg.setAttribute('role', 'status');
      if (step === 1) {
        var many = o.products && o.products.count() > 0, skip = many ? ['prices', 'services'] : [];
        var full = FIELDS.filter(function (f) { return get(f[0]) && !(many && f[0] === 'prices'); }), miss = FIELDS.filter(function (f) { return !get(f[0]) && OPTIONAL.indexOf(f[0]) < 0 && skip.indexOf(f[0]) < 0; });
        full.forEach(function (f) { root.appendChild(row(f, false)); });
        if (miss.length) {
          root.appendChild(el('h4', 'rv-h', 'ما لقينا هدول. اكبس وضيفهم:')); var box = el('div', 'qz-opts'), at = el('div', 'rv-added');
          miss.forEach(function (f) { box.appendChild(btn('qz-chip rv-add', '+ ' + f[1], function () { this.remove(); var r = row(f, true); at.appendChild(r); r.querySelector('.field').focus(); })); });
          root.appendChild(box); root.appendChild(at);
        }
        nav.appendChild(btn('btn btn-ghost', 'رجوع', function () { o.save(); api.close(); }));
        nav.appendChild(btn('btn btn-primary', 'كله صح، التالي', function () {
          if (!get('business_name')) { msg.textContent = 'ضايل اسم الشغل بس.'; return; }
          o.save(); go(o.products ? 2 : 3);
        }));
      } else if (step === 2) {
        var host = el('div', 'pr-host'); host.appendChild(shop); root.appendChild(host);
        nav.appendChild(btn('btn btn-ghost', 'السابق', function () { go(1); }));
        nav.appendChild(btn('btn btn-primary', 'التالي', function () { o.products.save(); go(3); }));
      } else {
        var t = el('label', 'rv-tone'); t.appendChild(el('span', '', 'أسلوب الرد')); var sel = form.elements.tone.cloneNode(true); sel.removeAttribute('name'); sel.value = form.elements.tone.value;
        sel.addEventListener('change', function () { form.elements.tone.value = sel.value; }); t.appendChild(sel);
        root.appendChild(styleBox()); var g = el('div', 'rv-grid'); g.appendChild(t); CHOICES.forEach(function (c) { g.appendChild(chips(c)); }); root.appendChild(g);
        nav.appendChild(btn('btn btn-ghost', 'السابق', function () { if (!busy) go(o.products ? 2 : 1); }));
        var done = btn('btn btn-primary', 'جرّبه هلأ 🚀', function () {
          if (busy) return;
          var bad = 'ما انحفظت. تأكد من النت وجرّب كمان مرة.';
          done.disabled = true; msg.textContent = 'عم نحفظ…';
          o.save().then(function (r) { done.disabled = false; if (r && r.error) { msg.textContent = bad; return; } api.close(); o.finish(); }, function () { done.disabled = false; msg.textContent = bad; });
        });
        nav.appendChild(done);
      }
      root.appendChild(nav); root.appendChild(msg);
    }
    function go(step, note) { draw(step, note); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    var api = {
      open: function (note, step) { root.hidden = false; document.documentElement.classList.add('mz-review'); go(step || 1, note); },
      close: function () { unhost(); root.hidden = true; document.documentElement.classList.remove('mz-review'); if (o.onClose) o.onClose(); },
      setStyle: setStyle
    };
    return api;
  };
})();
