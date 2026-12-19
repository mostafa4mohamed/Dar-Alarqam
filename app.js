// غلاف منصة المتابعة المستضاف (GitHub Pages): يحمّل صفحة المحفظة/الإشراف من Apps Script،
// ويستبدل google.script.run باستدعاءات fetch، ويحفظ نسخة للعرض دون اتصال.
(function () {
  'use strict';
  var EXEC = 'https://script.google.com/macros/s/AKfycbzQmL4lS8oE93jXJYfywRR6WjnzQmLoWDwvmaT-pYXT3WefJBLkqsiyLaZriGeYehUy/exec';
  var PAGE = document.documentElement.getAttribute('data-page') === 'admin' ? 'admin' : 'index';
  var PFX = PAGE === 'admin' ? 'dcA:' : 'dcT:';
  var SESSION_KEY = PAGE === 'admin' ? 'adTokL' : 'darSess';

  // دوال القراءة فقط (يجوز تخزين نتائجها وعرضها دون اتصال). الباقي كتابة ولا يعمل دون اتصال.
  var READ = {
    index: ['getGroups', 'getStudents', 'getTechNotes', 'myDev', 'getProfile', 'getAttendance', 'getRatings', 'getHonor'],
    admin: ['getDash', 'adminStudents', 'adminScores', 'adminDev', 'adminTechNotes', 'adminAttendance', 'adminParent']
  }[PAGE];
  var isRead = function (fn) { return READ.indexOf(fn) >= 0; };

  // ---- تنظيف النسخ المحفوظة إذا لم تكن الجلسة محفوظة على الجهاز ----
  try {
    if (!localStorage.getItem(SESSION_KEY)) {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf(PFX) === 0) localStorage.removeItem(k); });
    }
  } catch (e) {}

  // ---- بصمة السر (رمز المحفظة أو توكن الإشراف) لئلا تُعرض النسخة المحفوظة إلا لصاحبها ----
  function sha(s) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function parts(fn, args) {
    if (PAGE === 'admin') return { secret: args[0], rest: args.slice(1) };
    return { secret: args[1], rest: [args[0]].concat(args.slice(2)) };   // (المجموعة، الرمز، ...)
  }
  function keyOf(fn, args) {
    var p = fn === 'getGroups' ? { rest: [] } : parts(fn, args);
    return PFX + fn + '|' + JSON.stringify(p.rest);
  }
  function store(fn, args, v) {
    if (fn === 'getGroups') return Promise.resolve().then(function () { try { localStorage.setItem(keyOf(fn, args), JSON.stringify({ t: Date.now(), v: v })); } catch (e) {} });
    var p = parts(fn, args);
    if (p.secret == null) return Promise.resolve();
    if (fn === 'adminStudents' && v && v.rows) {   // لا نخزّن الرقم القومي كاملًا على الجهاز
      v = JSON.parse(JSON.stringify(v));
      v.rows.forEach(function (r) { if (r.nid && String(r.nid).replace(/\D/g, '').length === 14) r.nid = '•••' + String(r.nid).slice(-4); });
    }
    return sha(p.secret).then(function (h) {
      try { localStorage.setItem(keyOf(fn, args), JSON.stringify({ t: Date.now(), h: h, v: v })); } catch (e) {}
    });
  }
  function load(fn, args) {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(keyOf(fn, args)) || 'null'); } catch (e) {}
    if (!raw) return Promise.resolve(undefined);
    if (fn === 'getGroups') return Promise.resolve(raw.v);
    var p = parts(fn, args);
    return sha(p.secret).then(function (h) { return raw.h === h ? raw.v : undefined; });
  }

  // ---- شريط «لا يوجد اتصال» ----
  var offline = false;
  function banner() {
    var b = document.getElementById('dar-off');
    if (!offline) { if (b) b.remove(); return; }
    if (b || !document.body) return;
    b = document.createElement('div'); b.id = 'dar-off';
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#b7791f;color:#fff;padding:9px 12px;font:600 14px Cairo,Tahoma,Arial,sans-serif;text-align:center;display:flex;gap:10px;align-items:center;justify-content:center';
    b.textContent = '📴 لا يوجد اتصال — عرض فقط (آخر نسخة محفوظة)';
    var r = document.createElement('button'); r.type = 'button'; r.textContent = 'إعادة المحاولة';
    r.style.cssText = 'width:auto;margin:0;padding:4px 12px;background:#fff;color:#7a5a00;border:0;border-radius:6px;font:inherit;cursor:pointer';
    r.onclick = function () { location.reload(); };
    b.appendChild(r); document.body.appendChild(b);
  }
  function setOffline(v) { offline = v; banner(); }
  window.addEventListener('offline', function () { setOffline(true); });
  window.addEventListener('online', function () { setOffline(false); });
  setInterval(banner, 1500);

  // ---- استدعاء السيرفر ----
  function post(fn, args) {
    var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 70000);
    return fetch(EXEC, { method: 'POST', credentials: 'omit', redirect: 'follow', signal: ctl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args }) })
      .then(function (r) { return r.json(); }).finally(function () { clearTimeout(to); });
  }
  function invoke(fn, args) {
    return post(fn, args).then(function (j) {
      if (!j.ok) { var e = new Error(j.error || 'خطأ'); e.server = true; throw e; }
      if (offline) setOffline(false);
      if (isRead(fn)) store(fn, args, j.v);
      return j.v;
    }).catch(function (e) {
      if (e && e.server) throw e;
      setOffline(true);   // انقطاع شبكة أو مهلة
      if (!isRead(fn)) throw new Error('لا يوجد اتصال بالإنترنت. هذه الصفحة للعرض فقط، أعد/ي المحاولة عند عودة الاتصال.');
      return load(fn, args).then(function (v) {
        if (v === undefined) throw new Error('لا يوجد اتصال بالإنترنت ولا توجد نسخة محفوظة لهذه الصفحة بعد.');
        return v;
      });
    });
  }
  function runner(ok, bad) {
    return new Proxy({}, { get: function (_, k) {
      if (k === 'withSuccessHandler') return function (f) { return runner(f, bad); };
      if (k === 'withFailureHandler') return function (f) { return runner(ok, f); };
      if (k === 'withUserObject') return function () { return runner(ok, bad); };
      return function () {
        var a = Array.prototype.slice.call(arguments);
        invoke(String(k), a).then(function (v) { if (ok) ok(v); }, function (e) { if (bad) bad(e); else console.error(e); });
      };
    } });
  }
  var g = window.google = window.google || {};
  g.script = { host: { close: function () {}, setHeight: function () {}, setWidth: function () {} } };
  Object.defineProperty(g.script, 'run', { get: function () { return runner(null, null); } });

  // ---- التثبيت: نفس بروتوكول الرسائل الذي تتوقعه الصفحة ----
  var deferred = null;
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  function env() { window.postMessage({ t: 'dar-env', standalone: !!standalone }, '*'); }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; env(); });
  window.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.t === 'dar-hello' && (deferred || standalone)) env();
    if (d.t === 'dar-install' && deferred) { deferred.prompt(); deferred = null; }
  });
  window.addEventListener('appinstalled', function () { standalone = true; env(); });

  // ---- إشعارات Firebase (تُفعَّل عند تعبئة firebase-config.js) ----
  var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  var registered = false, pushBtn = null;
  function fbCfg() { return self.FIREBASE_CONFIG && self.FIREBASE_CONFIG.apiKey ? self.FIREBASE_CONFIG : null; }
  function pushSupported() { return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window; }
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
  function session() {   // جلسة الصفحة الحالية (متغيرات الصفحة نفسها)
    try {
      if (PAGE === 'admin') return (typeof token !== 'undefined' && token) ? { fn: 'registerPushA', args: [token] } : null;
      return (typeof group !== 'undefined' && group && typeof code !== 'undefined' && code) ? { fn: 'registerPushT', args: [group, code] } : null;
    } catch (e) { return null; }
  }
  function registerPush(interactive) {
    var c = fbCfg(), w = session();
    if (!c || !w || !pushSupported() || offline) return Promise.resolve(false);
    return (interactive ? Notification.requestPermission() : Promise.resolve(Notification.permission)).then(function (p) {
      if (p !== 'granted') return false;
      return loadScript(SDK + 'firebase-app-compat.js').then(function () { return loadScript(SDK + 'firebase-messaging-compat.js'); })
        .then(function () { return navigator.serviceWorker.ready; })
        .then(function (reg) {
          if (!firebase.apps.length) firebase.initializeApp(c);
          var m = firebase.messaging();
          m.onMessage(function (pl) {   // والصفحة مفتوحة: نعرض الإشعار بأنفسنا
            var n = pl.notification || {};
            reg.showNotification(n.title || 'منصة المتابعة', { body: n.body || '', icon: 'icons/icon-192.png', data: { darLink: (pl.fcmOptions && pl.fcmOptions.link) || location.href } });
          });
          return m.getToken({ vapidKey: self.FIREBASE_VAPID, serviceWorkerRegistration: reg });
        })
        .then(function (tok) {
          if (!tok) return false;
          return new Promise(function (res) {
            google.script.run.withSuccessHandler(function () { try { localStorage.setItem('fcmTok', tok); } catch (e) {} res(true); })
              .withFailureHandler(function () { res(false); })[w.fn].apply(null, w.args.concat([tok]));
          });
        });
    }).catch(function () { return false; });
  }
  // عند تسجيل الخروج: إلغاء ربط هذا الجهاز بالإشعارات
  window.darUnreg = function () {
    var t = null; try { t = localStorage.getItem('fcmTok'); localStorage.removeItem('fcmTok'); } catch (e) {}
    if (!t) return;
    try { navigator.sendBeacon(EXEC, new Blob([JSON.stringify({ fn: 'unregisterPush', args: [t] })], { type: 'text/plain;charset=utf-8' })); } catch (e) {}
  };
  function pushUi() {
    if (registered || offline || !fbCfg() || !pushSupported() || !session()) { if (pushBtn && !session()) { pushBtn.remove(); pushBtn = null; } return; }
    if (Notification.permission === 'granted') { registered = true; registerPush(false).then(function (ok) { if (!ok) registered = false; }); return; }
    if (Notification.permission !== 'default' || pushBtn || !document.body) return;
    pushBtn = document.createElement('button'); pushBtn.type = 'button'; pushBtn.textContent = '🔔 تفعيل الإشعارات';
    pushBtn.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:99998;width:auto;margin:0;padding:9px 16px;background:#14573b;color:#fff;border:0;border-radius:22px;font:600 14px Cairo,Tahoma,Arial,sans-serif;box-shadow:0 3px 10px rgba(0,0,0,.25);cursor:pointer';
    pushBtn.onclick = function () { registerPush(true).then(function (ok) { registered = ok; if (pushBtn) { pushBtn.remove(); pushBtn = null; } }); };
    document.body.appendChild(pushBtn);
  }
  setInterval(pushUi, 2500);

  // ---- تحميل الصفحة نفسها (مع نسخة احتياطية للعمل دون اتصال) ----
  function splash(html) {
    document.body.innerHTML = '<div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:16px Cairo,Tahoma,Arial,sans-serif;color:#14573b;text-align:center;padding:20px">' + html + '</div>';
  }
  function boot() {
    splash('<img src="icons/icon-192.png" width="96" height="96" alt=""><div>جارٍ التحميل…</div>');
    var cache = null;
    var fresh = fetch(EXEC + '?api=html&page=' + PAGE, { credentials: 'omit', cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.text();
    }).then(function (t) {
      if (t.length < 2000 || t.indexOf('<html') < 0) throw new Error('bad html');
      try { caches.open('dar-html').then(function (c) { return c.put('html-' + PAGE, new Response(t)); }); } catch (e) {}
      return t;
    });
    return fresh.catch(function () {
      setOffline(true);
      return caches.open('dar-html').then(function (c) { return c.match('html-' + PAGE); }).then(function (m) { return m ? m.text() : null; });
    }).then(function (html) {
      if (!html) {
        splash('<div>تعذّر تحميل المنصة. تحقّق/ي من الاتصال بالإنترنت.</div><button type="button" id="retry" style="padding:10px 22px;border:0;border-radius:8px;background:#14573b;color:#fff;font:inherit;cursor:pointer">إعادة المحاولة</button>');
        document.getElementById('retry').onclick = boot; return;
      }
      document.open(); document.write(html); document.close();
      document.title = PAGE === 'admin' ? 'منصة المتابعة — الإشراف' : 'منصة المتابعة';
      var h = document.head;
      [['manifest', PAGE === 'admin' ? 'admin.webmanifest' : 'manifest.webmanifest'], ['apple-touch-icon', 'icons/apple-touch-icon.png'], ['icon', 'icons/favicon.png']].forEach(function (p) {
        var l = document.createElement('link'); l.rel = p[0]; l.href = p[1]; h.appendChild(l);
      });
      var m = document.createElement('meta'); m.name = 'theme-color'; m.content = '#14573b'; h.appendChild(m);
      setTimeout(banner, 300);
    });
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  boot();
})();
