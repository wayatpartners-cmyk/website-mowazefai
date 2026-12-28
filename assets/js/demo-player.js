/* Mowazef AI — the homepage's recorded demo: real conversations per business type, with voice notes,
   photos, orders, bookings and the owner's alert. Plays like a video and costs no tokens.
   The same scripts play in the dashboard (assets/js/dashboard.js); keep both in step when editing.
   Under it the visitor can type to the real bot without a sign-up: a few questions a day (api/demo-chat.mjs). */
(function () {
  'use strict';
  var root = document.querySelector('[data-rdemo]');
  if (!root) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var MEDIA = 'https://grqpmmytvjojfyjjjnzr.supabase.co/storage/v1/object/public/demo/';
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
      { voice: { t: 'طيب بدي الفستان مقاس L، وعباية سودا مقاس L كمان. اسمي رنا ورقمي 0791234567، والعنوان إربد شارع الجامعة جنب مجمع الشيخ خليل', d: '0:18' }, f: 'voice' },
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
      { voice: { t: 'مرحبا، ضرسي بوجعني كثير من يومين وما عم بقدر أنام، بدي احجز عند الدكتور بأقرب وقت', d: '0:09' }, f: 'voice' },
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
      { voice: { t: 'بدي فطور عائلي وزيدلي 4 مناقيش زعتر و2 جبنة، على شارع الجامعة عمارة 14 الطابق الثالث. أحمد، 0787654321', d: '0:12' }, f: 'voice' },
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
      { voice: { t: 'خلص بدي القص والصبغة هالمرة، الخميس العصر إذا في مجال. اسمي سارة 0795551234', d: '0:11' }, f: 'voice' },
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
      { voice: { t: 'مرحبا، بدور على شقة إيجار 3 غرف بخلدا أو الصويفية، ميزانيتي لحد 450 بالشهر', d: '0:10' }, f: 'voice' },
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
      { voice: { t: 'إحنا عيلة، أنا وزوجتي وولدين، واحد عمره 4 وواحد 9، وبدنا إشي آخر أسبوع بالشهر', d: '0:09' }, f: 'voice' },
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
      { voice: { t: 'مرحبا، بدي سجّل إنجليزي بس ما بعرف شو مستواي، وبفضّل المسا بعد الشغل', d: '0:07' }, f: 'voice' },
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
  var TYPES = [
    ['store', 'متجر أونلاين', 'متجر لمسة'],
    ['clinic', 'عيادة أسنان', 'عيادة الابتسامة'],
    ['restaurant', 'مطعم', 'بيت الزعتر'],
    ['salon', 'صالون تجميل', 'صالون لمسة جمال'],
    ['realestate', 'عقارات', 'دار للعقارات'],
    ['travel', 'سياحة وسفر', 'رحلات الأفق'],
    ['training', 'مركز تدريب', 'أكاديمية المهارات']
  ];
  var UI = { owner: 'واتساب صاحب الشغل · هلأ', typing: 'عم يكتب…', recording: '🎤 عم يسجّل رسالة صوتية…', sendingPhoto: '📷 عم يبعت صورة…',
    done: '✨ هاد كله بيعمله البوت لحاله، 24 ساعة.', soundOn: '🔊 الصوت شغّال', soundOff: '🔇 شغّل الصوت', play: 'شغّل الرسالة الصوتية',
    live: 'محادثة حيّة · هلأ البوت نفسه بيجاوبك', left: ['', 'ضايلك سؤال واحد', 'ضايلك سؤالين', '3 أسئلة ببلاش'], cta: '▶ اسأله هلأ، بدون تسجيل',
    busy: 'البوت عليه ضغط هلأ. جرّب كمان شوي.', failed: 'ما وصل الرد. ابعت سؤالك كمان مرة.', over: 'خلصت أسئلة التجربة هون.' };
  // One tap instead of thinking of a question. Answers to these are in the example's own info.
  var ASKS = {
    store: ['قديش فستان السهرة؟', 'بتوصلوا لإربد؟ وقديش؟', 'غالي، في خصم؟'],
    clinic: ['قديش التبييض؟ وبيوجع؟', 'فاتحين يوم الجمعة؟', 'ضرسي بوجعني، بدي موعد'],
    restaurant: ['شو عندكم فطور لـ4 أشخاص؟', 'بتوصلوا؟ وقديش؟', 'لأي ساعة فاتحين؟'],
    salon: ['قديش الصبغة؟', 'بدي موعد الخميس', 'البروتين غالي، بيستاهل؟'],
    realestate: ['بدور على شقة إيجار بخلدا', 'قديش عمولتكم؟', 'في شقق مفروشة؟'],
    travel: ['قديش العقبة لعيلة من 4؟', 'السعر شامل الفطور؟', 'كيف بحجز؟'],
    training: ['قديش دورة الإنجليزي؟', 'في شهادة؟', 'بقدر أدفع على دفعات؟']
  };
  var VOICE = 'voice_';
  // The English page loads demo-en.js first and marks the section data-lang="en".
  var EN = root.getAttribute('data-lang') === 'en' && window.MZ_DEMO_EN;
  if (EN) { FEATS = EN.FEATS; DEMOS = EN.DEMOS; TYPES = EN.TYPES; UI = EN.UI; ASKS = EN.ASKS; VOICE = 'voice_en_'; }

  var chat = $('[data-rdemo-chat]', root), tabs = $('[data-rdemo-types]', root), feats = $('[data-rdemo-feats]', root);
  var cap = $('[data-rdemo-cap]', root), nameEl = $('[data-rdemo-name]', root), soundBtn = $('[data-rdemo-sound]', root);
  var replay = $('[data-rdemo-replay]', root);
  var run = 0, cur = 0, auto = true, sound = false, audio = null, timers = [];

  function later(fn, ms) { var my = run; timers.push(setTimeout(function () { if (my === run) fn(); }, reduce ? Math.min(ms, 400) : ms)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function scroll() { chat.scrollTop = chat.scrollHeight; }
  function el(tag, cls, text) { var d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = text; return d; }
  function msg(cls, text) { var d = el('div', 'rm ' + cls, text); d.dir = 'auto'; chat.appendChild(d); scroll(); return d; }
  function photo(cls, src, alt, caption) {
    var d = el('div', 'rm ' + cls + ' rm-photo');
    var im = el('img'); im.src = src; im.alt = alt || ''; im.addEventListener('load', scroll); d.appendChild(im);
    if (caption) { var cs = el('span', '', caption); cs.dir = 'auto'; d.appendChild(cs); }
    chat.appendChild(d); scroll();
  }
  function notify(n) {
    var d = el('div', 'rm rm-notify');
    d.dir = 'auto'; d.appendChild(el('small', '', UI.owner));
    d.appendChild(el('b', '', n.t)); d.appendChild(el('span', '', n.d));
    chat.appendChild(d); scroll();
  }
  function secs(t) { var m = String(t || '0:05').split(':'); return (Number(m[0]) || 0) * 60 + (Number(m[1]) || 0); }
  function fmt(t) { t = Math.max(0, Math.round(t || 0)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }
  function stopAudio() { if (audio) { try { audio.pause(); } catch (e) {} audio = null; } }

  // A voice note: plays the real recording when sound is on, otherwise the wave fills silently for its length.
  function voice(v, key, done) {
    var d = el('div', 'rm rm-you rm-voice');
    var p = el('button', 'rm-play', '▶'); p.type = 'button'; p.setAttribute('aria-label', UI.play); d.appendChild(p);
    var w = el('span', 'rm-wave');
    var bars = [6, 12, 18, 10, 20, 14, 8, 16, 22, 12, 6, 14, 18, 9, 15, 11, 7, 13, 19, 10, 15, 9, 17, 12].map(function (h) { var i = el('i'); i.style.height = h + 'px'; w.appendChild(i); return i; });
    d.appendChild(w);
    var t = el('small', '', v.d); d.appendChild(t);
    chat.appendChild(d); scroll();
    function paint(fr) { bars.forEach(function (b, i) { b.classList.toggle('on', i / bars.length < fr); }); }
    function playIt(withSound, cb) {
      stopAudio(); var finished = false, start = Date.now(), total = secs(v.d);
      p.textContent = '❚❚';
      function end() { if (finished) return; finished = true; p.textContent = '▶'; paint(0); t.textContent = v.d; if (cb) cb(); }
      if (withSound) {
        var a = new Audio(MEDIA + VOICE + key + '.mp3'); audio = a;
        a.addEventListener('loadedmetadata', function () { if (isFinite(a.duration)) total = a.duration; });
        a.addEventListener('timeupdate', function () { if (a.duration) { paint(a.currentTime / a.duration); t.textContent = fmt(a.duration - a.currentTime); } });
        a.addEventListener('ended', end);
        a.addEventListener('error', function () { withSound = false; silent(); });
        var pr = a.play(); if (pr && pr.catch) pr.catch(function () { withSound = false; silent(); });
      } else silent();
      function silent() {
        start = Date.now();
        (function tick() {
          if (finished) return;
          var fr = (Date.now() - start) / 1000 / total; paint(fr); t.textContent = fmt(total * (1 - fr));
          if (fr >= 1) end(); else setTimeout(tick, 120);
        })();
      }
    }
    p.addEventListener('click', function () { setSound(true); playIt(true, null); });
    playIt(sound, done);
  }

  function buildFeats() {
    if (feats.childNodes.length) return;
    FEATS.forEach(function (f) {
      var s = el('span', 'rfeat'); s.setAttribute('data-f', f[0]);
      var i = el('i', '', f[1]); i.setAttribute('aria-hidden', 'true'); s.appendChild(i);
      s.appendChild(document.createTextNode(f[2])); feats.appendChild(s);
    });
  }
  function light(key) {
    var s = $('[data-f="' + key + '"]', feats); if (!s) return;
    $$('.rfeat.now', feats).forEach(function (x) { x.classList.remove('now'); });
    s.classList.add('on', 'now');
    var f = FEATS.filter(function (x) { return x[0] === key; })[0];
    if (cap && f) cap.textContent = f[1] + ' ' + f[2];
  }

  function play(i) {
    run++; clearTimers(); stopAudio();
    cur = i; var key = TYPES[i][0], steps = DEMOS[key] || [];
    $$('button', tabs).forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    if (nameEl) nameEl.textContent = TYPES[i][2];
    live.on = false; root.classList.remove('is-live'); paintAsks();
    chat.textContent = ''; buildFeats();
    feats.classList.add('playing'); $$('.rfeat', feats).forEach(function (x) { x.classList.remove('on', 'now'); });
    if (cap) cap.textContent = '';
    steps.forEach(function (s) { var k = (s.img && s.img.k) || (s.bimg && s.bimg.k); if (k) { var im = new Image(); im.src = MEDIA + 'img_' + k + '.jpg'; } });
    var n = 0, firstBot = true;
    function next() {
      if (n >= steps.length) {
        $$('.rfeat.now', feats).forEach(function (x) { x.classList.remove('now'); });
        if (cap) cap.textContent = UI.done;
        if (auto) later(function () { play((cur + 1) % TYPES.length); }, 5000);
        return;
      }
      var s = steps[n++];
      if (s.t) { msg('rm-time', s.t); if (s.f) light(s.f); later(next, 900); return; }
      if (s.notify) { notify(s.notify); if (s.f) light(s.f); later(next, 1900); return; }
      if (s.bimg) {
        var tb = msg('rm-bot rm-typing', UI.sendingPhoto);
        later(function () { tb.remove(); photo('rm-bot', MEDIA + 'img_' + s.bimg.k + '.jpg', s.bimg.c, s.bimg.c); if (s.f) light(s.f); later(next, 1900); }, 1100);
        return;
      }
      var who = s.b ? 'bot' : 'you';
      var text = s.b || s.c || '';
      var typing = msg('rm-' + who + ' rm-typing', who === 'you' ? (s.voice ? UI.recording : (s.img ? UI.sendingPhoto : UI.typing)) : UI.typing);
      later(function () {
        typing.remove();
        if (s.voice) { if (s.f) light(s.f); voice(s.voice, key, function () { later(next, 700); }); return; }
        if (s.img) photo('rm-you', MEDIA + 'img_' + s.img.k + '.jpg', s.img.t, s.c);
        else msg('rm-' + who, text);
        if (who === 'bot' && firstBot) { firstBot = false; light('reply24'); if (s.f) later(function () { light(s.f); }, 400); }
        else if (s.f) light(s.f);
        later(next, who === 'you' ? 900 : Math.min(2700, 1300 + text.length * 6));
      }, s.voice ? 1600 : Math.min(2300, 800 + text.length * 14));
    }
    next();
  }

  // ---- Ask it yourself: the visitor types and the real bot answers (api/demo-chat.mjs) ----
  // The box shows only once the server says the bot is ready, so nobody types into something that will not answer.
  var live = { box: $('[data-rdemo-live]', root), on: false, busy: false, left: 3, n: 0 };
  var KEEP = 'mz_demo_left';
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function visitorId() {
    if (!live.vid) live.vid = store('mz_demo_vid');
    if (!/^[a-z0-9]{12,16}$/.test(live.vid || '')) { live.vid = (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 16); store('mz_demo_vid', live.vid); }
    return live.vid;
  }
  function paintLeft(n) {
    live.left = n;
    $('[data-rdemo-left]', live.box).textContent = UI.left[Math.min(n, UI.left.length - 1)] || '';
    var over = n <= 0;
    $('[data-rdemo-end]', live.box).hidden = !over;
    $('[data-rdemo-form]', live.box).hidden = over; $('[data-rdemo-asks]', live.box).hidden = over; $('.rdemo-live-t', live.box).hidden = over;
  }
  function paintAsks() {
    if (!live.box) return;
    var box = $('[data-rdemo-asks]', live.box); box.textContent = '';
    (ASKS[TYPES[cur][0]] || []).forEach(function (q) {
      var b = el('button', '', q); b.type = 'button'; b.addEventListener('click', function () { if (live.busy) return; ask(q); b.remove(); }); box.appendChild(b);
    });
  }
  function ask(text) {
    text = String(text || '').trim();
    if (!text || live.busy || live.left <= 0) return;
    auto = false;
    if (!live.on) {   // the recording stops and a clean chat starts
      run++; clearTimers(); stopAudio(); live.on = true; root.classList.add('is-live');
      chat.textContent = ''; feats.classList.remove('playing'); $$('.rfeat.now', feats).forEach(function (x) { x.classList.remove('now'); });
      if (cap) cap.textContent = '';
      msg('rm-time', UI.live);
    }
    msg('rm-you', text);
    var my = run, typing = msg('rm-bot rm-typing', UI.typing), form = $('[data-rdemo-form]', live.box);
    live.busy = true; live.box.classList.add('is-busy');
    try { if (typeof window.gtag === 'function') window.gtag('event', 'demo_ask', { business: TYPES[cur][0], n: ++live.n }); } catch (e) {}
    fetch('/api/demo-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: TYPES[cur][0], vid: visitorId(), text: text }) })
      .then(function (r) { return r.json(); }).catch(function () { return {}; })
      .then(function (j) {
        live.busy = false; live.box.classList.remove('is-busy');
        if (typeof j.left === 'number') { store(KEEP, JSON.stringify({ n: j.left, t: Date.now() })); paintLeft(j.left); }
        if (my !== run) return;            // picked another business meanwhile
        typing.remove();
        if (j.ok) {
          msg('rm-bot', j.reply);
          (j.images || []).forEach(function (im) { photo('rm-bot', im.url, im.caption, im.caption); });
          return;
        }
        msg('rm-time', j.reason === 'busy' ? UI.busy : j.reason === 'limit' ? UI.over : UI.failed);
        if (j.reason !== 'limit' && !form.elements.text.value) form.elements.text.value = text;   // nothing to type again
      });
  }
  if (live.box && window.fetch) {
    var liveForm = $('[data-rdemo-form]', live.box);
    liveForm.addEventListener('submit', function (e) { e.preventDefault(); if (live.busy) return; var t = liveForm.elements.text.value; liveForm.elements.text.value = ''; ask(t); });
    liveForm.elements.text.addEventListener('focus', function () { auto = false; });   // the next business does not start under their hands
    paintAsks();
    fetch('/api/demo-chat').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.ok) return;
      var kept = null; try { kept = JSON.parse(store(KEEP) || 'null'); } catch (e) {}
      paintLeft(kept && Date.now() - kept.t < 864e5 ? kept.n : j.limit);
      live.box.hidden = false;
      $$('[data-demo-cta]').forEach(function (a) { a.textContent = UI.cta; });
    }).catch(function () {});
  }

  // Bring the conversation on screen if the visitor picked a business while it was out of view.
  function showPhone() {
    var r = chat.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight) chat.parentNode.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }
  function setSound(on) {
    sound = !!on;
    if (!sound) stopAudio();
    if (soundBtn) { soundBtn.textContent = sound ? UI.soundOn : UI.soundOff; soundBtn.setAttribute('aria-pressed', sound ? 'true' : 'false'); }
  }
  TYPES.forEach(function (t, i) {
    var b = el('button', 'demo-type', t[1]); b.type = 'button'; b.setAttribute('role', 'tab');
    b.addEventListener('click', function () { auto = false; setSound(true); play(i); showPhone(); });
    tabs.appendChild(b);
  });
  if (soundBtn) soundBtn.addEventListener('click', function () { setSound(!sound); });
  if (replay) replay.addEventListener('click', function () { auto = false; setSound(true); play(cur); });
  setSound(false); buildFeats();
  // Starts once the phone is on screen (silent until the visitor turns the sound on or picks a business).
  var started = false;
  function start() { if (started || !auto) return; started = true; play(0); }  // not if the visitor already picked one
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { io.disconnect(); start(); } }, { threshold: 0.35 });
    io.observe(chat);
  } else start();
})();
