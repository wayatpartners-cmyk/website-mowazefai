/* Products: every item with its own price, sizes, colours, material, stock and photo.
   Filled from the client's website, from product photos (the bot describes each one), from a pasted list, or by hand.
   The bot reads one "▪" line per product inside the existing "prices" field; photos go to "catalog".
   Used by dashboard.js: window.mzProducts({ form, root, persist, upload, readPhotos, onChange }) */
(function () {
  'use strict';
  var MARK = '▪ ', MAX = 200;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function clean(v, n) { return String(v == null ? '' : v).replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 120); }
  function key(n) { return clean(n).toLowerCase().replace(/[^\u0600-\u06ffa-z0-9]/g, ''); }
  function money(v) { v = clean(v, 60); return /^[\d٠-٩.,٫\s-]+$/.test(v) ? v + ' دينار' : v; }

  window.mzProducts = function (o) {
    var form = o.form, root = o.root, items = [], open = '', busy = '', note = '', timer = null, limit = 24;
    // What customers ask about depends on the business.
    function kind() {
      var t = form.elements.business_type.value;
      if (/مطعم|كافيه|وجبات|حلويات|مشاوي|مناقيش|مطبخ|قهوة/.test(t)) return { sizes: ['الأحجام', 'صغير، وسط، كبير'], material: ['المكونات', 'دجاج، ثومية، مخلل'] };
      if (/عيادة|صالون|مركز|خدمات|مكتب|صيانة|تنظيف|تصوير/.test(t)) return { sizes: ['المدة', 'ساعة'], material: ['شو بيشمل', 'كشف واستشارة'] };
      if (/ملابس|عبا|فستان|أزياء|ازياء|حجاب|أحذية|شنط|بوتيك|متجر/.test(t)) return { sizes: ['المقاسات', 'S، M، L، XL'], colors: ['الألوان', 'أسود، كحلي'], material: ['القماش أو الخامة', 'كريب'] };
      return { sizes: ['المقاسات أو الأحجام', ''], colors: ['الألوان', ''], material: ['الخامة', ''] };
    }
    function line(p) {
      var k = kind();
      return MARK + [p.name + ': ' + (p.price ? money(p.price) : 'السعر مش محدد، حوّل الزبون للمسؤول'), p.sizes && k.sizes[0] + ': ' + p.sizes, p.colors && 'الألوان: ' + p.colors,
        p.material && k.material[0] + ': ' + p.material, p.details, !p.stock && 'خلصت حالياً، لا تاخد طلب عليها'].filter(Boolean).join(' | ');
    }
    // Puts the products in the "prices" field, next to anything else written there (delivery, offers).
    function sync() {
      var rest = form.elements.prices.value.split('\n').filter(function (l) { return l.trim() && l.indexOf(MARK) !== 0; });
      form.elements.prices.value = items.filter(function (p) { return p.name; }).map(line).concat(rest).join('\n');
    }
    function catalog() {
      return items.filter(function (p) { return p.name && p.img; }).slice(0, 40).map(function (p) { return { name: clean(p.name + (p.price ? ' · ' + money(p.price) : '')), img: p.img, link: p.link || '' }; });
    }
    function save() { sync(); clearTimeout(timer); timer = null; return o.persist(items, catalog()).then(function (r) { if (r && r.error) { note = 'ما انحفظت آخر تعديلات. تأكد من النت.'; head(); } return r; }); }
    function later() { sync(); clearTimeout(timer); timer = setTimeout(save, 900); }
    function norm(p) {
      return { id: p.id || 'p' + Math.random().toString(36).slice(2, 9), name: clean(p.name), price: clean(p.price, 60), sizes: clean(p.sizes, 160), colors: clean(p.colors, 160),
        material: clean(p.material), details: clean(p.details, 220), stock: p.stock !== false, img: /^https:\/\//.test(p.img || '') ? p.img : '', link: /^https?:\/\//.test(p.link || '') ? p.link : '' };
    }
    // Same name = same product: new facts win, but nothing the client filled in is emptied.
    function merge(list) {
      var added = 0;
      list.map(norm).forEach(function (n) {
        if (!n.name) return;
        var old = items.filter(function (p) { return key(p.name) === key(n.name); })[0];
        if (old) { ['price', 'sizes', 'colors', 'material', 'details', 'img', 'link'].forEach(function (k) { if (n[k]) old[k] = n[k]; }); old.stock = n.stock; } else if (items.length < MAX) { items.push(n); added++; }
      });
      sync(); draw(); return added;
    }
    // "عباية سودا - 25" / "برجر: 4.5 دينار | الأحجام: وسط" → products. Lines without a clear price are left alone.
    function parse(text, loose) {
      var out = [], left = [];
      String(text || '').split('\n').forEach(function (l) {
        var seg = l.replace(/^[\s•▪*\-–]+/, '').split('|'), m = seg[0].match(/^(.{2,80}?)\s*[:：\-–=]\s*((?:من\s*)?[\d٠-٩][\d٠-٩.,٫]*\s*(?:دينار|ريال|درهم|دولار|جنيه|شيكل|JOD|JD|SAR|AED|\$)?)\s*(.*)$/i)
          || (loose && seg[0].match(/^(.{2,80}?)\s+((?:من\s*)?[\d٠-٩][\d٠-٩.,٫]*\s*(?:دينار|ريال|درهم|دولار|جنيه|شيكل)?)\s*()$/));
        if (!m || /توصيل|شحن|عرض|خصم|تأسيس|سنوي/.test(m[1])) { if (l.trim()) { if (loose && l.trim().length < 80) out.push({ name: l }); else left.push(l); } return; }
        var p = { name: m[1], price: m[2], details: m[3].replace(/^[،,.\s]+/, '') };
        seg.slice(1).forEach(function (s) {
          var kv = s.split(/[:：]/), v = kv.slice(1).join(':').trim(); if (!v) return;
          if (/مقاس|حجم|أحجام|مدة/.test(kv[0])) p.sizes = v; else if (/لون|ألوان/.test(kv[0])) p.colors = v; else if (/قماش|خامة|مكونات|يشمل/.test(kv[0])) p.material = v; else p.details = [p.details, v].filter(Boolean).join('، ');
        });
        out.push(p);
      });
      return { products: out, rest: left };
    }

    // ---- Screen ----
    var bar = el('div', 'pr-bar'), tools = el('div', 'pr-tools'), paste = el('div', 'pr-paste'), grid = el('div', 'pr-grid'), more = el('div');
    function head() {
      bar.textContent = '';
      bar.appendChild(el('h3', '', 'منتجاتك 🛍️' + (items.length ? ' (' + items.length + ')' : '')));
      var np = items.filter(function (p) { return !p.price; }).length;
      bar.appendChild(el('p', 'dash-note', busy || note || (!items.length ? 'كل قطعة بسعرها ومواصفاتها، فالبوت بيجاوب عن كل وحدة بدقة وبيبعت صورتها.'
        : np ? 'ضايل تحط السعر لـ ' + (np === 1 ? 'منتج واحد.' : np === 2 ? 'منتجين.' : np <= 10 ? np + ' منتجات.' : np + ' منتج.') : 'تمام ✓ البوت بيعرف كل منتج بسعره ومواصفاته.')));
      tools.classList.toggle('is-busy', !!busy);
    }
    function field(p, k, label, ph, big) {
      var l = el('label', 'pr-f'); l.appendChild(el('span', '', label)); var i = el(big ? 'textarea' : 'input', 'field'); if (big) i.rows = 2; i.value = p[k]; i.placeholder = ph || '';
      i.addEventListener('input', function () { p[k] = clean(i.value, big ? 220 : 160); later(); }); l.appendChild(i); return l;
    }
    function card(p) {
      var c = el('article', 'pr-card' + (p.stock ? '' : ' is-out')), k = kind(), isOpen = open === p.id;
      var ph = el('label', 'pr-img'); ph.title = 'غيّر الصورة';
      if (p.img) { var im = el('img'); im.src = p.img; im.alt = p.name; im.loading = 'lazy'; ph.appendChild(im); } else ph.appendChild(el('span', '', '📷'));
      var fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true; fi.addEventListener('change', function () { var f = fi.files[0]; if (!f) return; busy = 'عم نرفع الصورة…'; head();
        o.upload(f).then(function (u) { p.img = u; busy = ''; save(); draw(); }, function (e) { busy = ''; note = e.message; head(); }); }); ph.appendChild(fi); c.appendChild(ph);
      var b = el('div', 'pr-body');
      if (isOpen) {
        b.appendChild(field(p, 'name', 'الاسم', 'عباية سودا مطرّزة')); b.appendChild(field(p, 'price', 'السعر', '25 دينار'));
        ['sizes', 'colors', 'material'].forEach(function (x) { if (k[x]) b.appendChild(field(p, x, k[x][0], k[x][1])); });
        b.appendChild(field(p, 'details', 'تفاصيل', 'أي إشي بيسأل عنه الزبون', true)); b.appendChild(field(p, 'link', 'رابط المنتج (اختياري)', 'https://'));
        var st = el('label', 'dash-check'), cb = el('input'); cb.type = 'checkbox'; cb.checked = p.stock; cb.addEventListener('change', function () { p.stock = cb.checked; later(); }); st.appendChild(cb); st.appendChild(document.createTextNode(' متوفر')); b.appendChild(st);
        var f = el('div', 'pr-foot'); f.appendChild(btn('btn btn-primary', 'تم', function () { open = ''; if (!p.name) items = items.filter(function (x) { return x !== p; }); save(); draw(); }));
        f.appendChild(btn('qz-link', 'احذف', function () { items = items.filter(function (x) { return x !== p; }); open = ''; save(); draw(); })); b.appendChild(f);
      } else {
        b.appendChild(el('b', 'pr-name', p.name));
        var pi = el('input', 'field pr-price' + (p.price ? '' : ' is-empty')); pi.value = p.price; pi.placeholder = 'حط السعر'; pi.setAttribute('aria-label', 'سعر ' + p.name);
        pi.addEventListener('input', function () { p.price = clean(pi.value, 60); pi.classList.toggle('is-empty', !p.price); later(); head(); }); b.appendChild(pi);
        var tags = [p.sizes, p.colors, p.material].filter(Boolean); if (!p.stock) tags.unshift('خلصت');
        if (tags.length) b.appendChild(el('p', 'pr-tags', tags.join(' · ')));
        b.appendChild(btn('qz-link', tags.length ? 'عدّل المواصفات' : '+ مقاسات ومواصفات', function () { open = p.id; draw(); }));
      }
      c.appendChild(b); return c;
    }
    function draw() {
      head(); grid.textContent = ''; more.textContent = '';
      items.slice().sort(function (a, b) { return (a.price ? 1 : 0) - (b.price ? 1 : 0); }).slice(0, limit).forEach(function (p) { grid.appendChild(card(p)); });
      if (items.length > limit) more.appendChild(btn('btn btn-ghost', 'اعرض الباقي (' + (items.length - limit) + ')', function () { limit += 48; draw(); }));
      if (o.onChange) o.onChange(items.length);
    }
    function photos(files) {
      files = files.slice(0, 12); if (!files.length || busy) return;
      busy = 'البوت عم يتفرّج على الصور ويوصف كل قطعة… (' + files.length + ')'; note = ''; head();
      Promise.all(files.map(function (f) { return o.upload(f).then(null, function () { return ''; }); })).then(function (urls) {
        return o.readPhotos(files).then(function (seen) { return seen; }, function () { return []; }).then(function (seen) {
          var n = 0;
          urls.forEach(function (u, i) { if (!u) return; var d = seen[i] || {}; d.img = u; d.name = d.name || 'منتج ' + (items.length + 1);
            var nm = d.name, c = 2; while (items.some(function (p) { return key(p.name) === key(d.name); })) d.name = nm + ' ' + c++;
            if (items.length < MAX) { items.unshift(norm(d)); n++; } });
          busy = ''; note = n ? 'ضفنا ' + n + ' من الصور. راجع الأسماء وحط الأسعار 👇' : 'ما قدرنا نرفع الصور. جرّب كمان مرة.'; save(); draw(); note = '';
        });
      });
    }
    (function () {
      var up = el('label', 'btn btn-primary', '📷 ارفع صور المنتجات'), fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.multiple = true; fi.hidden = true;
      fi.addEventListener('change', function () { var l = Array.prototype.slice.call(fi.files); fi.value = ''; photos(l); }); up.appendChild(fi); tools.appendChild(up);
      tools.appendChild(btn('btn btn-ghost', '+ منتج', function () { var p = norm({}); items.unshift(p); open = p.id; draw(); var i = grid.querySelector('input.field'); if (i) i.focus(); }));
      tools.appendChild(btn('btn btn-ghost', 'الصق قائمة', function () { paste.hidden = !paste.hidden; if (!paste.hidden) paste.querySelector('textarea').focus(); }));
      paste.hidden = true; var ta = el('textarea', 'field'); ta.rows = 4; ta.placeholder = 'عباية سودا مطرّزة - 25\nفستان سهرة - 45'; ta.setAttribute('aria-label', 'قائمة المنتجات'); paste.appendChild(ta);
      paste.appendChild(btn('btn btn-primary', 'ضيفهم', function () { var r = parse(ta.value, true); if (!r.products.length) return; merge(r.products); ta.value = ''; paste.hidden = true; save(); }));
      [bar, tools, paste, grid, more].forEach(function (n) { root.appendChild(n); });
      // Enter in a product box must not submit the big form around it.
      root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.stopPropagation(); e.target.blur(); } });
    })();
    draw();
    return {
      load: function (list, cat) {
        items = (Array.isArray(list) ? list : []).map(norm);
        // Photos saved before products existed: "name · price".
        if (!items.length) (Array.isArray(cat) ? cat : []).forEach(function (c) { var s = String(c.name || '').split(' · '); items.push(norm({ name: s[0], price: s.slice(1).join(' '), img: c.img, link: c.link })); });
        limit = 24; draw();
      },
      count: function () { return items.length; }, sync: sync, merge: merge, save: save, parse: parse, line: line
    };
  };
})();
