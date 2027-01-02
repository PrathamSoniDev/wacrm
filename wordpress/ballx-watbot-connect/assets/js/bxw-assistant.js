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


        // ===== INÍCIO BLOCO BALLX 7.0.3 — ORIGEM DA VISITA (ANÚNCIO) =====
        // Se a pessoa chegou por um link com utm_ (ou fbclid/gclid de anúncio),
        // guarda na sessão do navegador (vale enquanto ela navega pelo site)
        // e manda junto com cada mensagem, para a IA saber que veio de anúncio.
        var ORIGEM_KEY = 'bxw_assistant_origem';
        var origem = null;
        try {
            var qs = new URLSearchParams(window.location.search || '');
            var achou = {};
            ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) {
                var v = qs.get(k);
                if (v) achou[k] = String(v).slice(0, 100);
            });
            if (qs.get('fbclid')) achou.fbclid = '1';
            if (qs.get('gclid')) achou.gclid = '1';
            if (Object.keys(achou).length && !window.sessionStorage.getItem(ORIGEM_KEY)) {
                achou.landing = String(window.location.pathname || '/').slice(0, 200);
                window.sessionStorage.setItem(ORIGEM_KEY, JSON.stringify(achou));
            }
            var salvo = window.sessionStorage.getItem(ORIGEM_KEY);
            origem = salvo ? JSON.parse(salvo) : null;
        } catch (e) {
            origem = null;
        }
        // ===== FIM BLOCO BALLX 7.0.3 — ORIGEM DA VISITA =====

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


        // ===== INÍCIO BLOCO BALLX 7.0.4 — LINKS CLICÁVEIS NA RESPOSTA =====
        // Transforma os endereços (https://...) da resposta da IA em links azuis que abrem.
        // Continua seguro: o texto entra como texto (nunca como HTML) e só https vira link.
        function fillWithLinks(el, text) {
            el.textContent = '';
            var re = /https?:\/\/[^\s<>"']+/g;
            var last = 0, m;
            while ((m = re.exec(text)) !== null) {
                var url = m[0];
                var tail = '';
                while (/[.,;:!?)\]]$/.test(url)) { tail = url.slice(-1) + tail; url = url.slice(0, -1); }
                if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
                if (/^https:\/\//.test(url)) {
                    var a = document.createElement('a');
                    a.href = url;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    a.textContent = url;
                    a.style.color = '#1D4ED8';
                    a.style.textDecoration = 'underline';
                    a.style.wordBreak = 'break-all';
                    el.appendChild(a);
                } else {
                    el.appendChild(document.createTextNode(url));
                }
                if (tail) el.appendChild(document.createTextNode(tail));
                last = m.index + m[0].length;
            }
            if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
        }
        // ===== FIM BLOCO BALLX 7.0.4 — LINKS CLICÁVEIS =====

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
                    'X-BXW-Nonce': cfg.nonce,
                    'X-WP-Nonce': cfg.restNonce || '' // 7.0.3: mantém o cliente LOGADO reconhecido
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

        function sendQuestion(text, eventOrigem) {
            if (busy) return;
            text = (text || '').trim();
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
                vendor_id: cfg.vendorId || 0,
                origem: origem // 7.0.3: veio de anúncio? (utm/fbclid/gclid)
            };
            if (eventOrigem) {
                payload.trigger_origem = String(eventOrigem).slice(0, 64);
            }

            postViaRest(payload)
                .then(function (r) { return (r && r.status === 403) ? postViaAjax(payload) : r; }) // 7.0.3: crachá recusado → tenta pelo admin-ajax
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
                    fillWithLinks(thinking, String(res.data.reply)); // 7.0.4: links clicáveis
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
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            sendQuestion(input.value || '', '');
        });

        // ===== BLOCO SELL TECH 7.3.1 — EVENTO ballx:assistente =====
        document.addEventListener('ballx:assistente', function (e) {
            var detail = (e && e.detail && typeof e.detail === 'object') ? e.detail : {};
            var pergunta = typeof detail.pergunta === 'string' ? detail.pergunta.trim() : '';
            var evOrigem = typeof detail.origem === 'string' ? detail.origem.trim() : '';
            if (typeof e.preventDefault === 'function') {
                e.preventDefault();
            }
            setOpen(true);
            if (pergunta && !busy) {
                sendQuestion(pergunta, evOrigem);
            }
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