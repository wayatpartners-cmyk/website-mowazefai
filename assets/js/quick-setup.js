/* Quick setup: business info as one tap-first question at a time. Each answer decides the next question.
   It only fills the existing bot form fields (services, prices, hours...), so the database stays the same.
   Used by dashboard.js: window.mzQuick({ form, root, clientId, clean, save, finish, setBooking, showAll }) */
(function () {
  'use strict';

  var TYPES = {
    store: { label: '🛍️ متجر', sub: ['ملابس نسائية', 'ملابس رجالية', 'أحذية وشنط', 'مكياج وعناية', 'عطور', 'هدايا وورد', 'إلكترونيات', 'أثاث وديكور'],
      word: 'متجر', items: 'شو أكثر أشياء بتبيعها؟',
      goods: { 'ملابس نسائية': ['فساتين', 'عبايات', 'بلايز', 'تنانير وبناطيل', 'إكسسوارات'], 'ملابس رجالية': ['قمصان', 'بناطيل', 'بدلات', 'تيشيرتات', 'جاكيتات'],
        'أحذية وشنط': ['أحذية نسائية', 'أحذية رجالية', 'شنط', 'أحذية أطفال'], 'مكياج وعناية': ['مكياج', 'عناية بالبشرة', 'عناية بالشعر', 'بكجات هدايا'],
        'عطور': ['عطور رجالية', 'عطور نسائية', 'بخور ودهن عود', 'بكجات هدايا'], 'هدايا وورد': ['بوكيهات ورد', 'بكجات هدايا', 'شوكولاتة', 'بالونات'],
        'إلكترونيات': ['موبايلات', 'سماعات', 'شواحن وكوابل', 'ساعات ذكية', 'صيانة'], 'أثاث وديكور': ['كنب', 'غرف نوم', 'طاولات', 'ديكور', 'تفصيل حسب الطلب'] } },
    restaurant: { label: '🍽️ مطعم أو كافيه', sub: ['وجبات سريعة', 'مشاوي', 'فطور ومناقيش', 'حلويات', 'كافيه', 'مطبخ بيتي'], word: '', items: 'شو أشهر الأصناف عندك؟',
      goods: { 'وجبات سريعة': ['برجر', 'شاورما', 'بيتزا', 'زنجر', 'وجبات أطفال'], 'مشاوي': ['مشاوي مشكلة', 'شيش طاووق', 'كباب', 'فروج مشوي', 'مقبلات'],
        'فطور ومناقيش': ['مناقيش زعتر', 'مناقيش جبنة', 'فول وحمص', 'فلافل', 'فطور عائلي'], 'حلويات': ['كيك', 'كنافة', 'تشيز كيك', 'حلويات شرقية', 'كيك مناسبات'],
        'كافيه': ['قهوة', 'مشروبات باردة', 'عصائر', 'كيك وحلو', 'سندويشات'], 'مطبخ بيتي': ['منسف', 'مقلوبة', 'ورق عنب', 'كبة وسمبوسك', 'عزايم'] } },
    clinic: { label: '🩺 عيادة', sub: ['أسنان', 'جلدية وتجميل', 'أطفال', 'نسائية', 'عيون', 'علاج طبيعي'], word: 'عيادة', items: 'شو الخدمات اللي بتقدّمها؟', books: true,
      goods: { 'أسنان': ['كشفية', 'تنظيف', 'حشوات', 'تبييض', 'تقويم', 'زراعة'], 'جلدية وتجميل': ['كشفية', 'ليزر', 'فيلر', 'بوتوكس', 'تنظيف بشرة'],
        'أطفال': ['كشفية', 'متابعة نمو', 'مطاعيم'], 'نسائية': ['كشفية', 'متابعة حمل', 'سونار'], 'عيون': ['كشفية', 'فحص نظر', 'نظارات', 'عدسات'],
        'علاج طبيعي': ['تقييم أول جلسة', 'جلسة علاج طبيعي', 'مساج علاجي'] } },
    salon: { label: '💇 صالون', sub: ['صالون نسائي', 'صالون رجالي', 'أظافر', 'مكياج وعرايس', 'سبا'], word: '', items: 'شو الخدمات اللي بتقدّمها؟', books: true,
      goods: { 'صالون نسائي': ['قص', 'صبغة', 'بروتين', 'سشوار', 'مكياج', 'أظافر'], 'صالون رجالي': ['حلاقة شعر', 'لحية', 'تنظيف بشرة', 'صبغة'],
        'أظافر': ['مناكير', 'بديكير', 'جل', 'تركيب أظافر'], 'مكياج وعرايس': ['مكياج سهرة', 'مكياج عروس', 'تسريحة', 'باكج عروس'], 'سبا': ['مساج', 'حمام مغربي', 'تنظيف بشرة'] } },
    services: { label: '🧰 خدمات', sub: ['مكتب عقاري', 'سياحة وسفر', 'مركز تدريب', 'صيانة', 'تنظيف', 'تصوير'], word: '', items: 'شو الخدمات اللي بتقدّمها؟', books: true,
      goods: { 'مكتب عقاري': ['شقق للبيع', 'شقق للإيجار', 'أراضي', 'تقييم عقار'], 'سياحة وسفر': ['رحلات داخلية', 'رحلات خارجية', 'عمرة', 'حجز طيران وفنادق'],
        'مركز تدريب': ['دورات لغة', 'برمجة', 'تصميم', 'دورات أطفال'], 'صيانة': ['كشف وتقييم', 'تصليح', 'تركيب', 'صيانة دورية'],
        'تنظيف': ['تنظيف بيوت', 'تنظيف مكاتب', 'تنظيف كنب وسجاد'], 'تصوير': ['تصوير أعراس', 'تصوير منتجات', 'جلسات تصوير'] } },
    other: { label: '✏️ غيره', sub: [], word: '', items: 'شو بتبيع أو بتقدّم؟', goods: {} }
  };
  // Dashboard example keys → types here (so a client who picked an example is not asked again).
  var FROM_EXAMPLE = { store: ['store'], clinic: ['clinic'], restaurant: ['restaurant'], salon: ['salon'],
    realestate: ['services', 'مكتب عقاري'], travel: ['services', 'سياحة وسفر'], training: ['services', 'مركز تدريب'], other: ['other'] };
  var DAYSETS = { 'كل يوم': ['6', '0', '1', '2', '3', '4', '5'], 'السبت للخميس': ['6', '0', '1', '2', '3', '4'], 'الأحد للخميس': ['0', '1', '2', '3', '4'] };
  // [saved value, label, sample reply]. The bot always answers in the customer's own language and dialect.
  var TONES = [['أردنية ودودة', 'ودود وقريب', 'أهلين فيك! آه متوفر مقاس M، وسعره 35 دينار 😊 بتحب أحجزلك إياه؟'],
    ['أردنية رسمية ومحترمة', 'رسمي ومحترم', 'أهلاً وسهلاً بحضرتك. نعم، متوفر مقاس M، وسعره 35 دينار. بتحب نحجزه لحضرتك؟'],
    ['أردنية مختصرة ومباشرة', 'مختصر ومباشر', 'متوفر M، بـ35 دينار. أحجزه إلك؟'],
    ['أردنية مقنعة بتركّز على البيع', 'مقنع وبيّاع', 'ذوقك حلو! هاد من أكثر القطع طلباً، ومتوفر مقاس M بـ35 دينار. بتحب أثبّتلك إياه هلأ وبنرتّب التوصيل؟']];
  window.mzTones = TONES;

  var GOALS = [['سعر', '💬 يجاوب عن الأسعار والأسئلة'], ['طلب', '🛒 ياخد الطلبات'], ['حجز', '📅 يحجز المواعيد'], ['مهتم', '🔔 يبعتلي كل زبون مهتم'], ['بيع', '🛍️ يقنع المتردد ويبيع']];
  var PARTS = ['', 'شغلك', 'معلوماتك', 'البوت تبعك'];
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function hourText(h) {
    h = Number(h); var n = h % 12 || 12;
    return n + ' ' + (h === 24 || h < 5 ? 'بالليل' : h < 12 ? 'الصبح' : h === 12 ? 'الظهر' : h < 17 ? 'العصر' : 'المسا');
  }
  function hhmm(h) { return Number(h) >= 24 ? '23:59' : ('0' + h).slice(-2) + ':00'; }

  window.mzQuick = function (o) {
    var form = o.form, root = o.root, store = 'mz_quick:' + o.clientId;
    var a = {}, at = 0, base = {}, open = false, saving = Promise.resolve(), tick = 0;
    var T = function () { return TYPES[a.type] || TYPES.other; };
    var val = function (k) { return form.elements[k] ? form.elements[k].value.trim() : ''; };
    var money = function (v) { v = String(v || '').trim(); return /[\d٠-٩]$/.test(v) ? v + ' ' + (a.cur || 'دينار') : v; };
    var list = function () { return a.services || []; };
    var shop = function () { return (a.type === 'store' || a.type === 'restaurant') && o.products && !!o.products(); };
    var home = document.querySelector('[data-products-home]'), pcard = document.getElementById('products');
    var trainHome = document.querySelector('[data-train-home]'), train = document.getElementById('train');
    function unhost() { if (home && pcard && pcard.parentNode !== home) home.appendChild(pcard); if (trainHome && train && train.parentNode !== trainHome) trainHome.appendChild(train); }
    var priced = function () { return list().filter(function (s) { return a.prices && String(a.prices[s] || '').trim(); }); };

    // when: is this question relevant? talk: the sample chat shown once it is answered.
    var STEPS = [
      // First of all, the prices: a bot that does not know them is what puts people off. The bot reads the photo, file
      // or website, and most questions after this are not needed.
      { id: 'source', kind: 'source', part: 1, when: function () { return !!train; }, q: 'عندك قائمة أسعار أو منيو؟ 📸', hint: 'ابعت صورة أو ملف أو رابط موقعك، والبوت بيقرأها وبيتعلّم أسعارك لحاله.' },
      { id: 'type', part: 1, kind: 'one', q: 'شو نوع شغلك؟', hint: 'كبسة وحدة، والأسئلة الجاية بتيجي على قد شغلك.',
        opts: function () { return Object.keys(TYPES).map(function (k) { return [k, TYPES[k].label]; }); } },
      { id: 'sub', part: 1, kind: 'one', free: 'أو اكتبه: مثلاً محل ورد', q: function () { return a.type === 'other' ? 'احكيلنا بكلمتين، شو شغلك؟' : 'حلو! أي نوع بالزبط؟'; }, opts: function () { return T().sub; } },
      { id: 'name', part: 1, kind: 'text', q: 'شو اسم شغلك؟', hint: 'زي ما الزباين بيعرفوه.', ph: 'مثلاً: متجر لمسة', must: 'اكتب اسم شغلك عشان البوت يعرّف عن حاله فيه.',
        talk: function () { return ['مرحبا', 'أهلاً وسهلاً، معك ' + a.name + ' 🌷 كيف بقدر أساعدك؟']; } },
      { id: 'goal', kind: 'many', part: 1, q: 'شو أهم إشي بدك البوت يعمله؟', hint: 'اختار اللي بيلزمك، وعليه بيركّز.', opts: function () { return GOALS.filter(function (g) { return g[0] !== 'حجز' || T().books || a.type === 'restaurant' || a.type === 'other'; }).map(function (g) { return g[1]; }); } },
      // Shops: the products themselves, one by one, instead of a vague "what do you sell".
      { id: 'products', kind: 'products', when: function () { return shop(); }, q: 'ضيف منتجاتك 🛍️', hint: 'ارفع صورها والبوت بيوصف كل قطعة لحاله، وإنت بس حط السعر. بتقدر تبلّش بـ 3 وتكمّل بعدين.' },
      { id: 'services', kind: 'many', when: function () { return !shop(); }, free: 'ضيف إشي من عندك', q: function () { return T().items; }, hint: 'اختار اللي عندك، وضيف اللي ناقص.', opts: function () { return T().goods[a.sub] || []; },
        talk: function () { return ['شو عندكم؟', 'عنا ' + list().slice(0, 4).join('، ') + '. شو اللي بيهمك؟']; } },
      { id: 'prices', kind: 'prices', when: function () { return !shop() && list().length > 0; }, q: 'قديش أسعارهم؟', hint: 'أكثر سؤال بيسألوه الزباين. اللي سعره بيختلف اكتب «من 20»، واللي مش متأكد منه اتركه فاضي.',
        talk: function () { var s = priced()[0]; return s ? ['قديش ' + s + '؟', s + ': ' + money(a.prices[s]) + '. بتحب نكمّل؟'] : null; } },
      { id: 'offers', kind: 'text', q: 'عندك عروض أو خصومات هلأ؟ 🏷️', hint: 'البوت بيذكرها للزبون المهتم. إذا ما في، اكبس تخطّى.', ph: 'مثلاً: خصم 20% على العبايات لآخر الشهر',
        talk: function () { return ['في عليها خصم؟', 'آه! عنا هلأ: ' + a.offers + ' 🎉']; } },
      { id: 'delivery', kind: 'one', when: function () { return a.type === 'store' || a.type === 'restaurant'; }, q: 'بتوصّل طلبات؟',
        opts: function () { return [['all', '🚚 آه، لكل المناطق'], ['city', '🛵 بس داخل مدينتي'], ['no', '🏬 لا، استلام بس']]; },
        talk: function () { return a.delivery === 'no' ? ['بتوصّلوا؟', 'حالياً الاستلام من عنا بس 🙏'] : null; } },
      { id: 'fee', kind: 'one', free: 'أو اكتبه: مثلاً عمّان 2، المحافظات 3', when: function () { return (a.type === 'store' || a.type === 'restaurant') && a.delivery && a.delivery !== 'no'; }, q: 'وقديش التوصيل؟',
        opts: function () { return [['مجاني', 'مجاني'], ['1', '1'], ['2', '2'], ['3', '3'], ['حسب المنطقة', 'حسب المنطقة']]; },
        talk: function () { return ['بتوصّلوا؟ وقديش؟', 'آه بنوصّل ' + (a.delivery === 'all' ? 'لكل المناطق' : 'داخل المدينة') + '. التوصيل: ' + money(a.fee) + ' 🚚']; } },
      { id: 'autobook', kind: 'one', when: function () { return !!T().books; }, q: 'بدك البوت يحجز المواعيد لحاله؟', hint: 'بيعرض على الزبون الأوقات الفاضية بس. الحجز التلقائي متوفر بباقة نمو وأعلى.',
        opts: function () { return [['yes', '📅 آه، يحجز لحاله'], ['no', '✋ لا، ياخد الاسم والرقم وأنا بأكد']]; },
        talk: function () { return ['بدي موعد', a.autobook === 'yes' ? 'أكيد! أي يوم بيناسبك؟ وبعرضلك الأوقات الفاضية 📅' : 'أكيد! ابعتلي اسمك ورقمك والوقت المناسب، وبنأكدلك الموعد.']; } },
      { id: 'days', kind: 'hours', q: 'إيمتى بتداوم؟',
        talk: function () { return ['لأي ساعة فاتحين؟', hoursLine()]; } },
      { id: 'city', kind: 'one', free: 'مدينة ثانية', q: 'بأي مدينة؟', opts: function () { return ['عمّان', 'إربد', 'الزرقاء', 'العقبة', 'السلط', 'مادبا', 'الكرك']; } },
      { id: 'place', kind: 'one', q: 'عندك محل بيزوروه الزباين؟', opts: function () { return [['shop', '📍 آه، عندي محل'], ['online', '📱 لا، أونلاين بس']]; },
        talk: function () { return a.place === 'online' ? ['وين محلكم؟', 'إحنا أونلاين، وبنخدمك من هون مباشرة 📱'] : null; } },
      { id: 'address', kind: 'text', when: function () { return a.place === 'shop'; }, q: 'وين بالزبط؟', hint: 'المنطقة والشارع، أو الصق رابط الخريطة.', ph: 'مثلاً: خلدا، شارع وصفي التل',
        talk: function () { return ['وين مكانكم؟', a.address + ' 📍']; } },
      { id: 'pay', kind: 'many', q: 'كيف بيدفعولك؟', opts: function () { return a.type === 'store' || a.type === 'restaurant' ? ['كاش عند الاستلام', 'CliQ', 'بطاقة', 'تحويل بنكي'] : ['كاش', 'CliQ', 'بطاقة', 'تحويل بنكي']; },
        talk: function () { return ['كيف بدفع؟', 'بتقدر تدفع: ' + a.pay.join(' أو ') + '.']; } },
      { id: 'returns', kind: 'one', free: 'أو اكتب سياستك', when: function () { return a.type === 'store'; }, q: 'في تبديل؟', opts: function () { return ['آه، خلال 3 أيام', 'آه، خلال 7 أيام', 'لا، ما في تبديل']; },
        talk: function () { return ['إذا ما ناسبني بقدر أبدّل؟', a.returns + '.']; } },
      { id: 'insurance', kind: 'one', free: 'اكتب أسماء شركات التأمين', when: function () { return a.type === 'clinic'; }, q: 'بتقبلوا تأمين؟', opts: function () { return ['لا، كاش بس', 'آه، بنحكي عن التفاصيل عند الحجز']; },
        talk: function () { return ['بتقبلوا تأمين؟', a.insurance + '.']; } },
      { id: 'botname', kind: 'one', part: 3, free: 'أو اكتب اسم من عندك', q: 'شو بدك نسمّي البوت تبعك؟ 🤖', hint: 'هيك بيعرّف عن حاله للزباين.', opts: function () { return ['سارة', 'ليان', 'ليث', 'آدم', ['none', 'بدون اسم']]; },
        talk: function () { return ['مرحبا', 'أهلاً وسهلاً! ' + (a.botname === 'none' ? 'معك ' + (a.name || 'فريقنا') : 'معك ' + a.botname + (a.name ? ' من ' + a.name : '')) + ' 🌷 كيف بقدر أساعدك؟']; } },
      { id: 'tone', kind: 'one', part: 3, q: 'شو أسلوب الرد اللي بيناسب شغلك؟', hint: 'اللغة واللهجة تلقائي: بيرد على كل زبون بنفس لغته ولهجته.', opts: function () { return TONES.map(function (t) { return [t[0], t[1]]; }); },
        talk: function () { var t = TONES.filter(function (x) { return x[0] === a.tone; })[0]; return t ? ['الفستان الأسود متوفر مقاس M؟ وقديش؟', t[2]] : null; } },
      { id: 'haggle', kind: 'one', part: 3, q: 'إذا الزبون فاوضه عالسعر؟', hint: 'البوت بيلتزم باللي بتختاره.', opts: function () { return [['firm', '🙂 السعر ثابت'], ['me', '🙋 يحوّله عليّ']]; },
        talk: function () { return ['في مجال بالسعر؟', a.haggle === 'firm' ? 'أسعارنا ثابتة وواضحة للكل 🙏' : 'خليني أوصّلك مع المسؤول وبيرد عليك.']; } },
      { id: 'handoff', kind: 'text', part: 3, q: 'آخر سؤال! لمين يحوّل الزبون إذا ما عرف الجواب؟', ph: 'الاسم ورقم الواتساب' }
    ];
    function live() { return STEPS.filter(function (s) { return !s.when || s.when(); }); }
    function answered(s) {
      var v = a[s.id];
      return s.id === 'products' ? o.products().count() > 0 : s.id === 'prices' ? priced().length > 0 : s.id === 'days' ? !!v : Array.isArray(v) ? v.length > 0 : !!String(v == null ? '' : v).trim();
    }
    function hoursLine() { return a.days + '، من ' + hourText(a.from) + ' لـ ' + hourText(a.to) + '.'; }

    // Answers → form fields. A field nobody answered here keeps what the client had saved before.
    function compose() {
      var set = function (k, v) { form.elements[k].value = v; };
      var keep = function (k, prefix) { return (base[k] || '').split('\n').filter(function (l) { return l.trim() && l.indexOf('▪ ') !== 0 && !prefix.some(function (p) { return l.indexOf(p) === 0; }); }); };
      if (a.name) set('business_name', a.name);
      if (a.sub) set('business_type', T().word && a.sub.indexOf(T().word) < 0 ? T().word + ' ' + a.sub : a.sub);
      if (a.city) set('city', a.city);
      if (a.tone) set('tone', a.tone);
      if (a.offers) set('offers', a.offers);
      if (list().length) set('services', list().join('\n'));
      // Saved price lines stay, except those of services priced (or removed) here.
      var p = priced().map(function (s) { return s + ': ' + money(a.prices[s]); })
        .concat(keep('prices', ['التوصيل:'].concat(priced(), base.names.filter(function (n) { return list().indexOf(n) < 0; })).map(function (n) { return n === 'التوصيل:' ? n : n + ':'; })));
      var ships = a.type === 'store' || a.type === 'restaurant';
      if (ships && a.delivery === 'no') p.push('التوصيل: ما في توصيل، استلام بس');
      else if (ships && a.delivery) p.push('التوصيل: ' + (a.delivery === 'all' ? 'لكل المناطق' : 'داخل المدينة بس') + (a.fee ? '، ' + money(a.fee) : ''));
      else p = p.concat((base.prices || '').split('\n').filter(function (l) { return l.indexOf('التوصيل:') === 0; }));
      set('prices', p.join('\n').trim());
      if (a.days) set('hours', hoursLine());
      if (a.place === 'online') set('location', 'أونلاين، ما في محل للزيارة.');
      else if (a.place === 'shop' && a.address) set('location', a.address);
      var b = [];
      if (T().books && a.autobook) b.push(a.autobook === 'yes' ? 'الحجز بموعد، والبوت بيعرض الأوقات الفاضية.' : 'الزبون بيبعت اسمه ورقمه والوقت المناسب، وإحنا بنأكد الموعد.');
      else if (ships && a.delivery) b.push(a.delivery === 'no' ? 'الزبون بيبعت الطلب واسمه ورقمه، وبيستلم من عنا.' : 'الزبون بيبعت الطلب واسمه ورقمه والعنوان.');
      if (a.pay && a.pay.length) b.push('الدفع: ' + a.pay.join(' أو ') + '.');
      if (b.length) set('booking', b.length === 1 && b[0].indexOf('الدفع:') === 0 ? keep('booking', ['الدفع:']).concat(b).join('\n') : b.join('\n'));
      var f = keep('faq', ['س: في تبديل؟', 'س: بتقبلوا تأمين؟']), touched = false;
      if (a.type === 'store' && a.returns) { f.push('س: في تبديل؟ ج: ' + a.returns + '.'); touched = true; }
      if (a.type === 'clinic' && a.insurance) { f.push('س: بتقبلوا تأمين؟ ج: ' + a.insurance + '.'); touched = true; }
      if (touched) set('faq', f.join('\n'));
      var RULES = ['السعر ثابت:', 'إذا الزبون فاوض عالسعر:'];
      if (a.haggle) set('rules', form.elements.rules.value.split('\n').filter(function (l) { return l.trim() && !RULES.some(function (p) { return l.indexOf(p) === 0; }); }).concat(a.haggle === 'firm' ? 'السعر ثابت: لا تعطي أي خصم غير مكتوب.' : 'إذا الزبون فاوض عالسعر: لا توعد بخصم، وحوّله للمسؤول.').join('\n'));
      var line = function (p, v) { set('rules', form.elements.rules.value.split('\n').filter(function (l) { return l.trim() && l.indexOf(p) !== 0; }).concat(v ? [p + ' ' + v] : []).join('\n')); };
      if (a.botname) line('اسمك:', a.botname === 'none' ? '' : a.botname + '. عرّف عن حالك فيه بأول رسالة بس.');
      if (a.goal && a.goal.length) line('مهمتك الأساسية:', a.goal.map(function (g) { return g.replace(/^\S+\s/, ''); }).join('، ') + '.');
      if (a.handoff) set('handoff_contact', a.handoff);
      if (T().books && a.autobook) {
        var wh = null;
        if (a.days) { wh = {}; DAYSETS[a.days].forEach(function (d) { wh[d] = [hhmm(a.from), Number(a.to) <= Number(a.from) ? '23:59' : hhmm(a.to)]; }); }
        o.setBooking(a.autobook === 'yes', wh);
      }
    }
    function remember() { try { localStorage.setItem(store, JSON.stringify({ a: a, id: (live()[at] || {}).id })); } catch (e) {} }
    var status = el('p', 'qz-status'); status.setAttribute('role', 'status');
    function persist() {
      o.clean(); compose(); remember();
      if (!val('business_name')) return Promise.resolve(true);
      var mine = ++tick;
      status.textContent = 'عم نحفظ…';
      saving = saving.then(function () { return o.save(); }).then(function (r) {
        var ok = !(r && r.error);
        if (mine === tick) status.textContent = ok ? 'انحفظ ✓' : 'ما انحفظ آخر جواب. تأكد من النت وكمّل، وبنجرّب كمان مرة.';
        return ok;
      }, function () { if (mine === tick) status.textContent = 'ما انحفظ آخر جواب. تأكد من النت وكمّل، وبنجرّب كمان مرة.'; return false; });
      return saving;
    }

    // ---- Screen ----
    var top = el('div', 'qz-top'), stages = el('ol', 'qz-stages');
    var bar = el('div', 'qz-bar'), fill = el('span'), pct = el('b', 'qz-pct');
    bar.appendChild(fill); top.appendChild(stages); top.appendChild(bar); top.appendChild(pct);
    var card = el('div', 'qz-card'), chat = el('div', 'qz-chat'), nav = el('div', 'qz-nav');
    var back = el('button', 'btn btn-ghost', 'السابق'), skip = el('button', 'btn btn-ghost qz-skip', 'تخطّى'), next = el('button', 'btn btn-primary', 'التالي');
    var tryNow = el('button', 'qz-link', 'بكفّي هيك، جرّب البوت هلأ'), all = el('button', 'qz-link', 'اعرض كل الخانات'), demo = el('button', 'qz-link', '▶ شوف مثال أول');
    [back, skip, next, tryNow, all, demo].forEach(function (b) { b.type = 'button'; });
    nav.appendChild(back); nav.appendChild(skip); nav.appendChild(next);
    var foot = el('div', 'qz-foot'); foot.appendChild(tryNow); foot.appendChild(demo); foot.appendChild(all);
    [top, card, nav, status, chat, foot].forEach(function (n) { root.appendChild(n); });
    chat.setAttribute('aria-live', 'polite');

    function paintChat() {
      // The sample reply for the latest answered question up to this one.
      var ls = live(), t = null;
      for (var i = Math.min(at, ls.length - 1); i >= 0 && !t; i--) if (ls[i].talk && answered(ls[i])) t = ls[i].talk();
      chat.textContent = ''; chat.hidden = !t;
      if (!t) return;
      chat.appendChild(el('small', '', 'مثال: هيك البوت بيستعمل جوابك'));
      chat.appendChild(el('p', 'c', t[0])); chat.appendChild(el('p', 'b', t[1]));
    }
    function paintBar() {
      var ls = live(), n = ls.filter(answered).length, p = Math.round(n / ls.length * 100);
      var part = ls[at].part || 2; stages.textContent = '';
      [1, 2, 3].forEach(function (x) { var l = el('li', x < part ? 'is-done' : x === part ? 'is-now' : '', PARTS[x]); if (x === part) l.setAttribute('aria-current', 'step'); stages.appendChild(l); });
      fill.style.width = p + '%'; pct.textContent = 'بوتك جاهز ' + p + '%';
      demo.hidden = (ls[at].part || 2) !== 1; all.hidden = !demo.hidden;
      tryNow.hidden = (ls[at].part || 2) === 1 || !(val('business_name') && (list().length || val('services') || (shop() && o.products().count()))) || at === ls.length - 1;
    }
    function chip(text, on, fn) {
      var b = el('button', 'qz-chip', text); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.addEventListener('click', fn); return b;
    }
    function input(ph, v, max) { var i = el('input', 'field'); i.type = 'text'; i.placeholder = ph || ''; i.value = v || ''; i.maxLength = max || 200; i.autocomplete = 'off'; return i; }
    function paint(focus) {
      var ls = live(); at = Math.max(0, Math.min(ls.length - 1, at));
      var s = ls[at], title = typeof s.q === 'function' ? s.q() : s.q, box = el('div', 'qz-opts'), first = null;
      unhost(); card.textContent = '';
      var h = el('h4', 'qz-q', title); h.tabIndex = -1; card.appendChild(h);
      if (s.hint) card.appendChild(el('p', 'dash-note', s.hint));
      s.commit = null;
      if (s.kind === 'one') {
        var pairs = s.opts().map(function (x) { return Array.isArray(x) ? x : [x, x]; }), known = pairs.some(function (x) { return x[0] === a[s.id]; });
        pairs.forEach(function (x) {
          box.appendChild(chip(x[1], a[s.id] === x[0], function () {
            if (s.id === 'type' && a.type !== x[0]) { delete a.sub; a.services = base.names.slice(); }
            if (s.id === 'sub' && a.sub !== x[0]) { a.services = base.names.slice(); }
            a[s.id] = x[0]; s.commit = null; go(1);
          }));
        });
        card.appendChild(box);
        if (s.free) {
          var fi = input(s.free, known ? '' : a[s.id]); fi.setAttribute('aria-label', s.free); card.appendChild(fi);
          if (!pairs.length) first = fi;
          s.commit = function () { var v = fi.value.trim(); if (v) { if (s.id === 'sub' && a.sub !== v) a.services = base.names.slice(); a[s.id] = v; } };
        }
      } else if (s.kind === 'many') {
        var cur = a[s.id] = (a[s.id] || []).slice(), names = s.opts().slice();
        cur.forEach(function (x) { if (names.indexOf(x) < 0) names.push(x); });
        var draw = function (x) {
          var b = chip(x, cur.indexOf(x) >= 0, function () {
            var i = cur.indexOf(x); if (i < 0) cur.push(x); else cur.splice(i, 1);
            b.setAttribute('aria-pressed', i < 0 ? 'true' : 'false'); paintNav(); paintBar(); paintChat();
          });
          box.appendChild(b);
        };
        names.forEach(draw); card.appendChild(box);
        if (s.free) {
          var row = el('div', 'qz-add'), ai = input(s.free, '', 120), add = el('button', 'btn btn-ghost', 'ضيف'); add.type = 'button'; ai.setAttribute('aria-label', s.free);
          var push = function () {
            ai.value.split(/[،,\n]/).forEach(function (x) { x = x.trim(); if (x && cur.indexOf(x) < 0) { cur.push(x); if (names.indexOf(x) < 0) { names.push(x); draw(x); } } });
            Array.prototype.forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', cur.indexOf(b.textContent) >= 0 ? 'true' : 'false'); });
            ai.value = ''; paintNav(); paintBar(); paintChat();
          };
          add.addEventListener('click', function () { push(); ai.focus(); });
          ai.addEventListener('keydown', function (e) { if (e.key === 'Enter' && ai.value.trim()) { e.preventDefault(); e.stopPropagation(); push(); } });
          row.appendChild(ai); row.appendChild(add); card.appendChild(row);
          if (!names.length) first = ai;
          s.commit = push;
        }
      } else if (s.kind === 'source') {
        [['have', '📸 آه، صورة أو ملف أو رابط'], ['self', '✍️ لا، بجاوب على كم سؤال']].forEach(function (x) {
          box.appendChild(chip(x[1], a.source === x[0], function () { a.source = x[0]; if (x[0] === 'self') go(1); else { remember(); paint(false); } }));
        });
        card.appendChild(box);
        if (a.source === 'have') { var th = el('div', 'tr-host'); th.appendChild(train); card.appendChild(th); }
      } else if (s.kind === 'products') {
        var host = el('div', 'pr-host'); host.appendChild(pcard); card.appendChild(host); s.commit = function () { if (o.products().count()) o.products().save(); };
      } else if (s.kind === 'text') {
        var ti = input(s.ph, a[s.id], s.id === 'name' ? 120 : 200); ti.setAttribute('aria-label', title); card.appendChild(ti); first = ti;
        ti.addEventListener('input', function () { a[s.id] = ti.value.trim(); paintNav(); paintChat(); });
        s.commit = function () { a[s.id] = ti.value.trim(); };
      } else if (s.kind === 'prices') {
        a.prices = a.prices || {};
        var curBox = el('div', 'qz-opts qz-cur');
        ['دينار', 'ريال', 'درهم', 'دولار'].forEach(function (c) {
          curBox.appendChild(chip(c, (a.cur || 'دينار') === c, function () {
            a.cur = c; Array.prototype.forEach.call(curBox.children, function (b) { b.setAttribute('aria-pressed', b.textContent === c ? 'true' : 'false'); }); paintChat();
          }));
        });
        card.appendChild(curBox);
        list().forEach(function (x) {
          var l = el('label', 'qz-price'); l.appendChild(el('span', '', x));
          var pi = input('السعر', a.prices[x], 60); pi.addEventListener('input', function () { a.prices[x] = pi.value.trim(); paintNav(); paintBar(); paintChat(); });
          l.appendChild(pi); card.appendChild(l); if (!first) first = pi;
        });
      } else if (s.kind === 'hours') {
        var f = el('select', 'field'), t = el('select', 'field');
        for (var i = 5; i <= 23; i++) { f.appendChild(new Option(hourText(i), i)); }
        for (i = 8; i <= 24; i++) { t.appendChild(new Option(hourText(i), i)); }
        [1, 2, 3].forEach(function (x) { t.appendChild(new Option(hourText(x), x)); });
        f.value = a.from || 10; t.value = a.to || 20; f.setAttribute('aria-label', 'من الساعة'); t.setAttribute('aria-label', 'لحد الساعة');
        var read = function () { a.from = f.value; a.to = t.value; paintChat(); };
        Object.keys(DAYSETS).forEach(function (d) {
          box.appendChild(chip(d, a.days === d, function () {
            a.days = d; read(); Array.prototype.forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', b.textContent === d ? 'true' : 'false'); }); paintNav(); paintBar();
          }));
        });
        card.appendChild(box);
        var hr = el('div', 'qz-hours'); hr.appendChild(el('span', '', 'من')); hr.appendChild(f); hr.appendChild(el('span', '', 'لـ')); hr.appendChild(t); card.appendChild(hr);
        f.addEventListener('change', read); t.addEventListener('change', read);
      }
      paintNav(); paintBar(); paintChat();
      card.classList.remove('is-in'); void card.offsetWidth; card.classList.add('is-in');
      if (focus) {
        (first || h).focus({ preventScroll: true });
        var r = root.getBoundingClientRect(); if (r.top < 60 || r.top > window.innerHeight * .6) window.scrollTo({ top: window.scrollY + r.top - 90, behavior: 'smooth' });
      }
    }
    function paintNav() {
      var ls = live(), s = ls[at], last = at === ls.length - 1;
      back.hidden = at === 0; skip.hidden = !!s.must || last || answered(s);
      next.textContent = last ? 'احفظ وجرّب البوت' : 'التالي';
    }
    function go(step) {
      var s = live()[at];
      if (step > 0) {
        if (s.commit) s.commit();
        if (s.must && !answered(s)) { status.textContent = s.must; return; }
        var end = at === live().length - 1;
        if (end) { finish(); return; }
        at += 1;
        if (s.id === 'source') skipKnown();
        persist();
      } else at -= 1;
      remember(); paint(true);
    }
    // What is known already (the business type picked on the homepage) is not asked again.
    function skipKnown() { while (at < live().length - 1 && answered(live()[at])) at += 1; }
    function finish() {
      var s = live()[at]; if (s.commit) s.commit();
      next.disabled = tryNow.disabled = true;
      persist().then(function (ok) {
        next.disabled = tryNow.disabled = false;
        if (ok && val('business_name')) o.finish(); else if (ok) { at = live().map(function (x) { return x.id; }).indexOf('name'); paint(true); status.textContent = 'ضايل اسم شغلك بس.'; }
      });
    }
    next.addEventListener('click', function () { go(1); });
    skip.addEventListener('click', function () { var s = live()[at]; s.commit = null; if (at < live().length - 1) at += 1; remember(); paint(true); });
    back.addEventListener('click', function () { go(-1); });
    tryNow.addEventListener('click', finish);
    demo.addEventListener('click', function () { o.example({ services: /عقار/.test(a.sub) ? 'realestate' : /سياحة/.test(a.sub) ? 'travel' : /تدريب/.test(a.sub) ? 'training' : 'store', other: 'store' }[a.type] || a.type || 'store'); });
    all.addEventListener('click', function () { var s = live()[at]; if (s.commit) s.commit(); persist(); api.close(); o.showAll(); });
    root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !(pcard && pcard.contains(e.target))) { e.preventDefault(); go(1); } });

    var api = {
      isOpen: function () { return open; },
      // example: key of the ready-made example the client picked, if any.
      open: function (example, focus) {
        o.clean();
        ['prices', 'booking', 'faq', 'rules'].forEach(function (k) { base[k] = val(k); });
        a = {}; at = 0;
        base.names = val('services').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
        // Saved info from before: start from it, so nothing is typed twice or lost.
        if (base.names.length || base.prices) { a.name = val('business_name'); a.services = base.names.slice(); }
        try { var sv = JSON.parse(localStorage.getItem(store) || 'null'); if (sv && sv.a) { a = sv.a; var w = live().map(function (x) { return x.id; }).indexOf(sv.id); at = w > 0 ? w : 0; } } catch (e) {}
        if (base.names.length) a.services = base.names.slice();
        var m = FROM_EXAMPLE[example];
        if (m && !a.type) { a.type = m[0]; if (m[1]) a.sub = m[1]; if (live()[0].id !== 'source') skipKnown(); }
        open = true; root.hidden = false; paint(!!focus);
      },
      close: function () { unhost(); open = false; root.hidden = true; }
    };
    return api;
  };
})();
