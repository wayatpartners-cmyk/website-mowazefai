/* Mowazef AI — website chat widget.
   <script src="https://www.mowazefai.com/widget.js" data-key="w_..." async></script>
   The bot answers from the business's own info, captures leads and books appointments, like on WhatsApp. */
(function () {
  'use strict';
  var script = document.currentScript || (function () {
    var s = document.querySelectorAll('script[src*="widget.js"][data-key]'); return s[s.length - 1];
  })();
  if (!script) return;
  var KEY = String(script.getAttribute('data-key') || '');
  if (!/^w_[a-f0-9]{24}$/.test(KEY) || window['__mzw_' + KEY]) return;
  window['__mzw_' + KEY] = true;
  var PREVIEW = script.getAttribute('data-preview') === '1';
  var API = 'https://blue-wasp-140187.hostingersite.com/webhook/mowazef-web';
  var STORE = 'mzw_' + KEY;

  function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {} }
  var state = load();
  if (!state.vid) { state.vid = Math.random().toString(36).slice(2) + Date.now().toString(36); save(state); }
  state.msgs = state.msgs || [];

  function call(body) {
    body.key = KEY; body.vid = state.vid;
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }

  call({ action: 'config' }).then(function (cfg) {
    if (!cfg || cfg._status !== 200 || !cfg.name) return;
    if (!cfg.live && !PREVIEW) return;
    build(cfg);
  }).catch(function () {});

  function build(cfg) {
    var color = /^#[0-9a-fA-F]{6}$/.test(cfg.color || '') ? cfg.color : '#e8443a';
    var side = cfg.position === 'left' ? 'left' : 'right';
    var host = document.createElement('div');
    host.setAttribute('data-mowazef-widget', '');
    host.style.cssText = 'position:fixed;z-index:2147483000;bottom:0;' + side + ':0;';
    document.body.appendChild(host);
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var css = '' +
      ':host,*{box-sizing:border-box}' +
      '.w{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a}' +
      '.btn{position:fixed;bottom:20px;' + side + ':20px;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;background:' + color + ';color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.22);display:flex;align-items:center;justify-content:center;transition:transform .15s}' +
      '.btn:hover{transform:scale(1.06)}.btn svg{width:28px;height:28px}' +
      '.tip{position:fixed;bottom:92px;' + side + ':20px;max-width:240px;background:#fff;border-radius:14px;padding:10px 14px;box-shadow:0 8px 24px rgba(0,0,0,.16);cursor:pointer;direction:rtl}' +
      '.tip b{display:block;font-size:13px;color:#666;font-weight:600}.tip .x{position:absolute;top:2px;' + (side === 'right' ? 'left' : 'right') + ':8px;border:0;background:none;color:#999;cursor:pointer;font-size:16px}' +
      '.p{position:fixed;bottom:92px;' + side + ':20px;width:370px;max-width:calc(100vw - 24px);height:560px;max-height:calc(100vh - 112px);background:#fff;border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.25);display:flex;flex-direction:column;overflow:hidden;direction:rtl}' +
      '.h{background:' + color + ';color:#fff;padding:14px 16px;display:flex;align-items:center;gap:10px}' +
      '.av{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;font-weight:700}' +
      '.h b{display:block;font-size:16px}.h small{opacity:.9;font-size:12px}.h .c{margin-inline-start:auto;border:0;background:none;color:#fff;font-size:22px;cursor:pointer;line-height:1}' +
      '.m{flex:1;overflow-y:auto;padding:14px;background:#f6f6f7;display:flex;flex-direction:column;gap:8px}' +
      '.b{max-width:82%;padding:9px 13px;border-radius:16px;white-space:pre-wrap;word-wrap:break-word;unicode-bidi:plaintext}' +
      '.b.bot{background:#fff;align-self:flex-start;border-top-right-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,.06)}' +
      '.b.pic{padding:4px}.b.pic img{display:block;width:220px;max-width:100%;max-height:260px;object-fit:cover;border-radius:10px}.b.pic span{display:block;padding:4px 6px 2px;font-size:13px}' +
      '.b.me{background:' + color + ';color:#fff;align-self:flex-end;border-top-left-radius:4px}' +
      '.b a{color:inherit;text-decoration:underline}.b.typing{color:#888}' +
      '.note{font-size:12px;color:#888;text-align:center}' +
      '.f{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fff}' +
      '.f input{flex:1;border:1px solid #ddd;border-radius:22px;padding:10px 14px;font:inherit;outline:none;direction:rtl}' +
      '.f input:focus{border-color:' + color + '}' +
      '.f button{width:42px;height:42px;border-radius:50%;border:0;background:' + color + ';color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
      '.f button:disabled{opacity:.5}.f svg{width:20px;height:20px;transform:scaleX(-1)}' +
      '.by{font-size:11px;color:#999;text-align:center;padding:0 0 8px;background:#fff}.by a{color:#999}' +
      '@media (max-width:480px){.p{bottom:0;' + side + ':0;width:100vw;max-width:100vw;height:100%;max-height:100%;border-radius:0}}';
    var wrap = document.createElement('div'); wrap.className = 'w';
    var st = document.createElement('style'); st.textContent = css;
    root.appendChild(st); root.appendChild(wrap);

    var CHAT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.4 1.1 4.6 3 6.2L4 21l3.7-1.8c1.3.4 2.8.7 4.3.7 5.5 0 10-3.9 10-8.7S17.5 3 12 3z"/></svg>';
    var SEND = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z"/></svg>';

    var btn = document.createElement('button'); btn.className = 'btn'; btn.type = 'button';
    btn.setAttribute('aria-label', 'محادثة مع ' + cfg.name); btn.innerHTML = CHAT;
    wrap.appendChild(btn);

    var panel = document.createElement('div'); panel.className = 'p'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'محادثة مع ' + cfg.name);
    var head = document.createElement('div'); head.className = 'h';
    var av = document.createElement('div'); av.className = 'av'; av.textContent = String(cfg.name).trim().charAt(0) || '؟';
    var ttl = document.createElement('div');
    var nm = document.createElement('b'); nm.textContent = cfg.name; ttl.appendChild(nm);
    var sub = document.createElement('small'); sub.textContent = 'بنرد عليك فوراً'; ttl.appendChild(sub);
    var cl = document.createElement('button'); cl.className = 'c'; cl.type = 'button'; cl.setAttribute('aria-label', 'سكّر'); cl.textContent = '×';
    head.appendChild(av); head.appendChild(ttl); head.appendChild(cl);
    var list = document.createElement('div'); list.className = 'm'; list.setAttribute('aria-live', 'polite');
    var form = document.createElement('form'); form.className = 'f';
    var inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 1500; inp.placeholder = 'اكتب رسالتك…'; inp.setAttribute('aria-label', 'رسالتك');
    var sb = document.createElement('button'); sb.type = 'submit'; sb.setAttribute('aria-label', 'ابعت'); sb.innerHTML = SEND;
    form.appendChild(inp); form.appendChild(sb);
    var by = document.createElement('div'); by.className = 'by';
    var byl = document.createElement('a'); byl.href = 'https://www.mowazefai.com/?utm_source=widget'; byl.target = '_blank'; byl.rel = 'noopener'; byl.textContent = 'مدعوم من موظف AI';
    by.appendChild(byl);
    panel.appendChild(head); panel.appendChild(list); panel.appendChild(form); panel.appendChild(by);
    wrap.appendChild(panel);

    function linkify(el, text) {
      var re = /(https?:\/\/[^\s<>"']+)/g, last = 0, m;
      text = String(text || '');
      while ((m = re.exec(text))) {
        if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
        var a = document.createElement('a'); a.href = m[1]; a.target = '_blank'; a.rel = 'noopener nofollow'; a.textContent = m[1];
        el.appendChild(a); last = m.index + m[1].length;
      }
      if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
    }
    function bubble(role, text) {
      var d = document.createElement('div'); d.className = 'b ' + role; linkify(d, text);
      list.appendChild(d); list.scrollTop = list.scrollHeight; return d;
    }
    function picture(url, caption) {
      if (!/^https:\/\//.test(String(url || ''))) return;
      var d = document.createElement('div'); d.className = 'b bot pic';
      var im = document.createElement('img'); im.src = url; im.alt = caption || 'صورة'; im.loading = 'lazy';
      im.addEventListener('load', function () { list.scrollTop = list.scrollHeight; });
      d.appendChild(im);
      if (caption) { var c = document.createElement('span'); c.textContent = caption; d.appendChild(c); }
      list.appendChild(d); list.scrollTop = list.scrollHeight;
    }
    function note(text) { var d = document.createElement('div'); d.className = 'note'; d.textContent = text; list.appendChild(d); list.scrollTop = list.scrollHeight; }
    function remember(r, t) { state.msgs.push({ r: r, t: t }); state.msgs = state.msgs.slice(-40); save(state); }

    var drawn = false;
    function draw() {
      if (drawn) return; drawn = true;
      if (!state.msgs.length) { bubble('bot', cfg.greeting); remember('bot', cfg.greeting); }
      else state.msgs.forEach(function (x) { if (x.i) picture(x.i, x.t); else bubble(x.r, x.t); });
      if (!cfg.live) note('هاي معاينة: البوت بيرد هون أول ما توافق عليه من لوحة التحكم.');
    }
    var tip = null;
    function open() {
      panel.hidden = false; btn.innerHTML = '<span style="font-size:26px;line-height:1">×</span>'; btn.setAttribute('aria-expanded', 'true');
      if (tip) { tip.remove(); tip = null; }
      draw(); setTimeout(function () { inp.focus(); }, 50);
      state.seenTip = true; save(state);
    }
    function close() { panel.hidden = true; btn.innerHTML = CHAT; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function () { if (panel.hidden) open(); else close(); });
    cl.addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });

    var busy = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = inp.value.trim(); if (!t || busy) return;
      inp.value = ''; bubble('me', t); remember('me', t);
      busy = true; sb.disabled = true;
      var ty = bubble('bot typing', '…');
      call({ action: 'message', text: t }).then(function (j) {
        ty.remove(); busy = false; sb.disabled = false;
        if (j._status === 429) { note('استنى شوي وجرّب كمان مرة.'); return; }
        var r = j.reply || 'شكراً على رسالتك! رح نرجعلك بأقرب وقت.';
        bubble('bot', r); remember('bot', r);
        (Array.isArray(j.images) ? j.images : []).slice(0, 3).forEach(function (im) {
          picture(im.url, im.caption);
          if (/^https:\/\//.test(String(im.url || ''))) { state.msgs.push({ r: 'bot', t: im.caption || '', i: im.url }); state.msgs = state.msgs.slice(-40); save(state); }
        });
      }).catch(function () {
        ty.remove(); busy = false; sb.disabled = false;
        note('ما قدرنا نبعت رسالتك. تأكد من الإنترنت وجرّب كمان مرة.');
      });
    });

    // A short greeting next to the button, once per visitor.
    if (!state.seenTip && !PREVIEW) {
      setTimeout(function () {
        if (!panel.hidden) return;
        tip = document.createElement('div'); tip.className = 'tip';
        var x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.setAttribute('aria-label', 'سكّر'); x.textContent = '×';
        var tb = document.createElement('b'); tb.textContent = cfg.name;
        var tt = document.createElement('span'); tt.textContent = cfg.greeting;
        tip.appendChild(x); tip.appendChild(tb); tip.appendChild(tt);
        tip.addEventListener('click', function (e) { if (e.target === x) { tip.remove(); tip = null; state.seenTip = true; save(state); } else open(); });
        wrap.appendChild(tip);
      }, 4000);
    }
    if (PREVIEW) open();
  }
})();
