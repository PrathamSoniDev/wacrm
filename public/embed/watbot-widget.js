/* =====================================================================
 * WatBot External Website Chat Widget (v6.1.0 — Shadow DOM Isolated)
 * Zero dependencies. Uses textContent exclusively (never innerHTML XSS).
 * Branding default: "Powered by WatBot • Sell Tech".
 * ===================================================================== */
(function () {
  'use strict';

  var currentScript =
    document.currentScript ||
    (function () {
      var scripts = document.getElementsByTagName('script');
      for (var i = scripts.length - 1; i >= 0; i--) {
        if (scripts[i].src && scripts[i].src.indexOf('watbot-widget.js') !== -1) {
          return scripts[i];
        }
      }
      return null;
    })();

  if (!currentScript) return;
  var widgetKey = (currentScript.getAttribute('data-key') || '').trim();
  if (!widgetKey) return;

  var origin = '';
  try {
    origin = new URL(currentScript.src).origin;
  } catch (e) {
    return;
  }

  var apiBase = origin + '/api/partner/v1/webchat/public';
  var storageKey = 'watbot_ext_sess_' + widgetKey.slice(0, 16);
  var sessionId = '';
  try {
    sessionId = window.localStorage.getItem(storageKey) || '';
    if (!sessionId) {
      sessionId =
        'ext_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      window.localStorage.setItem(storageKey, sessionId);
    }
  } catch (e) {
    sessionId = 'ext_' + Date.now().toString(36);
  }

  function mount(cfg) {
    if (document.getElementById('watbot-ext-host')) return;

    var accent = /^#[0-9a-fA-F]{6}$/.test(cfg.accent_color || '') ? cfg.accent_color : '#00C875';
    var isLeft = cfg.position === 'left';
    var host = document.createElement('div');
    host.id = 'watbot-ext-host';
    host.style.cssText =
      'position:fixed;bottom:20px;' +
      (isLeft ? 'left:20px;' : 'right:20px;') +
      'z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
    document.body.appendChild(host);

    var shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;

    var style = document.createElement('style');
    style.textContent =
      ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}' +
      '.wb-launcher{display:inline-flex;align-items:center;gap:8px;border:none;border-radius:999px;padding:12px 18px;background:' + accent + ';color:#06120c;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.32);transition:transform .16s ease;}' +
      '.wb-launcher:hover{transform:translateY(-2px);}' +
      '.wb-panel{display:none;flex-direction:column;width:360px;max-width:calc(100vw - 28px);height:510px;max-height:calc(100vh - 96px);margin-bottom:12px;border-radius:16px;overflow:hidden;background:#0c1411;color:#f3f4f6;border:1px solid rgba(255,255,255,.12);box-shadow:0 20px 48px rgba(0,0,0,.45);}' +
      '.wb-panel.open{display:flex;}' +
      '.wb-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#101c17;border-bottom:1px solid rgba(255,255,255,.08);}' +
      '.wb-title{font-size:15px;font-weight:700;color:#fff;margin:0;}' +
      '.wb-sub{font-size:12px;color:#9ca3af;margin:2px 0 0;}' +
      '.wb-close{width:30px;height:30px;border-radius:999px;border:none;background:rgba(255,255,255,.1);color:#fff;font-size:18px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;}' +
      '.wb-msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#09100d;}' +
      '.wb-msg{max-width:85%;padding:10px 12px;border-radius:12px;font-size:13.5px;line-height:1.45;white-space:pre-wrap;word-break:break-word;}' +
      '.wb-bot{align-self:flex-start;background:#16241e;color:#f3f4f6;border:1px solid rgba(255,255,255,.06);}' +
      '.wb-user{align-self:flex-end;background:' + accent + ';color:#06120c;font-weight:500;}' +
      '.wb-err{background:rgba(239,68,68,.18);color:#fecaca;border-color:rgba(239,68,68,.4);}' +
      '.wb-wa{padding:6px 14px;background:#0d1914;border-top:1px solid rgba(255,255,255,.06);text-align:center;}' +
      '.wb-wa a{color:#6ee7b7;font-size:12.5px;font-weight:600;text-decoration:none;}' +
      '.wb-form{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#101c17;border-top:1px solid rgba(255,255,255,.08);}' +
      '.wb-inp{flex:1;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:#09100d;color:#fff;padding:10px 14px;font-size:13.5px;outline:none;}' +
      '.wb-send{width:38px;height:38px;border-radius:999px;border:none;background:' + accent + ';color:#06120c;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;}' +
      '.wb-send:disabled{opacity:.55;cursor:not-allowed;}' +
      '.wb-brand{padding:5px 12px;text-align:center;font-size:11px;background:#080e0b;color:#94a3b8;border-top:1px solid rgba(255,255,255,.05);}' +
      '.wb-brand a{color:#cbd5e1;text-decoration:none;font-weight:600;}';
    shadow.appendChild(style);

    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;align-items:' + (isLeft ? 'flex-start' : 'flex-end') + ';';

    var panel = document.createElement('div');
    panel.className = 'wb-panel';
    panel.setAttribute('role', 'dialog');

    var head = document.createElement('div');
    head.className = 'wb-head';
    var titles = document.createElement('div');
    var hTitle = document.createElement('p');
    hTitle.className = 'wb-title';
    hTitle.textContent = cfg.title || 'Atendimento Online';
    var hSub = document.createElement('p');
    hSub.className = 'wb-sub';
    hSub.textContent = cfg.subtitle || 'Respostas rápidas em tempo real';
    titles.appendChild(hTitle);
    titles.appendChild(hSub);
    var closeBtn = document.createElement('button');
    closeBtn.className = 'wb-close';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.textContent = '×';
    head.appendChild(titles);
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var msgs = document.createElement('div');
    msgs.className = 'wb-msgs';
    panel.appendChild(msgs);

    var waStrip = null;
    if (cfg.whatsapp_handoff_url && /^https:\/\/wa\.me\//.test(cfg.whatsapp_handoff_url)) {
      waStrip = document.createElement('div');
      waStrip.className = 'wb-wa';
      var waLink = document.createElement('a');
      waLink.href = cfg.whatsapp_handoff_url;
      waLink.target = '_blank';
      waLink.rel = 'noopener noreferrer';
      waLink.textContent = cfg.handoff_label || 'Continuar no WhatsApp ↗';
      waStrip.appendChild(waLink);
      panel.appendChild(waStrip);
    }

    var isWhatsAppOnly = cfg.mode === 'whatsapp_only';
    var form = document.createElement('form');
    form.className = 'wb-form';
    var input = document.createElement('input');
    input.className = 'wb-inp';
    input.type = 'text';
    input.maxLength = 2000;
    input.placeholder = cfg.placeholder || 'Escreva sua dúvida...';
    var sendBtn = document.createElement('button');
    sendBtn.className = 'wb-send';
    sendBtn.type = 'submit';
    sendBtn.setAttribute('aria-label', 'Enviar');
    sendBtn.textContent = '➤';
    form.appendChild(input);
    form.appendChild(sendBtn);
    if (!isWhatsAppOnly) {
      panel.appendChild(form);
    }

    var brandBar = document.createElement('div');
    brandBar.className = 'wb-brand';
    var brandLink = document.createElement('a');
    brandLink.href = (cfg.branding && cfg.branding.url) || 'https://watbot.selltechindproductions.in/';
    brandLink.target = '_blank';
    brandLink.rel = 'noopener noreferrer';
    brandLink.textContent = (cfg.branding && cfg.branding.text) || 'Powered by WatBot • Sell Tech';
    brandBar.appendChild(brandLink);
    panel.appendChild(brandBar);

    var launcher = document.createElement('button');
    launcher.className = 'wb-launcher';
    launcher.type = 'button';
    launcher.textContent = '💬 ' + (cfg.launcher_label || cfg.title || 'Chat');

    wrap.appendChild(panel);
    wrap.appendChild(launcher);
    shadow.appendChild(wrap);

    var history = [];
    var greeted = false;
    var busy = false;

    function addBubble(role, text, isErr) {
      var b = document.createElement('div');
      b.className = 'wb-msg ' + (role === 'user' ? 'wb-user' : 'wb-bot') + (isErr ? ' wb-err' : '');
      b.textContent = String(text || '');
      msgs.appendChild(b);
      msgs.scrollTop = msgs.scrollHeight;
      return b;
    }

    function setOpen(open) {
      if (open) {
        panel.classList.add('open');
        if (!greeted && cfg.greeting) {
          addBubble('assistant', cfg.greeting, false);
          greeted = true;
        }
        window.setTimeout(function () { input.focus(); }, 60);
      } else {
        panel.classList.remove('open');
      }
    }

    launcher.addEventListener('click', function () {
      setOpen(!panel.classList.contains('open'));
    });
    closeBtn.addEventListener('click', function () { setOpen(false); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      var text = (input.value || '').trim();
      if (!text) return;
      busy = true;
      sendBtn.disabled = true;
      input.value = '';
      addBubble('user', text, false);
      var pending = addBubble('assistant', cfg.thinking_label || 'Pensando...', false);

      fetch(apiBase, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-WatBot-Widget-Key': widgetKey
        },
        body: JSON.stringify({
          session_id: sessionId,
          message: text,
          history: history.slice(-10),
          page_url: window.location.href
        })
      })
        .then(function (r) {
          return r.json().then(function (d) { return { ok: r.ok, data: d }; });
        })
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.reply) {
            pending.className = 'wb-msg wb-bot wb-err';
            pending.textContent = (res.data && res.data.error) || 'Não foi possível responder agora.';
            return;
          }
          pending.textContent = String(res.data.reply);
          history.push({ role: 'user', content: text });
          history.push({ role: 'assistant', content: String(res.data.reply) });
          if (history.length > 16) history = history.slice(-16);
        })
        .catch(function () {
          pending.className = 'wb-msg wb-bot wb-err';
          pending.textContent = 'Sem conexão no momento. Tente novamente.';
        })
        .finally(function () {
          busy = false;
          sendBtn.disabled = false;
          input.focus();
        });
    });
  }

  function boot() {
    fetch(apiBase + '?key=' + encodeURIComponent(widgetKey), { method: 'GET' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) {
        if (cfg && cfg.enabled !== false) {
          mount(cfg);
        }
      })
      .catch(function () {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
