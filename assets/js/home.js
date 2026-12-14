/* Mowazef AI — homepage loss calculator: an estimate from the visitor's own numbers, computed in the browser only. */
(function () {
  'use strict';
  var root = document.querySelector('[data-calc]');
  if (!root) return;
  var q = function (s) { return root.querySelector(s); };
  var PLAN_JD = 35; // the cheapest plan ($49) in Jordanian dinars, rounded
  var fmt = function (n) { return Math.round(n).toLocaleString('en-US'); };
  var shown = 0, raf = 0;
  function animateTo(target) {
    cancelAnimationFrame(raf);
    var from = shown, t0 = performance.now(), dur = 450;
    (function step(t) {
      var k = Math.min(1, (t - t0) / dur); k = 1 - Math.pow(1 - k, 3);
      shown = from + (target - from) * k;
      q('[data-res="money"]').textContent = fmt(shown);
      if (k < 1) raf = requestAnimationFrame(step);
    })(t0);
  }
  function update() {
    var v = function (k) { return Number(q('[data-in="' + k + '"]').value); };
    var msgs = v('msgs'), late = v('late'), conv = v('conv'), value = v('value');
    q('[data-out="msgs"]').textContent = msgs;
    q('[data-out="late"]').textContent = late + '%';
    q('[data-out="conv"]').textContent = conv + '%';
    q('[data-out="value"]').textContent = value + ' دينار';
    var missed = msgs * 30 * late / 100;
    var customers = missed * conv / 100;
    var money = customers * value;
    q('[data-res="missed"]').textContent = fmt(missed);
    q('[data-res="customers"]').textContent = fmt(customers);
    q('[data-res="money2"]').textContent = fmt(money) + ' دينار';
    var max = Math.max(money, PLAN_JD);
    q('[data-bar="loss"]').style.width = Math.max(4, money / max * 100) + '%';
    q('[data-bar="cost"]').style.width = Math.max(2, PLAN_JD / max * 100) + '%';
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { shown = money; q('[data-res="money"]').textContent = fmt(money); }
    else animateTo(money);
  }
  Array.prototype.forEach.call(root.querySelectorAll('input[type=range]'), function (r) { r.addEventListener('input', update); });
  update();
})();

/* The QR in "how it works" step 3: a decorative pattern (not a real code), drawn once. */
(function () {
  var box = document.querySelector('[data-qr]');
  if (!box) return;
  var N = 21, seed = 7, cells = [];
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (var i = 0; i < N; i++) { cells.push([]); for (var j = 0; j < N; j++) cells[i].push(rnd() < 0.45); }
  function finder(r, c) {
    for (var a = -1; a < 8; a++) for (var b = -1; b < 8; b++) {
      var y = r + a, x = c + b; if (y < 0 || x < 0 || y >= N || x >= N) continue;
      var edge = a === 0 || a === 6 || b === 0 || b === 6, core = a >= 2 && a <= 4 && b >= 2 && b <= 4;
      cells[y][x] = a >= 0 && a <= 6 && b >= 0 && b <= 6 && (edge || core);
    }
  }
  finder(0, 0); finder(0, N - 7); finder(N - 7, 0);
  var d = '';
  for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) if (cells[y][x]) d += 'M' + x + ' ' + y + 'h1v1h-1z';
  box.innerHTML = '<svg class="hu-qr-svg" viewBox="0 0 21 21" shape-rendering="crispEdges" aria-hidden="true"><path fill="#141416" d="' + d + '"/></svg>';
})();

/* "How it works" is a real start: the email, the business type and any files (menu, price list, photos) are kept
   in this browser only (localStorage and IndexedDB), and the dashboard picks them up after sign-up. */
(function () {
  var form = document.querySelector('[data-ob]');
  if (!form) return;
  var filesIn = form.querySelector('[data-ob-files]'), names = form.querySelector('[data-ob-names]'), msg = form.querySelector('[data-ob-msg]');
  var drop = form.querySelector('[data-ob-drop]');
  var picked = [];
  function showNames() {
    if (!picked.length) return;
    names.textContent = picked.map(function (f) { return f.name; }).join('، ');
    drop.classList.add('has-files');
  }
  filesIn.addEventListener('change', function () { picked = Array.prototype.slice.call(filesIn.files || []).slice(0, 8); showNames(); });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('is-over'); }); });
  drop.addEventListener('drop', function (e) {
    e.preventDefault();
    picked = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []).slice(0, 8); showNames();
  });
  function saveFiles(files) {
    return new Promise(function (resolve) {
      if (!files.length || !window.indexedDB) { resolve(); return; }
      try {
        var rq = indexedDB.open('mz_onboard', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('files'); };
        rq.onerror = function () { resolve(); };
        rq.onsuccess = function () {
          try {
            var tx = rq.result.transaction('files', 'readwrite');
            tx.objectStore('files').put(files, 'pending');
            tx.oncomplete = function () { resolve(); }; tx.onerror = function () { resolve(); };
          } catch (e) { resolve(); }
        };
      } catch (e) { resolve(); }
    });
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = String(form.elements.email.value || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'تأكد من الإيميل، في غلط فيه.'; form.elements.email.focus(); return; }
    var typeEl = form.querySelector('input[name=type]:checked');
    var big = picked.filter(function (f) { return f.size > 20 * 1048576; });
    if (big.length) { msg.textContent = '«' + big[0].name + '» كبير كثير. اختار ملف أصغر من 20 ميغا.'; return; }
    try { localStorage.setItem('mz_onboard', JSON.stringify({ email: email, type: typeEl ? typeEl.value : '', files: picked.length, ts: Date.now() })); } catch (err) {}
    msg.textContent = picked.length ? 'تمام، عم نجهّز ملفاتك…' : '';
    saveFiles(picked).then(function () { location.href = '/dashboard?start=1'; });
  });
})();
