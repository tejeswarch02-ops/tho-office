/* THO Office – bridge between the app page on GitHub and the THO Office Apps Script.
   Replaces google.script.run: each call goes to the Apps Script API (scripts.run) with your Google sign-in.
   Only the owner's Google account can run the script (API deployment "Only myself"). */
(function () {
  var CFG = {
    scriptId: 'AKfycbziKDwxbJkxIR88HlAAQ_nUHrZcxLFQaswK6SgTckMDJRx78M_zukBglK2iasodF978', // API Executable deployment
    clientId: '294118210766-jfqr9ck2p1ur45c5kt1mf3eiao6g96kf.apps.googleusercontent.com',
    scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/documents',
      'https://www.googleapis.com/auth/script.scriptapp', 'https://www.googleapis.com/auth/script.container.ui'].join(' ')
  };
  var KEY = 'tho_tok', tok = null, waiters = [], client = null, asking = false;
  try { tok = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { tok = null; }
  function valid(min) { return tok && tok.t && tok.exp - Date.now() > (min || 60) * 1000; }
  function save(t) { tok = t; try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {} }
  function L() { var l = 'en'; try { l = (window.S && S.lang) || localStorage.getItem('tho.lang') || 'en'; } catch (e) {} return l; }
  var TXT = {
    en: ['Sign in to THO Office', 'Your Google account opens your private THO sheets. Only the owner account has access.', 'Sign in with Google', 'Signing in…', 'Sign-in was cancelled or blocked – try again.'],
    cs: ['Přihlásit se do THO Office', 'Váš účet Google otevře vaše soukromé tabulky THO. Přístup má jen účet vlastníka.', 'Přihlásit přes Google', 'Přihlašování…', 'Přihlášení bylo zrušeno nebo zablokováno – zkuste znovu.'],
    uk: ['Увійти в THO Office', 'Ваш акаунт Google відкриває ваші приватні таблиці THO. Доступ має лише акаунт власника.', 'Увійти через Google', 'Вхід…', 'Вхід скасовано або заблоковано – спробуйте ще раз.']
  };
  function tx(i) { return (TXT[L()] || TXT.en)[i]; }
  function gis(cb) {
    if (window.google && google.accounts && google.accounts.oauth2) return cb();
    var n = 0, h = setInterval(function () { if (window.google && google.accounts && google.accounts.oauth2) { clearInterval(h); cb(); } else if (++n > 200) clearInterval(h); }, 50);
  }
  function getClient() {
    if (!client) client = google.accounts.oauth2.initTokenClient({
      client_id: CFG.clientId, scope: CFG.scopes, prompt: '',
      callback: function (r) {
        asking = false;
        if (r && r.access_token) {
          save({ t: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
          overlay(false); var w = waiters; waiters = []; w.forEach(function (f) { f.ok(tok.t); });
        } else overlay(true, tx(4));
      },
      error_callback: function () { asking = false; overlay(true, tx(4)); }
    });
    return client;
  }
  // must run inside a click (browsers block the Google window otherwise)
  function ask() { if (asking) return; asking = true; gis(function () { try { getClient().requestAccessToken({ prompt: '' }); } catch (e) { asking = false; overlay(true, tx(4)); } }); }
  function overlay(show, err) {
    var o = document.getElementById('thoSignin');
    if (!show) { if (o) o.remove(); return; }
    if (!o) {
      o = document.createElement('div'); o.id = 'thoSignin';
      o.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(15,18,24,.92);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Inter,system-ui,sans-serif';
      document.body.appendChild(o);
    }
    o.innerHTML = '<div style="background:#1a1f2b;color:#e8ebf2;border-radius:18px;padding:28px 26px;max-width:380px;width:100%;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.5)">' +
      '<img src="icon-192.png" alt="" style="width:72px;height:72px;border-radius:18px"><h2 style="margin:14px 0 6px;font-size:22px">' + tx(0) + '</h2>' +
      '<p style="margin:0 0 18px;color:#9aa3b5;font-size:14px;line-height:1.5">' + tx(1) + '</p>' +
      '<button id="thoSigninB" style="width:100%;padding:13px 18px;border:0;border-radius:999px;background:#f2a93b;color:#141823;font-weight:800;font-size:16px;cursor:pointer">' + tx(2) + '</button>' +
      (err ? '<p style="margin:12px 0 0;color:#ff8a80;font-size:13px">' + err + '</p>' : '') + '</div>';
    document.getElementById('thoSigninB').onclick = function () { this.textContent = tx(3); ask(); };
  }
  function token() {
    return new Promise(function (ok, no) {
      if (valid()) return ok(tok.t);
      waiters.push({ ok: ok, no: no });
      if (document.body) overlay(true); else document.addEventListener('DOMContentLoaded', function () { if (!valid()) overlay(true); });
    });
  }
  // renew quietly on any click when the sign-in is close to running out (a click lets Google's window open)
  document.addEventListener('click', function () { if (tok && !valid(10 * 60) && !asking) ask(); }, true);
  function call(fn, args, retried) {
    return token().then(function (t) {
      return fetch('https://script.googleapis.com/v1/scripts/' + CFG.scriptId + ':run', {
        method: 'POST', headers: { 'Authorization': 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: JSON.stringify({ 'function': fn, parameters: args, devMode: false })
      }).then(function (res) {
        if (res.status === 401 && !retried) { tok = null; try { localStorage.removeItem(KEY); } catch (e) {} return call(fn, args, true); }
        return res.json().then(function (j) {
          if (j.error) {
            var d = j.error.details && j.error.details[0];
            var m = d && d.errorMessage ? d.errorMessage : (j.error.message || 'Error');
            if (res.status === 403 || res.status === 404) m += ' (Apps Script API ' + res.status + ')';
            throw new Error(m);
          }
          return j.response ? j.response.result : undefined;
        });
      });
    });
  }
  // Shows the real error and keeps it on screen (the normal pop-up disappears after 2 seconds)
  function thoErr(e) {
    try {
      var b = document.getElementById('thoErr');
      if (!b) {
        b = document.createElement('div'); b.id = 'thoErr';
        b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:10001;background:#7a1f1f;color:#fff;padding:10px 44px 10px 14px;font:13px/1.4 Inter,system-ui,sans-serif;word-break:break-word';
        b.innerHTML = '<div id="thoErrT"></div><button onclick="this.parentNode.remove()" style="position:absolute;right:8px;top:6px;background:none;border:0;color:#fff;font-size:20px;cursor:pointer" aria-label="Close">\u00d7</button>';
        document.body.appendChild(b);
      }
      document.getElementById('thoErrT').textContent = '\u26a0 ' + ((e && e.message) || e) + '  [deployment ...' + CFG.scriptId.slice(-8) + ']';
    } catch (x) {}
  }
  function runner(ok, fail, user) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (f) { return runner(f, fail, user); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f, user); };
        if (name === 'withUserObject') return function (u) { return runner(ok, fail, u); };
        return function () {
          var args = [].slice.call(arguments);
          call(String(name), args).then(function (r) { if (ok) ok(r, user); },
            function (e) { thoErr(e); if (fail) fail(e, user); else console.error(e); });
        };
      }
    });
  }
  window.google = window.google || {};
  window.google.script = { run: runner(null, null, undefined), host: { close: function () {}, setHeight: function () {}, setWidth: function () {} } };
  window.THO_SIGN_OUT = function () { tok = null; try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
})();
