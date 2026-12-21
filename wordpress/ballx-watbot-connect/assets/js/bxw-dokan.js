/* =====================================================================
 * BALLX WatBot Connect v4.0.0 — Full WatBot-Parity Portal App
 * Security: Uses safe DOM builders + textContent exclusively (ZERO innerHTML
 * with user or API data). Every fetch shows a circular spinner; every button
 * shows inline loading state. Full CRUD across all 8 WatBot modules.
 * ===================================================================== */
(function () {
    'use strict';

    var cfg = window.BXW_PORTAL_CFG;
    var root = document.getElementById('bxw-portal-root');
    if (!cfg || !root) return;

    function el(tag, attrs, children) {
        var node = document.createElement(tag);
        if (attrs) {
            Object.keys(attrs).forEach(function (k) {
                var v = attrs[k];
                if (v === null || v === undefined || v === false) return;
                if (k === 'class') node.className = String(v);
                else if (k === 'text') node.textContent = String(v);
                else if (k === 'style') node.style.cssText = String(v);
                else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
                else if (v === true) node.setAttribute(k, k);
                else node.setAttribute(k, String(v));
            });
        }
        if (children) {
            (Array.isArray(children) ? children : [children]).forEach(function (c) {
                if (c === null || c === undefined || c === false) return;
                node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
            });
        }
        return node;
    }

    function clear(node) {
        while (node && node.firstChild) node.removeChild(node.firstChild);
    }

    function setFeedback(target, text, type) {
        var n = target || document.getElementById('bxw-global-feedback');
        if (!n) return;
        n.textContent = text || '';
        n.className = 'bxw-feedback' + (type ? ' is-' + type : '');
    }

    function showLoading(container, text) {
        clear(container);
        container.appendChild(el('div', { class: 'bxw-loading-box' }, [
            el('span', { class: 'bxw-spinner', 'aria-hidden': 'true' }),
            el('span', { text: text || 'Carregando...' })
        ]));
    }

    function setBtnLoading(btn, loading, idleText) {
        if (!btn) return;
        if (loading) {
            btn.dataset.idleText = btn.textContent;
            btn.disabled = true;
            clear(btn);
            btn.appendChild(el('span', { class: 'bxw-spinner-sm', 'aria-hidden': 'true' }));
            btn.appendChild(document.createTextNode(' Aguarde...'));
        } else {
            btn.disabled = false;
            btn.textContent = idleText || btn.dataset.idleText || 'OK';
        }
    }

    function ajax(action, payload) {
        var body = new URLSearchParams();
        body.append('action', action);
        body.append('nonce', cfg.nonce);
        if (payload) {
            Object.keys(payload).forEach(function (k) {
                var val = payload[k];
                if (val === undefined || val === null) return;
                body.append(k, typeof val === 'object' ? JSON.stringify(val) : String(val));
            });
        }
        return fetch(cfg.ajaxUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: body.toString()
        }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok || !j || !j.success) {
                    throw new Error((j && j.data && j.data.message) ? j.data.message : ('HTTP ' + r.status));
                }
                return j.data || {};
            });
        });
    }

    function ajaxUpload(action, formData) {
        formData.append('action', action);
        formData.append('nonce', cfg.nonce);
        return fetch(cfg.ajaxUrl, { method: 'POST', body: formData }).then(function (r) {
            return r.json().then(function (j) {
                if (!r.ok || !j || !j.success) {
                    throw new Error((j && j.data && j.data.message) ? j.data.message : ('HTTP ' + r.status));
                }
                return j.data || {};
            });
        });
    }

    function initials(name) {
        var s = String(name || '?').trim();
        if (!s) return '?';
        var parts = s.split(/\s+/);
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    function fmtMoney(val, currency) {
        var n = Number(val) || 0;
        var sym = currency === 'USD' ? '$' : currency === 'INR' ? '₹' : currency === 'EUR' ? '€' : 'R$ ';
        return sym + n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    }

    function fmtTime(iso) {
        if (!iso) return '—';
        try {
            var d = new Date(iso);
            return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' +
                d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        } catch (e) {
            return String(iso).slice(0, 16);
        }
    }

    function tabUrl(slug, extraParams) {
        var u = new URL(cfg.baseUrl || window.location.href, window.location.origin);
        u.searchParams.set('bxw_tab', slug);
        if (extraParams) {
            Object.keys(extraParams).forEach(function (k) { u.searchParams.set(k, extraParams[k]); });
        }
        return u.toString();
    }

    function updateHeroWaBadge(connected) {
        var badge = document.getElementById('bxw-hero-wa-badge');
        if (!badge) return;
        badge.className = 'bxw-badge ' + (connected ? 'bxw-badge-ok' : 'bxw-badge-warn');
        badge.textContent = connected ? 'Ativo • WhatsApp conectado' : 'Plano ativo • Conectar WhatsApp';
    }

    /* Mercado Pago Checkout handler (Paywall + AI packs) */
    root.addEventListener('click', function (e) {
        var btn = e.target.closest('.bxw-mp-checkout');
        if (!btn) return;
        var itemType = btn.getAttribute('data-item-type') || 'plan';
        var credits = btn.getAttribute('data-credits') || '0';
        var fb = document.getElementById('bxw-checkout-feedback') || document.getElementById('bxw-global-feedback');
        setBtnLoading(btn, true);
        setFeedback(fb, 'Preparando checkout Mercado Pago...', 'info');
        ajax('bxw_start_checkout', { item_type: itemType, credits: credits })
            .then(function (data) {
                if (data.checkout_url) {
                    setFeedback(fb, 'Redirecionando para o Mercado Pago...', 'ok');
                    window.location.href = data.checkout_url;
                }
            })
            .catch(function (err) {
                setBtnLoading(btn, false);
                setFeedback(fb, err.message, 'err');
            });
    });

    /* Modal & Slide-Over Drawer manager */
    var overlay = document.getElementById('bxw-modal-overlay');
    var modalTitle = document.getElementById('bxw-modal-title');
    var modalBody = document.getElementById('bxw-modal-body');
    var modalFoot = document.getElementById('bxw-modal-foot');
    var modalClose = document.getElementById('bxw-modal-close');

    function closeModal() {
        if (!overlay) return;
        overlay.classList.remove('is-open', 'is-drawer');
        overlay.setAttribute('aria-hidden', 'true');
        clear(modalBody);
        clear(modalFoot);
    }

    function openModal(opts) {
        if (!overlay) return;
        modalTitle.textContent = opts.title || '';
        clear(modalBody);
        clear(modalFoot);
        if (opts.body) modalBody.appendChild(opts.body);
        if (opts.footer) opts.footer.forEach(function (f) { modalFoot.appendChild(f); });
        overlay.classList.toggle('is-drawer', Boolean(opts.drawer));
        overlay.classList.add('is-open');
        overlay.setAttribute('aria-hidden', 'false');
    }

    if (modalClose) modalClose.addEventListener('click', closeModal);
    if (overlay) {
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) closeModal();
        });
    }
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && overlay && overlay.classList.contains('is-open')) closeModal();
    });

    var card = root.querySelector('[data-bxw-active-tab]');
    var mount = document.getElementById('bxw-app-mount');
    if (!card || !mount) return;
    var activeTab = card.getAttribute('data-bxw-active-tab');

    /* =====================================================================
     * 1. DASHBOARD (Exact WatBot layout + range toggle + stacked chart)
     * ===================================================================== */
    function renderDashboard() {
        var range = 7;

        function load(force) {
            showLoading(mount, 'Carregando métricas do Dashboard...');
            ajax('bxw_portal_analytics', { range: range, force: force ? '1' : '0' })
                .then(function (d) {
                    updateHeroWaBadge(Boolean(d.whatsapp_connected));
                    clear(mount);

                    var head = el('div', { class: 'bxw-section-head' }, [
                        el('div', {}, [
                            el('h3', { text: 'Olá, ' + (cfg.userName || 'Parceiro BALLX') }),
                            el('p', { class: 'bxw-muted', style: 'margin:4px 0 0', text: (d.whatsapp_connected ? ('WhatsApp: ' + (d.display_phone_number || 'Conectado')) : 'WhatsApp ainda não conectado') })
                        ]),
                        el('div', { class: 'bxw-seg', role: 'group', 'aria-label': 'Período' }, [1, 7, 30, 90].map(function (r) {
                            return el('button', {
                                type: 'button',
                                class: 'bxw-seg-btn' + (range === r ? ' is-active' : ''),
                                text: r === 1 ? 'Today' : (r + ' days'),
                                onclick: function () { range = r; load(true); }
                            });
                        }))
                    ]);
                    mount.appendChild(head);

                    // 4 Attention Cards
                    var attn = d.attention || {};
                    mount.appendChild(el('div', { class: 'bxw-attn-grid' }, [
                        el('div', { class: 'bxw-attn-tile' + (attn.waiting_reply > 0 ? ' is-alert' : '') }, [
                            el('span', { class: 'bxw-muted', text: 'Waiting for a reply' }),
                            el('strong', { text: String(attn.waiting_reply || 0) })
                        ]),
                        el('div', { class: 'bxw-attn-tile' }, [
                            el('span', { class: 'bxw-muted', text: 'Unassigned' }),
                            el('strong', { text: String(attn.unassigned || 0) })
                        ]),
                        el('div', { class: 'bxw-attn-tile' + (attn.windows_closing > 0 ? ' is-alert' : '') }, [
                            el('span', { class: 'bxw-muted', text: 'Reply windows closing' }),
                            el('strong', { text: String(attn.windows_closing || 0) })
                        ]),
                        el('div', { class: 'bxw-attn-tile' + (attn.failed_messages > 0 ? ' is-danger' : '') }, [
                            el('span', { class: 'bxw-muted', text: 'Failed messages (24h)' }),
                            el('strong', { text: String(attn.failed_messages || 0) })
                        ])
                    ]));

                    // 5 KPI Cards
                    var k = d.kpis || {};
                    mount.appendChild(el('div', { class: 'bxw-kpi-grid' }, [
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'New conversations' }), el('strong', { text: String(k.new_conversations || 0) })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Median first reply' }), el('strong', { text: k.median_first_reply_min !== null && k.median_first_reply_min !== undefined ? (k.median_first_reply_min + ' min') : '—' })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Resolved' }), el('strong', { text: String(k.resolved_conversations || 0) })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Deals won' }), el('strong', { text: String(k.deals_won || 0) + ' (' + fmtMoney(k.deals_won_value || 0, 'BRL') + ')' })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Broadcast read rate' }), el('strong', { text: k.broadcast_read_rate !== null && k.broadcast_read_rate !== undefined ? (k.broadcast_read_rate + '%') : '—' })])
                    ]));

                    // Message Volume Chart + Reply Queue
                    var vol = d.message_volume || { series: [], total_incoming: 0, total_outgoing: 0 };
                    var maxTotal = 1;
                    (vol.series || []).forEach(function (pt) {
                        var t = (pt.incoming || 0) + (pt.outgoing || 0);
                        if (t > maxTotal) maxTotal = t;
                    });
                    var bars = (vol.series || []).map(function (pt) {
                        var inPct = Math.round(((pt.incoming || 0) / maxTotal) * 100);
                        var outPct = Math.round(((pt.outgoing || 0) / maxTotal) * 100);
                        return el('div', { class: 'bxw-chart-col', title: pt.label + ': ' + (pt.incoming || 0) + ' in / ' + (pt.outgoing || 0) + ' out' }, [
                            el('div', { class: 'bxw-bar-stack' }, [
                                outPct > 0 ? el('div', { class: 'bxw-bar-out', style: 'height:' + outPct + '%' }) : null,
                                inPct > 0 ? el('div', { class: 'bxw-bar-in', style: 'height:' + inPct + '%' }) : null
                            ]),
                            el('span', { class: 'bxw-chart-lbl', text: (pt.label || '').slice(0, 6) })
                        ]);
                    });

                    var volCard = el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                        el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                            el('h4', { text: 'Message volume' }),
                            el('span', { class: 'bxw-muted', text: 'In: ' + (vol.total_incoming || 0) + ' • Out: ' + (vol.total_outgoing || 0) })
                        ]),
                        el('div', { class: 'bxw-chart-bars' }, bars.length ? bars : [el('p', { class: 'bxw-muted', text: 'Sem mensagens neste período.' })]),
                        el('div', { class: 'bxw-chart-legend' }, [
                            el('span', {}, [el('span', { class: 'bxw-dot-in' }), 'Incoming']),
                            el('span', {}, [el('span', { class: 'bxw-dot-out' }), 'Outgoing'])
                        ])
                    ]);

                    var queueItems = (d.reply_queue || []).map(function (q) {
                        return el('div', {
                            class: 'bxw-queue-item',
                            onclick: function () { window.location.href = tabUrl('inbox', { conv: q.id }); }
                        }, [
                            el('div', {}, [
                                el('strong', { text: q.contact_name || q.contact_phone || 'Contato' }),
                                el('div', { class: 'bxw-muted', text: (q.last_message_text || '').slice(0, 48) })
                            ]),
                            el('span', { class: 'bxw-badge ' + (q.window_24h_open ? 'bxw-badge-ok' : 'bxw-badge-err'), text: q.window_24h_open ? '24h Open' : 'Expired' })
                        ]);
                    });

                    var queueCard = el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                        el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                            el('h4', { text: 'Reply queue' }),
                            el('a', { href: tabUrl('inbox'), class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', text: 'Open Inbox' })
                        ]),
                        queueItems.length ? el('div', {}, queueItems) : el('p', { class: 'bxw-muted', text: 'Tudo em dia! Nenhum cliente aguardando resposta.' })
                    ]);

                    mount.appendChild(el('div', { class: 'bxw-dash-grid' }, [volCard, queueCard]));

                    // Lower 3 cards: Pipeline summary, Campaigns/AI summary, Subscription
                    var ps = d.pipeline_summary || {};
                    var cs = d.campaigns_summary || {};
                    mount.appendChild(el('div', { class: 'bxw-dash-grid-3' }, [
                        el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                            el('div', { class: 'bxw-section-head', style: 'margin-bottom:8px' }, [
                                el('h4', { text: 'Pipeline' }),
                                el('a', { href: tabUrl('pipelines'), class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', text: 'Open' })
                            ]),
                            el('p', { text: 'Open deals: ' + (ps.open_count || 0) + ' • Value: ' + fmtMoney(ps.open_value || 0, 'BRL') }),
                            el('p', { class: 'bxw-muted', text: 'Win rate: ' + (ps.win_rate !== null && ps.win_rate !== undefined ? (ps.win_rate + '%') : '—') })
                        ]),
                        el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                            el('h4', { text: 'Campaigns & AI' }),
                            el('p', { text: 'Automations: ' + (cs.automations_active || 0) + ' • Templates: ' + (cs.templates_approved || 0) }),
                            el('p', { class: 'bxw-muted', text: 'AI replies: ' + (cs.ai_replies_used || 0) + ' / ' + (cs.ai_monthly_limit || 1000) + ' (+' + (cs.ai_extra_credits || 0) + ' extra)' })
                        ]),
                        el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                            el('h4', { text: 'Assinatura Mercado Pago' }),
                            el('p', { text: 'Plano: Founder\'s Plan' }),
                            el('p', { class: 'bxw-muted', text: 'Validade: ' + (cfg.subExpiresAt || '—') })
                        ])
                    ]));

                    // Recent Activity
                    var acts = (d.recent_activity || []).map(function (a) {
                        return el('div', { class: 'bxw-activity-item' }, [
                            el('span', { text: a.text || '' }),
                            el('span', { class: 'bxw-muted', text: fmtTime(a.at) })
                        ]);
                    });
                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('h4', { text: 'Recent Activity' }),
                        acts.length ? el('div', {}, acts) : el('p', { class: 'bxw-muted', text: 'Nenhuma atividade registrada ainda.' })
                    ]));
                })
                .catch(function (err) {
                    clear(mount);
                    setFeedback(null, err.message, 'err');
                });
        }

        load(false);
    }

    /* =====================================================================
     * 2. INBOX (24h expired banner + Templates modal + Assign/Status/AI + Draft)
     * ===================================================================== */
    function renderInbox() {
        clear(mount);
        var urlParams = new URLSearchParams(window.location.search);
        var selectedConvId = urlParams.get('conv') || '';
        var selectedConv = null;
        var teamMembers = [];
        var approvedTemplates = [];
        var statusFilter = 'all';
        var searchVal = '';

        var convListEl = el('div', { class: 'bxw-conv-list' });
        var chatHeaderEl = el('div', { class: 'bxw-chat-header' });
        var chatMsgsEl = el('div', { class: 'bxw-chat-messages' }, [el('p', { class: 'bxw-muted', text: 'Selecione uma conversa à esquerda para visualizar e responder.' })]);
        var bannerSlot = el('div');
        var chatInput = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Digite sua resposta no WhatsApp...' });
        var draftBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', title: 'Rascunho IA (Gemini)', text: '✨ AI Draft' });
        var sendBtn = el('button', { type: 'submit', class: 'bxw-btn bxw-btn-whatsapp', text: 'Enviar' });
        var chatForm = el('form', { class: 'bxw-chat-compose' }, [draftBtn, chatInput, sendBtn]);

        var searchInput = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Buscar conversas...' });
        var statusSelect = el('select', { class: 'bxw-select', 'aria-label': 'Filtrar status' }, [
            el('option', { value: 'all', text: 'All' }),
            el('option', { value: 'open', text: 'Open' }),
            el('option', { value: 'pending', text: 'Pending' }),
            el('option', { value: 'closed', text: 'Closed' }),
            el('option', { value: 'unassigned', text: 'Unassigned' })
        ]);
        statusSelect.addEventListener('change', function () { statusFilter = statusSelect.value; loadConvs(); });
        searchInput.addEventListener('input', function () {
            window.clearTimeout(searchInput._t);
            searchInput._t = window.setTimeout(function () { searchVal = searchInput.value; loadConvs(); }, 300);
        });

        mount.appendChild(el('div', { class: 'bxw-section-head' }, [
            el('h3', { text: 'Inbox Compartilhado' }),
            el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Atualizar', onclick: function () { loadConvs(); if (selectedConvId) openConv(selectedConvId); } })
        ]));

        mount.appendChild(el('div', { class: 'bxw-inbox-grid' }, [
            el('div', { class: 'bxw-conv-sidebar' }, [
                el('div', { class: 'bxw-conv-tools' }, [searchInput, statusSelect]),
                convListEl
            ]),
            el('div', { class: 'bxw-chat-pane' }, [chatHeaderEl, chatMsgsEl, bannerSlot, chatForm])
        ]));

        function openTemplateModal() {
            if (!selectedConvId) return;
            var body = el('div');
            showLoading(body, 'Carregando templates aprovados...');
            var cancelBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal });
            var confirmSendBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Enviar Template', disabled: true });
            openModal({ title: 'Enviar Template WhatsApp', body: body, footer: [cancelBtn, confirmSendBtn] });

            ajax('bxw_portal_templates', {}).then(function (data) {
                approvedTemplates = (data.templates || []).filter(function (t) { return !t.status || t.status === 'APPROVED'; });
                clear(body);
                if (!approvedTemplates.length) {
                    body.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum template aprovado encontrado. Sincronize seus templates na aba Broadcasts.' }));
                    return;
                }
                var tplSelect = el('select', { class: 'bxw-select' }, approvedTemplates.map(function (t) {
                    return el('option', { value: t.name, text: t.name + ' (' + (t.language || 'pt_BR') + ')' });
                }));
                var preview = el('div', { class: 'bxw-subcard', style: 'margin-top:8px;white-space:pre-wrap;font-size:13px' });
                var paramsWrap = el('div', { style: 'margin-top:10px' });

                function syncPreview() {
                    var tpl = approvedTemplates.find(function (x) { return x.name === tplSelect.value; }) || approvedTemplates[0];
                    preview.textContent = tpl.body_text || '';
                    clear(paramsWrap);
                    var matches = (tpl.body_text || '').match(/\{\{\d+\}\}/g) || [];
                    var uniqueCount = new Set(matches).size;
                    for (var i = 1; i <= uniqueCount; i++) {
                        paramsWrap.appendChild(el('div', { class: 'bxw-field' }, [
                            el('label', { text: 'Variável {{' + i + '}}' }),
                            el('input', { type: 'text', class: 'bxw-input bxw-tpl-var', placeholder: 'Valor para {{' + i + '}}' })
                        ]));
                    }
                }
                tplSelect.addEventListener('change', syncPreview);
                body.appendChild(el('div', { class: 'bxw-field' }, [el('label', { text: 'Template Aprovado' }), tplSelect]));
                body.appendChild(preview);
                body.appendChild(paramsWrap);
                syncPreview();
                confirmSendBtn.disabled = false;

                confirmSendBtn.onclick = function () {
                    var tpl = approvedTemplates.find(function (x) { return x.name === tplSelect.value; }) || approvedTemplates[0];
                    var vars = Array.prototype.map.call(body.querySelectorAll('.bxw-tpl-var'), function (inp) { return inp.value.trim(); });
                    setBtnLoading(confirmSendBtn, true);
                    ajax('bxw_portal_send_template', {
                        conversation_id: selectedConvId,
                        template_name: tpl.name,
                        template_language: tpl.language || 'pt_BR',
                        template_params: vars
                    }).then(function () {
                        closeModal();
                        setFeedback(null, 'Template enviado com sucesso!', 'ok');
                        openConv(selectedConvId);
                    }).catch(function (err) {
                        setBtnLoading(confirmSendBtn, false, 'Enviar Template');
                        setFeedback(null, err.message, 'err');
                    });
                };
            }).catch(function (err) {
                clear(body);
                body.appendChild(el('p', { class: 'bxw-feedback is-err', text: err.message }));
            });
        }

        function renderChatHeader(conv) {
            clear(chatHeaderEl);
            if (!conv) return;
            var contact = conv.contacts || {};
            var statusSel = el('select', { class: 'bxw-select', style: 'width:auto;min-height:32px;padding:4px 8px' }, ['open', 'pending', 'closed'].map(function (st) {
                return el('option', { value: st, selected: conv.status === st, text: st.charAt(0).toUpperCase() + st.slice(1) });
            }));
            statusSel.addEventListener('change', function () {
                ajax('bxw_portal_conv_update', { conversation_id: conv.id, status: statusSel.value })
                    .then(function () { setFeedback(null, 'Status atualizado.', 'ok'); loadConvs(); })
                    .catch(function (e) { setFeedback(null, e.message, 'err'); });
            });

            var assignOpts = [el('option', { value: '', text: 'Unassigned' })];
            teamMembers.forEach(function (m) {
                assignOpts.push(el('option', { value: m.user_id, selected: conv.assigned_agent_id === m.user_id, text: m.full_name || m.user_id }));
            });
            var assignSel = el('select', { class: 'bxw-select', style: 'width:auto;min-height:32px;padding:4px 8px' }, assignOpts);
            assignSel.addEventListener('change', function () {
                ajax('bxw_portal_conv_update', { conversation_id: conv.id, assigned_agent_id: assignSel.value })
                    .then(function () { setFeedback(null, 'Responsável atualizado.', 'ok'); })
                    .catch(function (e) { setFeedback(null, e.message, 'err'); });
            });

            var aiChk = el('input', { type: 'checkbox', checked: !conv.ai_autoreply_disabled });
            aiChk.addEventListener('change', function () {
                ajax('bxw_portal_conv_update', { conversation_id: conv.id, ai_autoreply_disabled: aiChk.checked ? '0' : '1' })
                    .then(function () { setFeedback(null, aiChk.checked ? 'IA ativa nesta conversa.' : 'IA pausada nesta conversa.', 'ok'); })
                    .catch(function (e) { setFeedback(null, e.message, 'err'); });
            });

            var winOpen = Boolean(conv.window_24h_open);
            var hrs = Math.floor((conv.window_remaining_minutes || 0) / 60);
            chatHeaderEl.appendChild(el('div', { style: 'display:flex;align-items:center;gap:10px' }, [
                el('span', { class: 'bxw-avatar', text: initials(contact.name || contact.phone) }),
                el('div', {}, [
                    el('strong', { text: contact.name || contact.phone || 'Contato' }),
                    el('div', { class: 'bxw-muted', text: contact.phone || '' })
                ]),
                el('span', { class: 'bxw-badge ' + (winOpen ? 'bxw-badge-ok' : 'bxw-badge-err'), text: winOpen ? ('24h • ' + hrs + 'h') : 'Expired' })
            ]));
            chatHeaderEl.appendChild(el('div', { class: 'bxw-chat-header-controls' }, [
                statusSel,
                assignSel,
                el('label', { class: 'bxw-checkbox-row' }, [aiChk, 'AI'])
            ]));

            clear(bannerSlot);
            if (!winOpen) {
                bannerSlot.appendChild(el('div', { class: 'bxw-window-banner' }, [
                    el('span', { text: '24-hour session expired. Use a template to re-engage.' }),
                    el('button', { type: 'button', class: 'bxw-btn bxw-btn-sm', text: 'Templates', onclick: openTemplateModal })
                ]));
                chatInput.disabled = true;
                chatInput.placeholder = 'Session expired - use a template';
                sendBtn.disabled = true;
                draftBtn.disabled = true;
            } else {
                chatInput.disabled = false;
                chatInput.placeholder = 'Digite sua resposta no WhatsApp...';
                sendBtn.disabled = false;
                draftBtn.disabled = false;
            }
        }

        function openConv(convId) {
            selectedConvId = convId;
            showLoading(chatMsgsEl, 'Carregando mensagens...');
            ajax('bxw_portal_messages', { conversation_id: convId }).then(function (data) {
                selectedConv = data.conversation || null;
                renderChatHeader(selectedConv);
                clear(chatMsgsEl);
                var msgs = data.messages || [];
                if (!msgs.length) {
                    chatMsgsEl.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma mensagem ainda.' }));
                    return;
                }
                msgs.forEach(function (m) {
                    var isIn = m.sender_type === 'customer';
                    var text = m.content_text || (m.template_name ? ('[Template: ' + m.template_name + ']') : ('[' + (m.content_type || 'media') + ']'));
                    var meta = (m.ai_generated ? 'AI • ' : '') + fmtTime(m.created_at) + (m.status ? (' • ' + m.status) : '');
                    chatMsgsEl.appendChild(el('div', { class: 'bxw-bubble ' + (isIn ? 'bxw-bubble-in' : 'bxw-bubble-out') }, [
                        document.createTextNode(text),
                        el('span', { class: 'bxw-bubble-meta', text: meta })
                    ]));
                });
                chatMsgsEl.scrollTop = chatMsgsEl.scrollHeight;
            }).catch(function (err) {
                clear(chatMsgsEl);
                setFeedback(null, err.message, 'err');
            });
        }

        function loadConvs() {
            showLoading(convListEl, 'Carregando conversas...');
            ajax('bxw_portal_conversations', { status: statusFilter, search: searchVal }).then(function (data) {
                teamMembers = data.team_members || [];
                var convs = data.conversations || [];
                clear(convListEl);
                if (!convs.length) {
                    convListEl.appendChild(el('p', { class: 'bxw-muted', style: 'padding:10px', text: 'Nenhuma conversa encontrada.' }));
                    return;
                }
                convs.forEach(function (c) {
                    var contact = c.contacts || {};
                    var item = el('div', {
                        class: 'bxw-conv-item' + (c.id === selectedConvId ? ' is-selected' : ''),
                        onclick: function () {
                            Array.prototype.forEach.call(convListEl.querySelectorAll('.bxw-conv-item'), function (n) { n.classList.remove('is-selected'); });
                            item.classList.add('is-selected');
                            openConv(c.id);
                        }
                    }, [
                        el('span', { class: 'bxw-avatar', text: initials(contact.name || contact.phone) }),
                        el('div', { style: 'min-width:0;flex:1' }, [
                            el('strong', { style: 'display:block;font-size:13px', text: contact.name || contact.phone || 'Contato' }),
                            el('div', { class: 'bxw-muted', style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis', text: c.last_message_text || '' }),
                            el('div', { style: 'display:flex;justify-content:space-between;margin-top:3px;font-size:10.5px' }, [
                                el('span', { class: 'bxw-muted', text: fmtTime(c.last_message_at) }),
                                el('span', { class: 'bxw-badge ' + (c.window_24h_open ? 'bxw-badge-ok' : 'bxw-badge-err'), style: 'padding:1px 6px;font-size:10px', text: c.window_24h_open ? '24h' : 'Exp' })
                            ])
                        ])
                    ]);
                    convListEl.appendChild(item);
                });
                if (selectedConvId && !selectedConv) openConv(selectedConvId);
            }).catch(function (err) {
                clear(convListEl);
                setFeedback(null, err.message, 'err');
            });
        }

        draftBtn.addEventListener('click', function () {
            if (!selectedConvId) return;
            setBtnLoading(draftBtn, true);
            ajax('bxw_portal_ai_draft', { conversation_id: selectedConvId }).then(function (d) {
                chatInput.value = d.draft || '';
                chatInput.focus();
                setFeedback(null, 'Rascunho gerado pela IA — revise e envie.', 'ok');
            }).catch(function (err) {
                setFeedback(null, err.message, 'err');
            }).finally(function () { setBtnLoading(draftBtn, false, '✨ AI Draft'); });
        });

        chatForm.addEventListener('submit', function (e) {
            e.preventDefault();
            if (!selectedConvId) return;
            var text = (chatInput.value || '').trim();
            if (!text) return;
            setBtnLoading(sendBtn, true);
            ajax('bxw_portal_send_message', { conversation_id: selectedConvId, text: text }).then(function () {
                chatInput.value = '';
                openConv(selectedConvId);
            }).catch(function (err) {
                setFeedback(null, err.message, 'err');
            }).finally(function () { setBtnLoading(sendBtn, false, 'Enviar'); });
        });

        loadConvs();
    }

    /* =====================================================================
     * 3. CONTACTS (Full CRUD + Tags + Custom Fields + CSV Import + Export)
     * ===================================================================== */
    function renderContacts() {
        var availableTags = [];
        var customFields = [];
        var searchVal = '';
        var tagFilter = '';
        var tableWrap = el('div', { class: 'bxw-table-wrap' });
        var countLabel = el('p', { class: 'bxw-muted', style: 'margin:4px 0 0', text: 'Carregando contatos...' });
        var tagFilterSel = el('select', { class: 'bxw-select', style: 'max-width:200px' }, [el('option', { value: '', text: 'Filter by tags (All)' })]);
        var searchInp = el('input', { type: 'text', class: 'bxw-input', style: 'max-width:300px', placeholder: 'Search by name, phone, or email...' });

        function openContactDrawer(lead) {
            var isEdit = Boolean(lead && lead.id);
            var nameInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (lead.name || '') : '', placeholder: 'Nome completo' });
            var phoneInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (lead.phone || '') : '', placeholder: '+5511999990000' });
            var emailInp = el('input', { type: 'email', class: 'bxw-input', value: isEdit ? (lead.email || '') : '', placeholder: 'cliente@empresa.com' });
            var compInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (lead.company || '') : '', placeholder: 'Empresa' });
            var noteInp = el('textarea', { class: 'bxw-textarea', rows: '2', placeholder: 'Adicionar nota interna...' });

            var existingTagNames = isEdit ? (lead.tags || []).map(function (t) { return t.name; }) : [];
            var tagChecks = availableTags.map(function (t) {
                var chk = el('input', { type: 'checkbox', value: t.name, checked: existingTagNames.indexOf(t.name) !== -1 });
                return el('label', { class: 'bxw-checkbox-row', style: 'margin-right:10px' }, [chk, t.name]);
            });

            var cfInputs = {};
            var cfNodes = customFields.map(function (cf) {
                var cur = isEdit && lead.custom_values ? (lead.custom_values[cf.id] || '') : '';
                var inp = el('input', { type: cf.field_type === 'number' ? 'number' : (cf.field_type === 'date' ? 'date' : 'text'), class: 'bxw-input', value: cur });
                cfInputs[cf.id] = inp;
                return el('div', { class: 'bxw-field' }, [el('label', { text: cf.field_name }), inp]);
            });

            var body = el('div', {}, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Name' }), nameInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Phone (E.164)*' }), phoneInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Email' }), emailInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Company' }), compInp]),
                tagChecks.length ? el('div', { class: 'bxw-field' }, [el('label', { text: 'Tags' }), el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px' }, tagChecks)]) : null,
                cfNodes.length ? el('div', { class: 'bxw-subcard', style: 'margin-bottom:10px' }, [el('h4', { text: 'Custom Fields' })].concat(cfNodes)) : null,
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Internal Note' }), noteInp])
            ]);

            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Save Changes' : 'Create Contact' });
            var footer = [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), saveBtn];
            if (isEdit) {
                var delBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-danger', text: 'Delete', style: 'margin-right:auto' });
                delBtn.onclick = function () {
                    if (!window.confirm('Excluir este contato permanentemente?')) return;
                    setBtnLoading(delBtn, true);
                    ajax('bxw_portal_lead_delete', { lead_id: lead.id }).then(function () {
                        closeModal();
                        setFeedback(null, 'Contato excluído.', 'ok');
                        loadLeads();
                    }).catch(function (e) { setBtnLoading(delBtn, false, 'Delete'); setFeedback(null, e.message, 'err'); });
                };
                footer.unshift(delBtn);
            }

            saveBtn.onclick = function () {
                var selectedTags = Array.prototype.filter.call(body.querySelectorAll('input[type="checkbox"]:checked'), function () { return true; }).map(function (c) { return c.value; });
                var cv = {};
                Object.keys(cfInputs).forEach(function (fid) { cv[fid] = cfInputs[fid].value.trim(); });
                var payload = {
                    name: nameInp.value.trim(),
                    phone: phoneInp.value.trim(),
                    email: emailInp.value.trim(),
                    company: compInp.value.trim(),
                    tags: selectedTags,
                    custom_values: cv,
                    note: noteInp.value.trim()
                };
                if (isEdit) payload.lead_id = lead.id;
                setBtnLoading(saveBtn, true);
                ajax(isEdit ? 'bxw_portal_lead_update' : 'bxw_portal_lead_create', payload).then(function () {
                    closeModal();
                    setFeedback(null, isEdit ? 'Contato atualizado!' : 'Contato criado!', 'ok');
                    loadLeads();
                }).catch(function (e) { setBtnLoading(saveBtn, false, isEdit ? 'Save Changes' : 'Create Contact'); setFeedback(null, e.message, 'err'); });
            };

            openModal({ title: isEdit ? 'Edit Contact' : 'Add Contact', body: body, footer: footer, drawer: true });
        }

        function openTagsModal() {
            var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Nome da tag (ex.: VIP)' });
            var colorInp = el('input', { type: 'color', value: '#22c55e', style: 'height:38px;width:54px;border:none;background:transparent;cursor:pointer' });
            var addBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Add' });
            var listEl = el('div', { style: 'margin-top:12px' });

            function renderList() {
                clear(listEl);
                if (!availableTags.length) {
                    listEl.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma tag criada.' }));
                    return;
                }
                availableTags.forEach(function (t) {
                    listEl.appendChild(el('div', { class: 'bxw-queue-item', style: 'cursor:default' }, [
                        el('span', { class: 'bxw-tag-chip', style: 'background:' + (t.color || '#22c55e'), text: t.name }),
                        el('button', {
                            type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete',
                            onclick: function () {
                                ajax('bxw_portal_tag_delete', { tag_id: t.id }).then(function () {
                                    availableTags = availableTags.filter(function (x) { return x.id !== t.id; });
                                    renderList();
                                    loadLeads();
                                });
                            }
                        })
                    ]));
                });
            }
            addBtn.onclick = function () {
                if (!nameInp.value.trim()) return;
                setBtnLoading(addBtn, true);
                ajax('bxw_portal_tag_create', { name: nameInp.value.trim(), color: colorInp.value }).then(function (d) {
                    nameInp.value = '';
                    if (d.tag) availableTags.push(d.tag);
                    renderList();
                    loadLeads();
                }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(addBtn, false, '+ Add'); });
            };
            renderList();
            openModal({
                title: 'Manage Tags',
                body: el('div', {}, [el('div', { class: 'bxw-actions-row' }, [nameInp, colorInp, addBtn]), listEl]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Close', onclick: closeModal })]
            });
        }

        function openCustomFieldsModal() {
            var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: CPF / Loja / Aniversário' });
            var typeSel = el('select', { class: 'bxw-select', style: 'max-width:130px' }, [
                el('option', { value: 'text', text: 'Text' }),
                el('option', { value: 'number', text: 'Number' }),
                el('option', { value: 'date', text: 'Date' })
            ]);
            var addBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Add' });
            var listEl = el('div', { style: 'margin-top:12px' });

            function renderList() {
                clear(listEl);
                if (!customFields.length) {
                    listEl.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum campo personalizado criado.' }));
                    return;
                }
                customFields.forEach(function (f) {
                    listEl.appendChild(el('div', { class: 'bxw-queue-item', style: 'cursor:default' }, [
                        el('span', { text: f.field_name + ' (' + f.field_type + ')' }),
                        el('button', {
                            type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete',
                            onclick: function () {
                                ajax('bxw_portal_field_delete', { field_id: f.id }).then(function () {
                                    customFields = customFields.filter(function (x) { return x.id !== f.id; });
                                    renderList();
                                    loadLeads();
                                });
                            }
                        })
                    ]));
                });
            }
            addBtn.onclick = function () {
                if (!nameInp.value.trim()) return;
                setBtnLoading(addBtn, true);
                ajax('bxw_portal_field_create', { field_name: nameInp.value.trim(), field_type: typeSel.value }).then(function (d) {
                    nameInp.value = '';
                    if (d.custom_field) customFields.push(d.custom_field);
                    renderList();
                    loadLeads();
                }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(addBtn, false, '+ Add'); });
            };
            renderList();
            openModal({
                title: 'Custom Fields',
                body: el('div', {}, [el('div', { class: 'bxw-actions-row' }, [nameInp, typeSel, addBtn]), listEl]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Close', onclick: closeModal })]
            });
        }

        function openImportModal() {
            var ta = el('textarea', { class: 'bxw-textarea', rows: '6', placeholder: 'phone,name,email,company,tags\n+5511999990001,Maria Silva,maria@loja.com,Loja X,VIP|Lead' });
            var importBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Import CSV' });
            importBtn.onclick = function () {
                setBtnLoading(importBtn, true);
                ajax('bxw_portal_lead_import', { csv: ta.value }).then(function (d) {
                    closeModal();
                    setFeedback(null, 'Importado! Criados: ' + (d.created || 0) + ' • Atualizados: ' + (d.updated || 0), 'ok');
                    loadLeads();
                }).catch(function (e) { setBtnLoading(importBtn, false, 'Import CSV'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: 'Import Contacts (CSV)',
                body: el('div', {}, [el('p', { class: 'bxw-muted', text: 'Formato: phone,name,email,company,tags (até 200 por vez; tags separadas por |)' }), ta]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), importBtn]
            });
        }

        function loadLeads() {
            showLoading(tableWrap, 'Carregando contatos...');
            ajax('bxw_portal_leads', { search: searchVal, tag_id: tagFilter }).then(function (d) {
                availableTags = d.available_tags || [];
                customFields = d.custom_fields || [];
                var leads = d.leads || [];
                countLabel.textContent = 'Manage your contact list. ' + (d.total || leads.length) + ' total contacts.';

                // Update tag filter select
                clear(tagFilterSel);
                tagFilterSel.appendChild(el('option', { value: '', text: 'Filter by tags (All)' }));
                availableTags.forEach(function (t) {
                    tagFilterSel.appendChild(el('option', { value: t.id, selected: tagFilter === t.id, text: t.name }));
                });

                clear(tableWrap);
                if (!leads.length) {
                    tableWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum contato encontrado.' }));
                    return;
                }
                var rows = leads.map(function (l) {
                    var tagsCell = (l.tags || []).length
                        ? el('td', {}, (l.tags || []).map(function (t) { return el('span', { class: 'bxw-tag-chip', style: 'background:' + (t.color || '#22c55e'), text: t.name }); }))
                        : el('td', { text: '-' });
                    return el('tr', {}, [
                        el('td', {}, [el('strong', { text: l.name || '-' })]),
                        el('td', { text: l.phone || '-' }),
                        el('td', { text: l.email || '-' }),
                        el('td', { text: l.company || '-' }),
                        tagsCell,
                        el('td', { text: fmtTime(l.created_at) }),
                        el('td', {}, [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Edit', onclick: function () { openContactDrawer(l); } })])
                    ]);
                });
                tableWrap.appendChild(el('table', { class: 'bxw-table' }, [
                    el('thead', {}, [el('tr', {}, [el('th', { text: 'Name' }), el('th', { text: 'Phone' }), el('th', { text: 'Email' }), el('th', { text: 'Company' }), el('th', { text: 'Tags' }), el('th', { text: 'Created' }), el('th', { text: 'Actions' })])]),
                    el('tbody', {}, rows)
                ]));
            }).catch(function (err) { clear(tableWrap); setFeedback(null, err.message, 'err'); });
        }

        clear(mount);
        mount.appendChild(el('div', { class: 'bxw-section-head' }, [
            el('div', {}, [el('h3', { text: 'Contacts' }), countLabel]),
            el('div', { class: 'bxw-actions-row' }, [
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Custom fields', onclick: openCustomFieldsModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Tags', onclick: openTagsModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Import', onclick: openImportModal }),
                el('button', {
                    type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Export',
                    onclick: function (e) {
                        var b = e.currentTarget;
                        setBtnLoading(b, true);
                        ajax('bxw_portal_export', {}).then(function (d) {
                            var blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
                            var url = URL.createObjectURL(blob);
                            var a = document.createElement('a');
                            a.href = url; a.download = 'watbot-export.json'; a.click();
                            URL.revokeObjectURL(url);
                        }).catch(function (err) { setFeedback(null, err.message, 'err'); }).finally(function () { setBtnLoading(b, false, 'Export'); });
                    }
                }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Add Contact', onclick: function () { openContactDrawer(null); } })
            ])
        ]));
        mount.appendChild(el('div', { class: 'bxw-actions-row', style: 'margin-bottom:10px' }, [searchInp, tagFilterSel]));
        mount.appendChild(tableWrap);

        searchInp.addEventListener('input', function () {
            window.clearTimeout(searchInp._t);
            searchInp._t = window.setTimeout(function () { searchVal = searchInp.value; loadLeads(); }, 300);
        });
        tagFilterSel.addEventListener('change', function () { tagFilter = tagFilterSel.value; loadLeads(); });
        loadLeads();
    }

    /* =====================================================================
     * 4. PIPELINES (Exact WatBot Kanban + 6 KPIs + New Pipeline + Deal Drawer)
     * ===================================================================== */
    function renderPipelines() {
        var selectedPipeId = '';
        var pipelines = [];
        var stages = [];
        var deals = [];
        var teamMembers = [];
        var allContacts = [];

        function load(pipeId) {
            showLoading(mount, 'Carregando Pipelines & Kanban...');
            Promise.all([
                ajax('bxw_portal_pipelines', { pipeline_id: pipeId || '' }),
                allContacts.length ? Promise.resolve({ leads: allContacts }) : ajax('bxw_portal_leads', { search: '' })
            ]).then(function (res) {
                var d = res[0];
                allContacts = (res[1] && res[1].leads) ? res[1].leads : [];
                pipelines = d.pipelines || [];
                selectedPipeId = d.selected_pipeline_id || (pipelines[0] ? pipelines[0].id : '');
                stages = d.stages || [];
                deals = d.deals || [];
                teamMembers = d.team_members || [];
                draw(d.analytics || {});
            }).catch(function (err) {
                clear(mount);
                setFeedback(null, err.message, 'err');
            });
        }

        function openNewPipelineModal() {
            var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'e.g., Enterprise Sales' });
            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Create Pipeline' });
            saveBtn.onclick = function () {
                if (!nameInp.value.trim()) return;
                setBtnLoading(saveBtn, true);
                ajax('bxw_portal_pipeline_create', { name: nameInp.value.trim() }).then(function (d) {
                    closeModal();
                    setFeedback(null, 'Pipeline criado!', 'ok');
                    load(d.pipeline ? d.pipeline.id : '');
                }).catch(function (e) { setBtnLoading(saveBtn, false, 'Create Pipeline'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: 'New Pipeline',
                body: el('div', {}, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Pipeline Name' }), nameInp]),
                    el('p', { class: 'bxw-muted', text: 'Default stages (New Lead → Won) will be created automatically.' })
                ]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), saveBtn]
            });
        }

        function openDealDrawer(deal, defaultStageId) {
            var isEdit = Boolean(deal && deal.id);
            var titleInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (deal.title || '') : '', placeholder: 'Deal title' });
            var contactSel = el('select', { class: 'bxw-select' }, [el('option', { value: '', text: 'Select a contact' })].concat(allContacts.map(function (c) {
                return el('option', { value: c.id, selected: isEdit && deal.contact_id === c.id, text: (c.name || c.phone) + ' (' + (c.phone || '') + ')' });
            })));
            var valInp = el('input', { type: 'number', step: '0.01', min: '0', class: 'bxw-input', value: isEdit ? String(deal.value || 0) : '0' });
            var currSel = el('select', { class: 'bxw-select' }, ['BRL', 'USD', 'INR', 'EUR'].map(function (c) {
                return el('option', { value: c, selected: (isEdit ? (deal.currency || 'BRL') : 'BRL') === c, text: c });
            }));
            var dateInp = el('input', { type: 'date', class: 'bxw-input', value: isEdit && deal.expected_close_date ? String(deal.expected_close_date).slice(0, 10) : '' });
            var stageSel = el('select', { class: 'bxw-select' }, stages.map(function (s) {
                var target = isEdit ? deal.stage_id : (defaultStageId || (stages[0] ? stages[0].id : ''));
                return el('option', { value: s.id, selected: target === s.id, text: s.name });
            }));
            var assignSel = el('select', { class: 'bxw-select' }, [el('option', { value: '', text: 'Unassigned' })].concat(teamMembers.map(function (m) {
                return el('option', { value: m.user_id, selected: isEdit && deal.assigned_to === m.user_id, text: m.full_name || m.user_id });
            })));
            var statusSel = el('select', { class: 'bxw-select' }, ['open', 'won', 'lost'].map(function (st) {
                return el('option', { value: st, selected: (isEdit ? (deal.status || 'open') : 'open') === st, text: st.charAt(0).toUpperCase() + st.slice(1) });
            }));
            var notesInp = el('textarea', { class: 'bxw-textarea', rows: '3', placeholder: 'Add notes...' });
            if (isEdit && deal.notes) notesInp.value = deal.notes;

            var body = el('div', {}, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Title*' }), titleInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Contact' }), contactSel]),
                el('div', { class: 'bxw-form-grid' }, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Value' }), valInp]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Currency' }), currSel])
                ]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Expected Close Date' }), dateInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Stage' }), stageSel]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Assigned To' }), assignSel]),
                isEdit ? el('div', { class: 'bxw-field' }, [el('label', { text: 'Status' }), statusSel]) : null,
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Notes' }), notesInp])
            ]);

            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Save Changes' : 'Create Deal' });
            var footer = [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), saveBtn];
            if (isEdit) {
                var delBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-danger', text: 'Delete Deal', style: 'margin-right:auto' });
                delBtn.onclick = function () {
                    if (!window.confirm('Excluir este negócio?')) return;
                    setBtnLoading(delBtn, true);
                    ajax('bxw_portal_deal_delete', { deal_id: deal.id }).then(function () {
                        closeModal();
                        setFeedback(null, 'Negócio excluído.', 'ok');
                        load(selectedPipeId);
                    }).catch(function (e) { setBtnLoading(delBtn, false, 'Delete Deal'); setFeedback(null, e.message, 'err'); });
                };
                footer.unshift(delBtn);
            }

            saveBtn.onclick = function () {
                var payload = {
                    title: titleInp.value.trim(),
                    pipeline_id: selectedPipeId,
                    stage_id: stageSel.value,
                    contact_id: contactSel.value,
                    assigned_to: assignSel.value,
                    value: valInp.value || '0',
                    currency: currSel.value,
                    expected_close_date: dateInp.value,
                    notes: notesInp.value.trim(),
                    status: isEdit ? statusSel.value : 'open'
                };
                if (isEdit) payload.deal_id = deal.id;
                setBtnLoading(saveBtn, true);
                ajax(isEdit ? 'bxw_portal_deal_update' : 'bxw_portal_deal_create', payload).then(function () {
                    closeModal();
                    setFeedback(null, isEdit ? 'Negócio atualizado!' : 'Negócio criado!', 'ok');
                    load(selectedPipeId);
                }).catch(function (e) { setBtnLoading(saveBtn, false, isEdit ? 'Save Changes' : 'Create Deal'); setFeedback(null, e.message, 'err'); });
            };

            openModal({ title: isEdit ? 'Edit Deal' : 'New Deal', body: body, footer: footer, drawer: true });
        }

        function draw(a) {
            clear(mount);
            var pipeSel = el('select', { class: 'bxw-select', style: 'width:auto;min-width:190px' }, pipelines.map(function (p) {
                return el('option', { value: p.id, selected: p.id === selectedPipeId, text: p.name });
            }));
            pipeSel.addEventListener('change', function () { load(pipeSel.value); });

            var headActions = [
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: '+ Add Pipeline', onclick: openNewPipelineModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Add Deal', onclick: function () { openDealDrawer(null, stages[0] ? stages[0].id : ''); } })
            ];
            if (pipelines.length > 1) {
                headActions.unshift(el('button', {
                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete Pipeline',
                    onclick: function () {
                        if (!window.confirm('Excluir este pipeline e todos os negócios?')) return;
                        ajax('bxw_portal_pipeline_delete', { pipeline_id: selectedPipeId }).then(function () { load(''); }).catch(function (e) { setFeedback(null, e.message, 'err'); });
                    }
                }));
            }

            mount.appendChild(el('div', { class: 'bxw-section-head' }, [
                el('div', { class: 'bxw-actions-row' }, [el('h3', { text: 'Pipelines' }), pipeSel]),
                el('div', { class: 'bxw-actions-row' }, headActions)
            ]));

            // 6 KPI Tiles matching WatBot screenshot
            mount.appendChild(el('div', { class: 'bxw-kpi-grid' }, [
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'TOTAL DEALS' }), el('strong', { text: String(a.total_deals || 0) })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'PIPELINE VALUE' }), el('strong', { text: fmtMoney(a.pipeline_value || 0, 'BRL') })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'AVG DEAL SIZE' }), el('strong', { text: fmtMoney(a.avg_deal_size || 0, 'BRL') })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'WEIGHTED VALUE' }), el('strong', { text: fmtMoney(a.weighted_value || 0, 'BRL') })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'WON THIS MONTH' }), el('strong', { text: String(a.won_this_month || 0) })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'LOST THIS MONTH' }), el('strong', { text: String(a.lost_this_month || 0) })])
            ]));

            // Kanban Columns
            var cols = stages.map(function (st) {
                var stDeals = deals.filter(function (d) { return d.stage_id === st.id; });
                var stTotal = stDeals.reduce(function (s, d) { return s + (Number(d.value) || 0); }, 0);
                var listEl = el('div', { class: 'bxw-kanban-list' });

                if (!stDeals.length) {
                    listEl.appendChild(el('p', { class: 'bxw-muted', style: 'text-align:center;margin:24px 0', text: 'Drop a deal here' }));
                } else {
                    stDeals.forEach(function (deal) {
                        var cardNode = el('div', {
                            class: 'bxw-deal-card',
                            draggable: 'true',
                            onclick: function () { openDealDrawer(deal); }
                        }, [
                            el('strong', { text: deal.title }),
                            el('div', { class: 'bxw-deal-val', text: fmtMoney(deal.value, deal.currency || 'BRL') }),
                            deal.contact ? el('div', { class: 'bxw-muted', text: deal.contact.name || deal.contact.phone }) : null
                        ]);
                        cardNode.addEventListener('dragstart', function (ev) {
                            ev.dataTransfer.setData('text/plain', deal.id);
                        });
                        listEl.appendChild(cardNode);
                    });
                }

                var col = el('div', { class: 'bxw-kanban-col' }, [
                    el('div', { class: 'bxw-kanban-head', style: 'border-top-color:' + (st.color || '#3B82F6') }, [
                        el('div', {}, [
                            el('strong', { text: st.name }),
                            el('div', { class: 'bxw-muted', text: fmtMoney(stTotal, 'BRL') })
                        ]),
                        el('span', { class: 'bxw-badge', text: String(stDeals.length) })
                    ]),
                    listEl,
                    el('div', { class: 'bxw-kanban-foot' }, [
                        el('button', { type: 'button', class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', style: 'width:100%', text: '+ Add Deal', onclick: function () { openDealDrawer(null, st.id); } })
                    ])
                ]);

                col.addEventListener('dragover', function (ev) { ev.preventDefault(); col.classList.add('is-dropover'); });
                col.addEventListener('dragleave', function () { col.classList.remove('is-dropover'); });
                col.addEventListener('drop', function (ev) {
                    ev.preventDefault();
                    col.classList.remove('is-dropover');
                    var dealId = ev.dataTransfer.getData('text/plain');
                    if (!dealId) return;
                    ajax('bxw_portal_deal_update', { deal_id: dealId, stage_id: st.id })
                        .then(function () { load(selectedPipeId); })
                        .catch(function (e) { setFeedback(null, e.message, 'err'); });
                });
                return col;
            });

            mount.appendChild(el('div', { class: 'bxw-kanban-wrap' }, cols));
        }

        load('');
    }

    /* =====================================================================
     * 5. BROADCASTS & TEMPLATES (Full CRUD + Meta Sync)
     * ===================================================================== */
    function renderBroadcasts() {
        var bcWrap = el('div', { class: 'bxw-table-wrap' });
        var tplWrap = el('div', { class: 'bxw-table-wrap' });
        var tplSel = el('select', { class: 'bxw-select' });
        var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: Promoção da Semana' });
        var phonesInp = el('textarea', { class: 'bxw-textarea', rows: '3', placeholder: '5511999998888\n5511988887777' });
        var sendBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Launch Broadcast' });
        var templates = [];

        function loadAll() {
            showLoading(bcWrap, 'Carregando campanhas...');
            showLoading(tplWrap, 'Carregando templates...');
            Promise.all([ajax('bxw_portal_templates', {}), ajax('bxw_portal_broadcasts', {})]).then(function (res) {
                templates = res[0].templates || [];
                var bcs = res[1].broadcasts || [];

                clear(tplSel);
                var approved = templates.filter(function (t) { return !t.status || t.status === 'APPROVED'; });
                if (!approved.length) {
                    tplSel.appendChild(el('option', { value: '', text: 'Nenhum template aprovado' }));
                } else {
                    approved.forEach(function (t) {
                        tplSel.appendChild(el('option', { value: t.name + '|' + (t.language || 'pt_BR'), text: t.name + ' (' + (t.language || 'pt_BR') + ')' }));
                    });
                }

                clear(tplWrap);
                if (!templates.length) {
                    tplWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum template salvo. Clique em Sync from Meta ou crie um rascunho.' }));
                } else {
                    tplWrap.appendChild(el('table', { class: 'bxw-table' }, [
                        el('thead', {}, [el('tr', {}, [el('th', { text: 'Name' }), el('th', { text: 'Category' }), el('th', { text: 'Lang' }), el('th', { text: 'Status' }), el('th', { text: 'Body' }), el('th', { text: 'Actions' })])]),
                        el('tbody', {}, templates.map(function (t) {
                            return el('tr', {}, [
                                el('td', {}, [el('strong', { text: t.name })]),
                                el('td', { text: t.category || '-' }),
                                el('td', { text: t.language || 'pt_BR' }),
                                el('td', {}, [el('span', { class: 'bxw-badge ' + (t.status === 'APPROVED' ? 'bxw-badge-ok' : 'bxw-badge-warn'), text: t.status || 'DRAFT' })]),
                                el('td', { text: (t.body_text || '').slice(0, 70) }),
                                el('td', {}, [el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete',
                                    onclick: function () {
                                        if (!window.confirm('Excluir este template?')) return;
                                        ajax('bxw_portal_template_delete', { template_id: t.id }).then(loadAll).catch(function (e) { setFeedback(null, e.message, 'err'); });
                                    }
                                })])
                            ]);
                        }))
                    ]));
                }

                clear(bcWrap);
                if (!bcs.length) {
                    bcWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma campanha disparada ainda.' }));
                } else {
                    bcWrap.appendChild(el('table', { class: 'bxw-table' }, [
                        el('thead', {}, [el('tr', {}, [el('th', { text: 'Campaign' }), el('th', { text: 'Template' }), el('th', { text: 'Status' }), el('th', { text: 'Sent / Read / Fail' }), el('th', { text: 'Actions' })])]),
                        el('tbody', {}, bcs.map(function (b) {
                            return el('tr', {}, [
                                el('td', {}, [el('strong', { text: b.name })]),
                                el('td', { text: b.template_name || '-' }),
                                el('td', {}, [el('span', { class: 'bxw-badge bxw-badge-info', text: b.status || 'sent' })]),
                                el('td', { text: (b.sent_count || 0) + ' / ' + (b.read_count || 0) + ' / ' + (b.failed_count || 0) }),
                                el('td', {}, [el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete',
                                    onclick: function () {
                                        if (!window.confirm('Excluir esta campanha?')) return;
                                        ajax('bxw_portal_broadcast_delete', { broadcast_id: b.id }).then(loadAll).catch(function (e) { setFeedback(null, e.message, 'err'); });
                                    }
                                })])
                            ]);
                        }))
                    ]));
                }
            }).catch(function (e) { setFeedback(null, e.message, 'err'); });
        }

        function openNewTemplateModal() {
            var nInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'ex.: boas_vindas_oferta' });
            var cSel = el('select', { class: 'bxw-select' }, [el('option', { value: 'UTILITY', text: 'Utility' }), el('option', { value: 'MARKETING', text: 'Marketing' }), el('option', { value: 'AUTHENTICATION', text: 'Authentication' })]);
            var lInp = el('input', { type: 'text', class: 'bxw-input', value: 'pt_BR' });
            var bInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Olá {{1}}, temos uma novidade!' });
            var fInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Rodapé opcional' });
            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Save Draft' });
            saveBtn.onclick = function () {
                setBtnLoading(saveBtn, true);
                ajax('bxw_portal_template_create', { name: nInp.value.trim(), category: cSel.value, language: lInp.value.trim(), body_text: bInp.value.trim(), footer_text: fInp.value.trim() }).then(function () {
                    closeModal(); setFeedback(null, 'Rascunho de template criado!', 'ok'); loadAll();
                }).catch(function (e) { setBtnLoading(saveBtn, false, 'Save Draft'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: 'New Template Draft',
                body: el('div', {}, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Name (lowercase_underscore)' }), nInp]),
                    el('div', { class: 'bxw-form-grid' }, [el('div', { class: 'bxw-field' }, [el('label', { text: 'Category' }), cSel]), el('div', { class: 'bxw-field' }, [el('label', { text: 'Language' }), lInp])]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Body Text' }), bInp]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Footer (optional)' }), fInp])
                ]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), saveBtn]
            });
        }

        sendBtn.onclick = function () {
            var val = tplSel.value || '';
            var parts = val.split('|');
            if (!parts[0]) { setFeedback(null, 'Selecione um template aprovado.', 'err'); return; }
            setBtnLoading(sendBtn, true);
            ajax('bxw_portal_broadcast_send', { name: nameInp.value.trim(), template_name: parts[0], template_language: parts[1] || 'pt_BR', phones: phonesInp.value }).then(function (d) {
                nameInp.value = ''; phonesInp.value = '';
                setFeedback(null, 'Campanha iniciada para ' + (d.total_recipients || 0) + ' destinatários!', 'ok');
                loadAll();
            }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(sendBtn, false, 'Launch Broadcast'); });
        };

        var syncBtn = el('button', {
            type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Sync from Meta',
            onclick: function () {
                setBtnLoading(syncBtn, true);
                ajax('bxw_portal_template_sync', {}).then(function (d) {
                    setFeedback(null, 'Sincronizados ' + (d.total || 0) + ' templates da Meta!', 'ok');
                    loadAll();
                }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(syncBtn, false, 'Sync from Meta'); });
            }
        });

        clear(mount);
        mount.appendChild(el('h3', { text: 'Broadcasts & Meta Templates' }));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'New Broadcast Campaign' }),
            el('div', { class: 'bxw-form-grid' }, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Campaign Name' }), nameInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Approved Template' }), tplSel])
            ]),
            el('div', { class: 'bxw-field' }, [el('label', { text: 'Phones (1 per line, with country code)' }), phonesInp]),
            sendBtn
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [el('h4', { text: 'Campaign History' }), bcWrap]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                el('h4', { text: 'WhatsApp Templates' }),
                el('div', { class: 'bxw-actions-row' }, [syncBtn, el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp bxw-btn-sm', text: '+ New Template', onclick: openNewTemplateModal })])
            ]),
            tplWrap
        ]));
        loadAll();
    }

    /* =====================================================================
     * 6. AUTOMATIONS (Full CRUD: Create, Edit, Toggle, Delete)
     * ===================================================================== */
    function renderAutomations() {
        var listWrap = el('div', { class: 'bxw-table-wrap' });

        function openAutoModal(auto) {
            var isEdit = Boolean(auto && auto.id);
            var nInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (auto.name || '') : '', placeholder: 'Ex.: Boas-vindas' });
            var tSel = el('select', { class: 'bxw-select' }, [
                el('option', { value: 'keyword', selected: !isEdit || auto.trigger_type === 'keyword', text: 'Keyword' }),
                el('option', { value: 'first_message', selected: isEdit && auto.trigger_type === 'first_message', text: 'First Message' }),
                el('option', { value: 'any_message', selected: isEdit && auto.trigger_type === 'any_message', text: 'Any Message' })
            ]);
            var kVal = isEdit && auto.trigger_config && Array.isArray(auto.trigger_config.keywords) ? auto.trigger_config.keywords.join(', ') : '';
            var kInp = el('input', { type: 'text', class: 'bxw-input', value: kVal, placeholder: 'Ex.: preço, catálogo' });
            var rInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Mensagem automática de resposta...' });
            if (isEdit && auto.reply_text) rInp.value = auto.reply_text;
            var activeChk = el('input', { type: 'checkbox', checked: !isEdit || Boolean(auto.is_active) });
            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Save Changes' : 'Create Automation' });

            saveBtn.onclick = function () {
                var payload = {
                    name: nInp.value.trim(),
                    trigger_type: tSel.value,
                    keyword: kInp.value.trim(),
                    reply_text: rInp.value.trim(),
                    is_active: activeChk.checked ? '1' : '0'
                };
                if (isEdit) payload.automation_id = auto.id;
                setBtnLoading(saveBtn, true);
                ajax(isEdit ? 'bxw_portal_auto_update' : 'bxw_portal_auto_create', payload).then(function () {
                    closeModal(); setFeedback(null, isEdit ? 'Automação atualizada!' : 'Automação criada!', 'ok'); load();
                }).catch(function (e) { setBtnLoading(saveBtn, false, isEdit ? 'Save Changes' : 'Create Automation'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: isEdit ? 'Edit Automation' : 'New Automation',
                body: el('div', {}, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Name*' }), nInp]),
                    el('div', { class: 'bxw-form-grid' }, [
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Trigger' }), tSel]),
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Keyword(s) comma-separated' }), kInp])
                    ]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Reply Message*' }), rInp]),
                    el('label', { class: 'bxw-checkbox-row' }, [activeChk, 'Active immediately'])
                ]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), saveBtn]
            });
        }

        function load() {
            showLoading(listWrap, 'Carregando automações...');
            ajax('bxw_portal_automations', {}).then(function (d) {
                var items = d.automations || [];
                clear(listWrap);
                if (!items.length) {
                    listWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma automação criada ainda.' }));
                    return;
                }
                listWrap.appendChild(el('table', { class: 'bxw-table' }, [
                    el('thead', {}, [el('tr', {}, [el('th', { text: 'Name' }), el('th', { text: 'Trigger' }), el('th', { text: 'Reply Preview' }), el('th', { text: 'Status' }), el('th', { text: 'Actions' })])]),
                    el('tbody', {}, items.map(function (a) {
                        var kws = a.trigger_config && Array.isArray(a.trigger_config.keywords) ? (' (' + a.trigger_config.keywords.join(', ') + ')') : '';
                        return el('tr', {}, [
                            el('td', {}, [el('strong', { text: a.name })]),
                            el('td', { text: (a.trigger_type || 'keyword') + kws }),
                            el('td', { text: (a.reply_text || '-').slice(0, 55) }),
                            el('td', {}, [el('span', { class: 'bxw-badge ' + (a.is_active ? 'bxw-badge-ok' : 'bxw-badge-warn'), text: a.is_active ? 'Active' : 'Paused' })]),
                            el('td', {}, [el('div', { class: 'bxw-actions-row' }, [
                                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Edit', onclick: function () { openAutoModal(a); } }),
                                el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', text: a.is_active ? 'Pause' : 'Activate',
                                    onclick: function () { ajax('bxw_portal_auto_toggle', { automation_id: a.id, is_active: a.is_active ? '0' : '1' }).then(load); }
                                }),
                                el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete',
                                    onclick: function () {
                                        if (!window.confirm('Excluir esta automação?')) return;
                                        ajax('bxw_portal_auto_delete', { automation_id: a.id }).then(load);
                                    }
                                })
                            ])])
                        ]);
                    }))
                ]));
            }).catch(function (e) { clear(listWrap); setFeedback(null, e.message, 'err'); });
        }

        clear(mount);
        mount.appendChild(el('div', { class: 'bxw-section-head' }, [
            el('h3', { text: 'Automations (24/7)' }),
            el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ New Automation', onclick: function () { openAutoModal(null); } })
        ]));
        mount.appendChild(listWrap);
        load();
    }

    /* =====================================================================
     * 7. AI AGENTS & KNOWLEDGE BASE (Config + PDF/Word Upload + FAQ CRUD)
     * ===================================================================== */
    function renderAi() {
        var promptInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Instruções do seu agente Gemini...' });
        var autoChk = el('input', { type: 'checkbox' });
        var maxInp = el('input', { type: 'number', min: '1', max: '100', class: 'bxw-input', style: 'max-width:110px', value: '10' });
        var saveAiBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Save AI Settings' });

        var docTitle = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Título opcional' });
        var docFile = el('input', { type: 'file', class: 'bxw-input', accept: '.pdf,.docx,.txt,.md' });
        var uploadBtn = el('button', { type: 'button', class: 'bxw-btn', text: 'Upload & Index in Gemini' });

        var kbListWrap = el('div');

        function openFaqModal(doc) {
            var isEdit = Boolean(doc && doc.id);
            var tInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (doc.title || '') : '', placeholder: 'Pergunta ou título' });
            var cInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Resposta completa para a IA usar...' });
            if (isEdit && doc.content) cInp.value = doc.content;
            var sBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Save FAQ' : 'Add FAQ' });
            sBtn.onclick = function () {
                var p = { title: tInp.value.trim(), content: cInp.value.trim() };
                if (isEdit) p.doc_id = doc.id;
                setBtnLoading(sBtn, true);
                ajax(isEdit ? 'bxw_portal_kb_update' : 'bxw_portal_kb_save', p).then(function () {
                    closeModal(); setFeedback(null, 'Base de conhecimento atualizada!', 'ok'); loadKb();
                }).catch(function (e) { setBtnLoading(sBtn, false, isEdit ? 'Save FAQ' : 'Add FAQ'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: isEdit ? 'Edit Knowledge Entry' : 'Add Knowledge FAQ',
                body: el('div', {}, [el('div', { class: 'bxw-field' }, [el('label', { text: 'Question / Title*' }), tInp]), el('div', { class: 'bxw-field' }, [el('label', { text: 'Answer / Content*' }), cInp])]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancel', onclick: closeModal }), sBtn]
            });
        }

        function loadKb() {
            showLoading(kbListWrap, 'Carregando base de conhecimento...');
            ajax('bxw_portal_kb_list', {}).then(function (d) {
                var docs = d.documents || [];
                clear(kbListWrap);
                if (!docs.length) {
                    kbListWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum documento ou FAQ cadastrado.' }));
                    return;
                }
                docs.forEach(function (doc) {
                    kbListWrap.appendChild(el('div', { class: 'bxw-queue-item', style: 'cursor:default' }, [
                        el('div', { style: 'min-width:0;flex:1' }, [
                            el('strong', { text: doc.title || 'Documento' }),
                            el('div', { class: 'bxw-muted', text: (doc.content || '').slice(0, 110) })
                        ]),
                        el('div', { class: 'bxw-actions-row' }, [
                            el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Edit', onclick: function () { openFaqModal(doc); } }),
                            el('button', {
                                type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Delete',
                                onclick: function () {
                                    if (!window.confirm('Excluir este documento da base IA?')) return;
                                    ajax('bxw_portal_kb_delete', { doc_id: doc.id }).then(loadKb);
                                }
                            })
                        ])
                    ]));
                });
            }).catch(function (e) { clear(kbListWrap); setFeedback(null, e.message, 'err'); });
        }

        saveAiBtn.onclick = function () {
            setBtnLoading(saveAiBtn, true);
            ajax('bxw_portal_ai_save', { system_prompt: promptInp.value, auto_reply_enabled: autoChk.checked ? '1' : '0', auto_reply_max_per_conversation: maxInp.value })
                .then(function () { setFeedback(null, 'Configuração de IA salva!', 'ok'); })
                .catch(function (e) { setFeedback(null, e.message, 'err'); })
                .finally(function () { setBtnLoading(saveAiBtn, false, 'Save AI Settings'); });
        };

        uploadBtn.onclick = function () {
            if (!docFile.files || !docFile.files[0]) { setFeedback(null, 'Selecione um arquivo PDF, Word (.docx), TXT ou MD.', 'err'); return; }
            var fd = new FormData();
            fd.append('file', docFile.files[0]);
            fd.append('title', docTitle.value.trim());
            setBtnLoading(uploadBtn, true);
            ajaxUpload('bxw_portal_kb_upload', fd).then(function () {
                docFile.value = ''; docTitle.value = '';
                setFeedback(null, 'Documento indexado no Gemini com sucesso!', 'ok');
                loadKb();
            }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(uploadBtn, false, 'Upload & Index in Gemini'); });
        };

        clear(mount);
        mount.appendChild(el('h3', { text: 'AI Agents (Gemini) & Knowledge Base' }));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Agent Configuration' }),
            el('div', { class: 'bxw-field' }, [el('label', { text: 'System Prompt' }), promptInp]),
            el('div', { class: 'bxw-actions-row' }, [
                el('label', { class: 'bxw-checkbox-row' }, [autoChk, 'Auto-reply enabled']),
                el('label', { class: 'bxw-checkbox-row' }, ['Max replies/thread:', maxInp]),
                saveAiBtn
            ])
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Upload PDF / Word (.docx) / TXT to Gemini' }),
            el('div', { class: 'bxw-form-grid' }, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Title (optional)' }), docTitle]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'File (.pdf, .docx, .txt, .md — max 10 MB)' }), docFile])
            ]),
            uploadBtn
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                el('h4', { text: 'Knowledge Base & FAQs' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp bxw-btn-sm', text: '+ Add FAQ', onclick: function () { openFaqModal(null); } })
            ]),
            kbListWrap
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Buy Extra AI Reply Packs (Mercado Pago)' }),
            el('div', { class: 'bxw-actions-row' }, [
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '1000', text: '+1.000 AI — R$ 39' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '2000', text: '+2.000 AI — R$ 69' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '3000', text: '+3.000 AI — R$ 99' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '10000', text: '+10.000 AI — R$ 249' })
            ])
        ]));

        ajax('bxw_portal_ai_get', {}).then(function (d) {
            promptInp.value = d.system_prompt || '';
            autoChk.checked = Boolean(d.auto_reply_enabled);
            maxInp.value = String(d.auto_reply_max_per_conversation || 10);
        }).catch(function () {});
        loadKb();
    }

    /* =====================================================================
     * 8. SETTINGS (Strict WhatsApp Connected vs Disconnected toggle!)
     * ===================================================================== */
    function renderSettings() {
        function load() {
            showLoading(mount, 'Carregando configurações...');
            ajax('bxw_portal_settings_get', {}).then(function (d) {
                var wa = d.whatsapp || {};
                var acct = d.account || {};
                var connected = Boolean(wa.connected);
                updateHeroWaBadge(connected);
                clear(mount);

                mount.appendChild(el('h3', { text: 'Settings & WhatsApp Connection' }));

                // REQUIREMENT #6: When connected, HIDE ALL connection forms and show Disconnect ONLY!
                if (connected) {
                    var discBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-danger', text: 'Disconnect WhatsApp' });
                    discBtn.onclick = function () {
                        if (!window.confirm('Tem certeza que deseja desconectar este número do WhatsApp?')) return;
                        setBtnLoading(discBtn, true);
                        ajax('bxw_portal_wa_disconnect', {}).then(function () {
                            setFeedback(null, 'WhatsApp desconectado.', 'ok');
                            load();
                        }).catch(function (e) { setBtnLoading(discBtn, false, 'Disconnect WhatsApp'); setFeedback(null, e.message, 'err'); });
                    };
                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('div', { class: 'bxw-section-head' }, [
                            el('div', {}, [
                                el('h4', { text: 'WhatsApp Business Connected' }),
                                el('span', { class: 'bxw-badge bxw-badge-ok', text: 'Connected' })
                            ]),
                            discBtn
                        ]),
                        el('p', { text: 'Business Name: ' + (wa.verified_name || '—') }),
                        el('p', { text: 'Phone Number: ' + (wa.display_phone_number || '—') }),
                        el('p', { class: 'bxw-muted', text: 'Phone Number ID: ' + (wa.phone_number_id || '—') + ' • Method: ' + (wa.connection_method || 'cloud_api') })
                    ]));
                } else {
                    var pidInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: 123456789012345' });
                    var wabaInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: 987654321098765' });
                    var tokInp = el('input', { type: 'password', class: 'bxw-input', placeholder: 'EAA...' });
                    var connBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Verify & Connect WhatsApp' });
                    connBtn.onclick = function () {
                        setBtnLoading(connBtn, true);
                        ajax('bxw_portal_wa_direct', { phone_number_id: pidInp.value.trim(), waba_id: wabaInp.value.trim(), access_token: tokInp.value.trim() }).then(function () {
                            setFeedback(null, 'WhatsApp conectado com sucesso!', 'ok');
                            load();
                        }).catch(function (e) { setBtnLoading(connBtn, false, 'Verify & Connect WhatsApp'); setFeedback(null, e.message, 'err'); });
                    };
                    var embBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Open Meta Embedded Signup Popup' });
                    embBtn.onclick = function () {
                        setBtnLoading(embBtn, true);
                        ajax('bxw_portal_wa_embedded', { context: root.getAttribute('data-bxw-context') || 'my_account' }).then(function (r) {
                            if (r.signup_url) window.open(r.signup_url, 'watbot_meta_signup', 'width=640,height=760,scrollbars=yes');
                        }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(embBtn, false, 'Open Meta Embedded Signup Popup'); });
                    };

                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('h4', { text: 'Option 1 (Recommended — Full Privacy): Direct Cloud API' }),
                        el('p', { class: 'bxw-muted', text: 'Zero Facebook popup or shared number dropdown. Numbers are locked exclusively to your workspace.' }),
                        el('div', { class: 'bxw-form-grid' }, [
                            el('div', { class: 'bxw-field' }, [el('label', { text: 'Phone Number ID (Meta)' }), pidInp]),
                            el('div', { class: 'bxw-field' }, [el('label', { text: 'WABA ID (Meta)' }), wabaInp]),
                            el('div', { class: 'bxw-field' }, [el('label', { text: 'Permanent Access Token' }), tokInp])
                        ]),
                        connBtn
                    ]));
                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('h4', { text: 'Option 2: Meta Embedded Signup' }),
                        el('p', { class: 'bxw-muted', text: 'Opens Meta\'s popup displaying only the logged-in user\'s own Facebook WABA numbers.' }),
                        embBtn
                    ]));
                }

                // Workspace Profile Settings
                var nameInp = el('input', { type: 'text', class: 'bxw-input', value: acct.name || '' });
                var localeSel = el('select', { class: 'bxw-select' }, [
                    el('option', { value: 'pt', selected: (acct.locale || 'pt') === 'pt', text: 'Português (BR)' }),
                    el('option', { value: 'en', selected: acct.locale === 'en', text: 'English' }),
                    el('option', { value: 'es', selected: acct.locale === 'es', text: 'Español' })
                ]);
                var mirrorChk = el('input', { type: 'checkbox', checked: d.mirror_inbound_media !== false });
                var saveBtn = el('button', { type: 'button', class: 'bxw-btn', text: 'Save Workspace Settings' });
                saveBtn.onclick = function () {
                    setBtnLoading(saveBtn, true);
                    ajax('bxw_portal_settings_save', { name: nameInp.value.trim(), locale: localeSel.value, mirror_inbound_media: mirrorChk.checked ? '1' : '0' })
                        .then(function () { setFeedback(null, 'Configurações salvas!', 'ok'); })
                        .catch(function (e) { setFeedback(null, e.message, 'err'); })
                        .finally(function () { setBtnLoading(saveBtn, false, 'Save Workspace Settings'); });
                };

                mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                    el('h4', { text: 'Workspace Profile' }),
                    el('div', { class: 'bxw-form-grid' }, [
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Business / Workspace Name' }), nameInp]),
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Language' }), localeSel])
                    ]),
                    el('div', { class: 'bxw-actions-row' }, [
                        el('label', { class: 'bxw-checkbox-row' }, [mirrorChk, 'Mirror inbound media (preserve attachments >30d)']),
                        saveBtn
                    ])
                ]));

                // Subscription & Data Export
                mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                    el('h4', { text: 'Subscription & Data Ownership' }),
                    el('p', { text: 'Plan: Founder\'s Plan • Status: ' + (acct.partner_status || 'active') + ' • Expires: ' + (cfg.subExpiresAt || '—') }),
                    el('p', { class: 'bxw-muted', text: 'AI Quota: ' + (acct.ai_monthly_replies_used || 0) + ' / ' + (acct.ai_monthly_reply_limit || 1000) + ' (+' + (acct.ai_extra_credits || 0) + ' extra)' }),
                    el('button', {
                        type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Export All Workspace Data (JSON)',
                        onclick: function (e) {
                            var b = e.currentTarget;
                            setBtnLoading(b, true);
                            ajax('bxw_portal_export', {}).then(function (data) {
                                var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                                var url = URL.createObjectURL(blob);
                                var a = document.createElement('a');
                                a.href = url; a.download = 'watbot-workspace-export.json'; a.click();
                                URL.revokeObjectURL(url);
                            }).catch(function (err) { setFeedback(null, err.message, 'err'); }).finally(function () { setBtnLoading(b, false, 'Export All Workspace Data (JSON)'); });
                        }
                    })
                ]));
            }).catch(function (err) { clear(mount); setFeedback(null, err.message, 'err'); });
        }
        load();
    }

    if (activeTab === 'dashboard' || activeTab === 'overview') renderDashboard();
    else if (activeTab === 'inbox') renderInbox();
    else if (activeTab === 'contacts' || activeTab === 'crm') renderContacts();
    else if (activeTab === 'pipelines') renderPipelines();
    else if (activeTab === 'broadcasts' || activeTab === 'campanhas') renderBroadcasts();
    else if (activeTab === 'automations' || activeTab === 'automacoes') renderAutomations();
    else if (activeTab === 'ai' || activeTab === 'ia') renderAi();
    else if (activeTab === 'settings' || activeTab === 'whatsapp') renderSettings();
    else renderDashboard();
})();
