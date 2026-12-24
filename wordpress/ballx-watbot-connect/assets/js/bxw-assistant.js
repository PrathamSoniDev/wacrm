/* =====================================================================
 * BALLX WatBot Connect — Assistente BALLX Frontend Script (v2.0.0)
 * Security rule: Uses textContent exclusively (never innerHTML with user/AI text).
 * Resilient DOM bootstrap survives script ordering, caching, and defer plugins.
 * Tries REST API first and falls back automatically to admin-ajax.php.
 * ===================================================================== */
(function () {
    'use strict';

    function initAssistant() {
        var cfg = window.BXW_ASSISTANT_CFG;
        if (!cfg) return false;

        var root = document.getElementById('bxw-assistant-root');
        var panel = document.getElementById('bxw-assistant-panel');
        var launcher = document.getElementById('bxw-assistant-launcher');
        var closeBtn = document.getElementById('bxw-assistant-close');
        var msgList = document.getElementById('bxw-assistant-messages');
        var form = document.getElementById('bxw-assistant-form');
        var input = document.getElementById('bxw-assistant-input');
        var sendBtn = document.getElementById('bxw-assistant-send');

        if (!root || !panel || !launcher || !msgList || !form || !input || !sendBtn) return false;
        if (root.getAttribute('data-bxw-bound') === '1') return true;
        root.setAttribute('data-bxw-bound', '1');

        var STORAGE_KEY = 'bxw_assistant_session_id';
        var sessionId = '';
        try {
            sessionId = window.localStorage.getItem(STORAGE_KEY) || '';
            if (!sessionId) {
                sessionId = 'sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
                window.localStorage.setItem(STORAGE_KEY, sessionId);
            }
        } catch (e) {
            sessionId = 'sess_' + Date.now().toString(36);
        }

        var history = [];
        var greetingShown = false;
        var busy = false;

        function appendMessage(role, text, isError) {
            var bubble = document.createElement('div');
            bubble.className = 'bxw-msg ' + (role === 'user' ? 'bxw-msg-user' : 'bxw-msg-bot') + (isError ? ' bxw-msg-error' : '');
            bubble.textContent = text;
            msgList.appendChild(bubble);
            msgList.scrollTop = msgList.scrollHeight;
            return bubble;
        }

        function appendHandoffLink(url, storeName) {
            if (!url || !/^https:\/\/wa\.me\//.test(url)) return;
            var label = storeName
                ? 'Falar com ' + String(storeName) + ' no WhatsApp ↗'
                : 'Continuar no WhatsApp ↗';

            // Function 2: dynamically update the persistent bottom WhatsApp bar too
            var bottomLink = root.querySelector('.bxw-assistant-wa-link');
            if (bottomLink) {
                bottomLink.href = url;
                bottomLink.textContent = label;
            }

            var wrap = document.createElement('div');
            wrap.className = 'bxw-msg bxw-msg-bot bxw-msg-handoff';
            var link = document.createElement('a');
            link.href = url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = label;
            wrap.appendChild(link);
            msgList.appendChild(wrap);
            msgList.scrollTop = msgList.scrollHeight;
        }

        function setOpen(open) {
            root.setAttribute('data-open', open ? 'true' : 'false');
            panel.setAttribute('aria-hidden', open ? 'false' : 'true');
            launcher.setAttribute('aria-expanded', open ? 'true' : 'false');

            if (open) {
                if (!greetingShown && cfg.greeting) {
                    appendMessage('assistant', cfg.greeting, false);
                    greetingShown = true;
                }
                window.setTimeout(function () { input.focus(); }, 60);
            }
        }

        launcher.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(root.getAttribute('data-open') !== 'true');
        });

        if (closeBtn) {
            closeBtn.addEventListener('click', function (e) {
                e.preventDefault();
                setOpen(false);
            });
        }

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && root.getAttribute('data-open') === 'true') {
                setOpen(false);
            }
        });

        function postViaRest(payload) {
            return fetch(cfg.restUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-BXW-Nonce': cfg.nonce
                },
                body: JSON.stringify(payload)
            }).then(function (res) {
                return res.json().then(function (data) {
                    return { ok: res.ok, status: res.status, data: data };
                });
            });
        }

        function postViaAjax(payload) {
            var body = new URLSearchParams();
            body.append('action', 'bxw_assistant_chat');
            body.append('nonce', cfg.nonce);
            body.append('payload', JSON.stringify(payload));
            return fetch(cfg.ajaxUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: body.toString()
            }).then(function (res) {
                return res.json().then(function (data) {
                    return { ok: res.ok, status: res.status, data: data };
                });
            });
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (busy) return;

            var text = (input.value || '').trim();
            if (!text) return;

            busy = true;
            sendBtn.disabled = true;
            input.value = '';

            appendMessage('user', text, false);
            var thinking = document.createElement('div');
            thinking.className = 'bxw-msg bxw-msg-bot bxw-msg-thinking';
            var spin = document.createElement('span');
            spin.className = 'bxw-spinner-sm';
            spin.setAttribute('aria-hidden', 'true');
            var label = document.createElement('span');
            label.textContent = 'Pensando...';
            thinking.appendChild(spin);
            thinking.appendChild(label);
            msgList.appendChild(thinking);
            msgList.scrollTop = msgList.scrollHeight;

            var payload = {
                session_id: sessionId,
                message: text,
                history: history.slice(-10),
                page_url: cfg.pageUrl || window.location.href,
                product_id: cfg.productId || 0,
                vendor_id: cfg.vendorId || 0
            };

            postViaRest(payload)
                .catch(function () { return postViaAjax(payload); })
                .then(function (res) {
                    if (!res || !res.ok || !res.data || !res.data.reply) {
                        var errText = (res && res.data && res.data.error)
                            ? String(res.data.error)
                            : 'Não foi possível responder agora. Tente novamente.';
                        thinking.className = 'bxw-msg bxw-msg-bot bxw-msg-error';
                        thinking.textContent = errText;
                        return;
                    }
                    thinking.textContent = String(res.data.reply);
                    history.push({ role: 'user', content: text });
                    history.push({ role: 'assistant', content: String(res.data.reply) });
                    if (history.length > 16) history = history.slice(-16);
                    if (res.data.whatsapp_handoff_url) {
                        appendHandoffLink(
                            String(res.data.whatsapp_handoff_url),
                            res.data.handoff_store_name ? String(res.data.handoff_store_name) : ''
                        );
                    }
                    msgList.scrollTop = msgList.scrollHeight;
                })
                .catch(function () {
                    thinking.className = 'bxw-msg bxw-msg-bot bxw-msg-error';
                    thinking.textContent = 'Sem conexão no momento. Tente novamente em instantes.';
                })
                .finally(function () {
                    busy = false;
                    sendBtn.disabled = false;
                    input.focus();
                });
        });

        return true;
    }

    function boot() {
        if (initAssistant()) return;
        document.addEventListener('DOMContentLoaded', initAssistant, { once: true });
        window.addEventListener('load', initAssistant, { once: true });
    }

    boot();
})();
