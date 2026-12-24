/* =====================================================================
 * BALLX WatBot Connect v5.0.0 — Painel Completo (Linguagem Simples)
 * Segurança: usa exclusivamente textContent / DOM seguro (zero innerHTML).
 * Inclui: checkout direto Mercado Pago, spinners circulares, CRUD
 * completo nos 8 módulos, histórico de notas, público de campanhas,
 * marcação de lida no Inbox e atualização automática do WhatsApp.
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
            btn.setAttribute('aria-busy', 'true');
            clear(btn);
            btn.appendChild(el('span', { class: 'bxw-spinner-sm', 'aria-hidden': 'true' }));
            btn.appendChild(document.createTextNode(' Aguarde...'));
        } else {
            btn.disabled = false;
            btn.removeAttribute('aria-busy');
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
                    throw new Error((j && j.data && j.data.message) ? j.data.message : 'Não foi possível concluir agora. Tente novamente.');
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
                    throw new Error((j && j.data && j.data.message) ? j.data.message : 'Não foi possível enviar o arquivo agora.');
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

    function translateActivity(raw) {
        var s = String(raw || '');
        return s
            .replace(/^Inbound message:/i, 'Mensagem recebida:')
            .replace(/^New contact:/i, 'Novo contato:')
            .replace(/^Deal updated:/i, 'Oportunidade atualizada:')
            .replace(/^Broadcast /i, 'Campanha ')
            .replace(/\(open\)/gi, '(aberta)')
            .replace(/\(won\)/gi, '(ganha)')
            .replace(/\(lost\)/gi, '(perdida)');
    }

    function statusLabel(st) {
        if (st === 'open') return 'Aberta';
        if (st === 'pending') return 'Pendente';
        if (st === 'closed') return 'Finalizada';
        if (st === 'won') return 'Ganha';
        if (st === 'lost') return 'Perdida';
        return st || 'Aberta';
    }

    function triggerLabel(t) {
        if (t === 'first_message') return 'Primeira mensagem';
        if (t === 'any_message') return 'Qualquer mensagem';
        return 'Palavra-chave';
    }

    function tplStatusLabel(st) {
        if (st === 'APPROVED') return 'Aprovado';
        if (st === 'PENDING') return 'Em análise';
        if (st === 'REJECTED') return 'Recusado';
        if (st === 'PAUSED') return 'Pausado';
        return 'Rascunho';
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
        badge.textContent = connected ? 'WhatsApp conectado' : 'Plano ativo • Conecte seu WhatsApp';
    }

    function downloadContactsExport(btn) {
        setBtnLoading(btn, true);
        ajax('bxw_portal_export', {}).then(function (data) {
            var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'meus-dados-whatsapp-pro.json';
            a.click();
            URL.revokeObjectURL(url);
            setFeedback(null, 'Download dos seus dados iniciado!', 'ok');
        }).catch(function (err) {
            setFeedback(null, err.message, 'err');
        }).finally(function () {
            setBtnLoading(btn, false, btn.dataset.idleText || 'Baixar meus dados');
        });
    }

    /* Checkout Mercado Pago (usa fluxo direto via template_redirect) */
    root.addEventListener('click', function (e) {
        var btn = e.target.closest('.bxw-mp-checkout');
        if (!btn) return;
        e.preventDefault();
        var itemType = btn.getAttribute('data-item-type') || 'plan';
        var credits = btn.getAttribute('data-credits') || '0';
        var planTier = btn.getAttribute('data-plan-tier') || 'pro';
        var modeInput = root.querySelector('input[name="bxw_billing_mode"]:checked');
        var billingMode = modeInput ? modeInput.value : 'pix_link';
        var fb = document.getElementById('bxw-checkout-feedback') || document.getElementById('bxw-global-feedback');
        setBtnLoading(btn, true);
        setFeedback(fb, 'Abrindo pagamento seguro no Mercado Pago...', 'info');
        ajax('bxw_start_checkout', {
            item_type: itemType,
            credits: credits,
            plan_tier: planTier,
            billing_mode: billingMode
        })
            .then(function (data) {
                if (data.checkout_url) {
                    window.location.href = data.checkout_url;
                } else {
                    throw new Error('Não foi possível abrir a página de pagamento.');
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
     * 1. INÍCIO (Visão Geral)
     * ===================================================================== */
    function renderDashboard() {
        var range = 7;

        function load(force) {
            showLoading(mount, 'Carregando seu resumo...');
            ajax('bxw_portal_analytics', { range: range, force: force ? '1' : '0' })
                .then(function (d) {
                    updateHeroWaBadge(Boolean(d.whatsapp_connected));
                    clear(mount);

                    var head = el('div', { class: 'bxw-section-head' }, [
                        el('div', {}, [
                            el('h3', { text: 'Olá, ' + (cfg.userName || 'bem-vindo') }),
                            el('p', { class: 'bxw-muted', style: 'margin:4px 0 0', text: (d.whatsapp_connected ? ('WhatsApp conectado: ' + (d.display_phone_number || 'Ativo')) : 'Seu WhatsApp ainda não está conectado. Vá em Configurações para conectar.') })
                        ]),
                        el('div', { class: 'bxw-seg', role: 'group', 'aria-label': 'Período' }, [1, 7, 30, 90].map(function (r) {
                            return el('button', {
                                type: 'button',
                                class: 'bxw-seg-btn' + (range === r ? ' is-active' : ''),
                                text: r === 1 ? 'Hoje' : (r + ' dias'),
                                onclick: function () { range = r; load(true); }
                            });
                        }))
                    ]);
                    mount.appendChild(head);

                    var attn = d.attention || {};
                    mount.appendChild(el('div', { class: 'bxw-attn-grid' }, [
                        el('div', { class: 'bxw-attn-tile' + (attn.waiting_reply > 0 ? ' is-alert' : '') }, [
                            el('span', { class: 'bxw-muted', text: 'Aguardando resposta' }),
                            el('strong', { text: String(attn.waiting_reply || 0) })
                        ]),
                        el('div', { class: 'bxw-attn-tile' }, [
                            el('span', { class: 'bxw-muted', text: 'Sem responsável' }),
                            el('strong', { text: String(attn.unassigned || 0) })
                        ]),
                        el('div', { class: 'bxw-attn-tile' + (attn.windows_closing > 0 ? ' is-alert' : '') }, [
                            el('span', { class: 'bxw-muted', text: 'Prazo de 24h acabando' }),
                            el('strong', { text: String(attn.windows_closing || 0) })
                        ]),
                        el('div', { class: 'bxw-attn-tile' + (attn.failed_messages > 0 ? ' is-danger' : '') }, [
                            el('span', { class: 'bxw-muted', text: 'Falhas de envio (24h)' }),
                            el('strong', { text: String(attn.failed_messages || 0) })
                        ])
                    ]));

                    var k = d.kpis || {};
                    mount.appendChild(el('div', { class: 'bxw-kpi-grid' }, [
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Novas conversas' }), el('strong', { text: String(k.new_conversations || 0) })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Tempo médio de resposta' }), el('strong', { text: k.median_first_reply_min !== null && k.median_first_reply_min !== undefined ? (k.median_first_reply_min + ' min') : '—' })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Atendimentos finalizados' }), el('strong', { text: String(k.resolved_conversations || 0) })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Vendas fechadas' }), el('strong', { text: String(k.deals_won || 0) + ' (' + fmtMoney(k.deals_won_value || 0, 'BRL') + ')' })]),
                        el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Leitura das campanhas' }), el('strong', { text: k.broadcast_read_rate !== null && k.broadcast_read_rate !== undefined ? (k.broadcast_read_rate + '%') : '—' })])
                    ]));

                    var vol = d.message_volume || { series: [], total_incoming: 0, total_outgoing: 0 };
                    var maxTotal = 1;
                    (vol.series || []).forEach(function (pt) {
                        var t = (pt.incoming || 0) + (pt.outgoing || 0);
                        if (t > maxTotal) maxTotal = t;
                    });
                    var bars = (vol.series || []).map(function (pt) {
                        var inPct = Math.round(((pt.incoming || 0) / maxTotal) * 100);
                        var outPct = Math.round(((pt.outgoing || 0) / maxTotal) * 100);
                        return el('div', { class: 'bxw-chart-col', title: pt.label + ': ' + (pt.incoming || 0) + ' recebidas / ' + (pt.outgoing || 0) + ' enviadas' }, [
                            el('div', { class: 'bxw-bar-stack' }, [
                                outPct > 0 ? el('div', { class: 'bxw-bar-out', style: 'height:' + outPct + '%' }) : null,
                                inPct > 0 ? el('div', { class: 'bxw-bar-in', style: 'height:' + inPct + '%' }) : null
                            ]),
                            el('span', { class: 'bxw-chart-lbl', text: (pt.label || '').slice(0, 6) })
                        ]);
                    });

                    var volCard = el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                        el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                            el('h4', { text: 'Volume de mensagens' }),
                            el('span', { class: 'bxw-muted', text: 'Recebidas: ' + (vol.total_incoming || 0) + ' • Enviadas: ' + (vol.total_outgoing || 0) })
                        ]),
                        el('div', { class: 'bxw-chart-bars' }, bars.length ? bars : [el('p', { class: 'bxw-muted', text: 'Sem mensagens neste período.' })]),
                        el('div', { class: 'bxw-chart-legend' }, [
                            el('span', {}, [el('span', { class: 'bxw-dot-in' }), 'Recebidas']),
                            el('span', {}, [el('span', { class: 'bxw-dot-out' }), 'Enviadas'])
                        ])
                    ]);

                    var queueItems = (d.reply_queue || []).map(function (q) {
                        return el('div', {
                            class: 'bxw-queue-item',
                            onclick: function () { window.location.href = tabUrl('inbox', { conv: q.id }); }
                        }, [
                            el('div', {}, [
                                el('strong', { text: q.contact_name || q.contact_phone || 'Cliente' }),
                                el('div', { class: 'bxw-muted', text: (q.last_message_text || '').slice(0, 48) })
                            ]),
                            el('span', { class: 'bxw-badge ' + (q.window_24h_open ? 'bxw-badge-ok' : 'bxw-badge-err'), text: q.window_24h_open ? 'Aberta' : 'Expirada' })
                        ]);
                    });

                    var queueCard = el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                        el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                            el('h4', { text: 'Fila de atendimento' }),
                            el('a', { href: tabUrl('inbox'), class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', text: 'Abrir conversas' })
                        ]),
                        queueItems.length ? el('div', {}, queueItems) : el('p', { class: 'bxw-muted', text: 'Tudo em dia! Nenhum cliente aguardando resposta.' })
                    ]);

                    mount.appendChild(el('div', { class: 'bxw-dash-grid' }, [volCard, queueCard]));

                    var ps = d.pipeline_summary || {};
                    var cs = d.campaigns_summary || {};
                    mount.appendChild(el('div', { class: 'bxw-dash-grid-3' }, [
                        el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                            el('div', { class: 'bxw-section-head', style: 'margin-bottom:8px' }, [
                                el('h4', { text: 'Resumo de vendas' }),
                                el('a', { href: tabUrl('pipelines'), class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', text: 'Ver quadro' })
                            ]),
                            el('p', { text: 'Em aberto: ' + (ps.open_count || 0) + ' • Total: ' + fmtMoney(ps.open_value || 0, 'BRL') }),
                            el('p', { class: 'bxw-muted', text: 'Taxa de fechamento: ' + (ps.win_rate !== null && ps.win_rate !== undefined ? (ps.win_rate + '%') : '—') })
                        ]),
                        el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                            el('h4', { text: 'Campanhas e Assistente IA' }),
                            el('p', { text: 'Automações ativas: ' + (cs.automations_active || 0) + ' • Modelos prontos: ' + (cs.templates_approved || 0) }),
                            el('p', { class: 'bxw-muted', text: 'Respostas da IA: ' + (cs.ai_replies_used || 0) + ' de ' + (cs.ai_monthly_limit || 1000) + ' (+' + (cs.ai_extra_credits || 0) + ' extras)' })
                        ]),
                        el('div', { class: 'bxw-subcard', style: 'margin-top:0' }, [
                            el('h4', { text: 'Sua assinatura' }),
                            el('p', { text: 'Plano mensal ativo' }),
                            el('p', { class: 'bxw-muted', text: 'Válido até: ' + (cfg.subExpiresAt || '—') })
                        ])
                    ]));

                    var acts = (d.recent_activity || []).map(function (a) {
                        return el('div', { class: 'bxw-activity-item' }, [
                            el('span', { text: translateActivity(a.text) }),
                            el('span', { class: 'bxw-muted', text: fmtTime(a.at) })
                        ]);
                    });
                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('h4', { text: 'Atividade recente' }),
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
     * 2. CONVERSAS (Janela 24h + Modelos + Rascunho IA + Marcar como lida)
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
        var chatMsgsEl = el('div', { class: 'bxw-chat-messages' }, [el('p', { class: 'bxw-muted', text: 'Escolha uma conversa ao lado para ler e responder.' })]);
        var bannerSlot = el('div');
        var chatInput = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Escreva sua mensagem...' });
        var draftBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', title: 'Sugerir resposta automática', text: 'Sugerir resposta' });
        var sendBtn = el('button', { type: 'submit', class: 'bxw-btn bxw-btn-whatsapp', text: 'Enviar' });
        var chatForm = el('form', { class: 'bxw-chat-compose' }, [draftBtn, chatInput, sendBtn]);

        var searchInput = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Buscar por nome ou telefone...' });
        var statusSelect = el('select', { class: 'bxw-select', 'aria-label': 'Filtrar conversas' }, [
            el('option', { value: 'all', text: 'Todas' }),
            el('option', { value: 'open', text: 'Abertas' }),
            el('option', { value: 'pending', text: 'Pendentes' }),
            el('option', { value: 'closed', text: 'Finalizadas' }),
            el('option', { value: 'unassigned', text: 'Sem responsável' })
        ]);
        statusSelect.addEventListener('change', function () { statusFilter = statusSelect.value; loadConvs(); });
        searchInput.addEventListener('input', function () {
            window.clearTimeout(searchInput._t);
            searchInput._t = window.setTimeout(function () { searchVal = searchInput.value; loadConvs(); }, 300);
        });

        mount.appendChild(el('div', { class: 'bxw-section-head' }, [
            el('h3', { text: 'Conversas do WhatsApp' }),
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
            showLoading(body, 'Buscando mensagens prontas aprovadas...');
            var cancelBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal });
            var confirmSendBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Enviar mensagem', disabled: true });
            openModal({ title: 'Retomar conversa com modelo pronto', body: body, footer: [cancelBtn, confirmSendBtn] });

            ajax('bxw_portal_templates', {}).then(function (data) {
                approvedTemplates = (data.templates || []).filter(function (t) { return !t.status || t.status === 'APPROVED'; });
                clear(body);
                if (!approvedTemplates.length) {
                    body.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum modelo aprovado disponível ainda. Vá na aba Campanhas para sincronizar seus modelos do WhatsApp.' }));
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
                            el('label', { text: 'Texto para preencher {{' + i + '}}' }),
                            el('input', { type: 'text', class: 'bxw-input bxw-tpl-var', placeholder: 'Ex.: nome do cliente ou número do pedido' })
                        ]));
                    }
                }
                tplSelect.addEventListener('change', syncPreview);
                body.appendChild(el('div', { class: 'bxw-field' }, [el('label', { text: 'Escolha o modelo' }), tplSelect]));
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
                        setFeedback(null, 'Mensagem enviada para o cliente!', 'ok');
                        openConv(selectedConvId);
                    }).catch(function (err) {
                        setBtnLoading(confirmSendBtn, false, 'Enviar mensagem');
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
                return el('option', { value: st, selected: conv.status === st, text: statusLabel(st) });
            }));
            statusSel.addEventListener('change', function () {
                ajax('bxw_portal_conv_update', { conversation_id: conv.id, status: statusSel.value })
                    .then(function () { setFeedback(null, 'Situação atualizada.', 'ok'); loadConvs(); })
                    .catch(function (e) { setFeedback(null, e.message, 'err'); });
            });

            var assignOpts = [el('option', { value: '', text: 'Sem responsável' })];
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
                    .then(function () { setFeedback(null, aiChk.checked ? 'Resposta automática ligada nesta conversa.' : 'Resposta automática pausada nesta conversa.', 'ok'); })
                    .catch(function (e) { setFeedback(null, e.message, 'err'); });
            });

            var winOpen = Boolean(conv.window_24h_open);
            var hrs = Math.floor((conv.window_remaining_minutes || 0) / 60);
            chatHeaderEl.appendChild(el('div', { style: 'display:flex;align-items:center;gap:10px' }, [
                el('span', { class: 'bxw-avatar', text: initials(contact.name || contact.phone) }),
                el('div', {}, [
                    el('strong', { text: contact.name || contact.phone || 'Cliente' }),
                    el('div', { class: 'bxw-muted', text: contact.phone || '' })
                ]),
                el('span', { class: 'bxw-badge ' + (winOpen ? 'bxw-badge-ok' : 'bxw-badge-err'), text: winOpen ? ('Ativa • ' + hrs + 'h') : 'Expirada' })
            ]));
            chatHeaderEl.appendChild(el('div', { class: 'bxw-chat-header-controls' }, [
                statusSel,
                assignSel,
                el('label', { class: 'bxw-checkbox-row' }, [aiChk, 'Auto IA'])
            ]));

            clear(bannerSlot);
            if (!winOpen) {
                bannerSlot.appendChild(el('div', { class: 'bxw-window-banner' }, [
                    el('span', { text: 'Passaram mais de 24 horas da última mensagem do cliente. Use um modelo aprovado para retomar.' }),
                    el('button', { type: 'button', class: 'bxw-btn bxw-btn-sm', text: 'Enviar modelo', onclick: openTemplateModal })
                ]));
                chatInput.disabled = true;
                chatInput.placeholder = 'Use um modelo aprovado para continuar';
                sendBtn.disabled = true;
                draftBtn.disabled = true;
            } else {
                chatInput.disabled = false;
                chatInput.placeholder = 'Escreva sua mensagem...';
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

                // Automatically clear unread counter on open
                if (selectedConv && Number(selectedConv.unread_count) > 0) {
                    ajax('bxw_portal_conv_update', { conversation_id: convId, mark_read: '1' }).catch(function () {});
                }

                clear(chatMsgsEl);
                var msgs = data.messages || [];
                if (!msgs.length) {
                    chatMsgsEl.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma mensagem ainda.' }));
                    return;
                }
                msgs.forEach(function (m) {
                    var isIn = m.sender_type === 'customer';
                    var text = m.content_text || (m.template_name ? ('[Modelo: ' + m.template_name + ']') : '[Anexo]');
                    var meta = (m.ai_generated ? 'Assistente IA • ' : '') + fmtTime(m.created_at);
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
                    var unread = Number(c.unread_count) || 0;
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
                            el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:6px' }, [
                                el('strong', { style: 'font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: contact.name || contact.phone || 'Cliente' }),
                                unread > 0 ? el('span', { class: 'bxw-badge bxw-badge-ok', style: 'padding:1px 6px;font-size:10px', text: String(unread) }) : null
                            ]),
                            el('div', { class: 'bxw-muted', style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis', text: c.last_message_text || '' }),
                            el('div', { style: 'display:flex;justify-content:space-between;margin-top:3px;font-size:10.5px' }, [
                                el('span', { class: 'bxw-muted', text: fmtTime(c.last_message_at) }),
                                el('span', { class: 'bxw-badge ' + (c.window_24h_open ? 'bxw-badge-ok' : 'bxw-badge-err'), style: 'padding:1px 6px;font-size:10px', text: c.window_24h_open ? 'Ativa' : 'Expirada' })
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
                setFeedback(null, 'Sugestão pronta! Revise e clique em Enviar.', 'ok');
            }).catch(function (err) {
                setFeedback(null, err.message, 'err');
            }).finally(function () { setBtnLoading(draftBtn, false, 'Sugerir resposta'); });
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
     * 3. CONTATOS (CRUD + Histórico de Anotações + Etiquetas + Campos + CSV)
     * ===================================================================== */
    function renderContacts() {
        var availableTags = [];
        var customFields = [];
        var searchVal = '';
        var tagFilter = '';
        var tableWrap = el('div', { class: 'bxw-table-wrap' });
        var countLabel = el('p', { class: 'bxw-muted', style: 'margin:4px 0 0', text: 'Carregando contatos...' });
        var tagFilterSel = el('select', { class: 'bxw-select', style: 'max-width:220px' }, [el('option', { value: '', text: 'Filtrar por etiqueta (Todas)' })]);
        var searchInp = el('input', { type: 'text', class: 'bxw-input', style: 'max-width:300px', placeholder: 'Buscar por nome, telefone ou e-mail...' });

        function openContactDrawer(lead) {
            var isEdit = Boolean(lead && lead.id);
            var nameInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (lead.name || '') : '', placeholder: 'Nome completo' });
            var phoneInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (lead.phone || '') : '', placeholder: 'Ex.: +5511999990000' });
            var emailInp = el('input', { type: 'email', class: 'bxw-input', value: isEdit ? (lead.email || '') : '', placeholder: 'cliente@email.com' });
            var compInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (lead.company || '') : '', placeholder: 'Empresa ou loja' });
            var noteInp = el('textarea', { class: 'bxw-textarea', rows: '2', placeholder: 'Escreva uma nova anotação sobre este cliente...' });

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

            var existingNotes = (isEdit && Array.isArray(lead.notes)) ? lead.notes : [];
            var notesHistory = existingNotes.length
                ? el('div', { class: 'bxw-subcard', style: 'margin-top:0;margin-bottom:10px' }, [
                    el('h4', { text: 'Anotações anteriores' })
                ].concat(existingNotes.map(function (n) {
                    return el('div', { class: 'bxw-activity-item', style: 'flex-direction:column;align-items:flex-start;gap:2px' }, [
                        el('span', { text: n.note_text || '' }),
                        el('span', { class: 'bxw-muted', style: 'font-size:11px', text: fmtTime(n.created_at) })
                    ]);
                })))
                : null;

            var body = el('div', {}, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome' }), nameInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Telefone com código do país*' }), phoneInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'E-mail' }), emailInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Empresa ou loja' }), compInp]),
                tagChecks.length ? el('div', { class: 'bxw-field' }, [el('label', { text: 'Etiquetas' }), el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px' }, tagChecks)]) : null,
                cfNodes.length ? el('div', { class: 'bxw-subcard', style: 'margin-bottom:10px' }, [el('h4', { text: 'Informações extras' })].concat(cfNodes)) : null,
                notesHistory,
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Nova anotação' }), noteInp])
            ]);

            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Salvar alterações' : 'Adicionar contato' });
            var footer = [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), saveBtn];
            if (isEdit) {
                var delBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-danger', text: 'Excluir', style: 'margin-right:auto' });
                delBtn.onclick = function () {
                    if (!window.confirm('Deseja excluir este contato?')) return;
                    setBtnLoading(delBtn, true);
                    ajax('bxw_portal_lead_delete', { lead_id: lead.id }).then(function () {
                        closeModal();
                        setFeedback(null, 'Contato excluído.', 'ok');
                        loadLeads();
                    }).catch(function (e) { setBtnLoading(delBtn, false, 'Excluir'); setFeedback(null, e.message, 'err'); });
                };
                footer.unshift(delBtn);
            }

            saveBtn.onclick = function () {
                var selectedTags = Array.prototype.map.call(body.querySelectorAll('input[type="checkbox"]:checked'), function (c) { return c.value; });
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
                    setFeedback(null, isEdit ? 'Contato atualizado!' : 'Contato adicionado!', 'ok');
                    loadLeads();
                }).catch(function (e) { setBtnLoading(saveBtn, false, isEdit ? 'Salvar alterações' : 'Adicionar contato'); setFeedback(null, e.message, 'err'); });
            };

            openModal({ title: isEdit ? 'Editar contato' : 'Novo contato', body: body, footer: footer, drawer: true });
        }

        function openTagsModal() {
            var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: Cliente VIP' });
            var colorInp = el('input', { type: 'color', value: '#22c55e', style: 'height:38px;width:54px;border:none;background:transparent;cursor:pointer' });
            var addBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Adicionar' });
            var listEl = el('div', { style: 'margin-top:12px' });

            function renderList() {
                clear(listEl);
                if (!availableTags.length) {
                    listEl.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma etiqueta criada ainda.' }));
                    return;
                }
                availableTags.forEach(function (t) {
                    listEl.appendChild(el('div', { class: 'bxw-queue-item', style: 'cursor:default' }, [
                        el('span', { class: 'bxw-tag-chip', style: 'background:' + (t.color || '#22c55e'), text: t.name }),
                        el('button', {
                            type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir',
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
                }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(addBtn, false, 'Adicionar'); });
            };
            renderList();
            openModal({
                title: 'Gerenciar etiquetas',
                body: el('div', {}, [el('div', { class: 'bxw-actions-row' }, [nameInp, colorInp, addBtn]), listEl]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Fechar', onclick: closeModal })]
            });
        }

        function openCustomFieldsModal() {
            var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: Cidade ou Aniversário' });
            var typeSel = el('select', { class: 'bxw-select', style: 'max-width:140px' }, [
                el('option', { value: 'text', text: 'Texto' }),
                el('option', { value: 'number', text: 'Número' }),
                el('option', { value: 'date', text: 'Data' })
            ]);
            var addBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Adicionar' });
            var listEl = el('div', { style: 'margin-top:12px' });

            function renderList() {
                clear(listEl);
                if (!customFields.length) {
                    listEl.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum campo extra criado ainda.' }));
                    return;
                }
                customFields.forEach(function (f) {
                    var typeLabel = f.field_type === 'number' ? 'Número' : (f.field_type === 'date' ? 'Data' : 'Texto');
                    listEl.appendChild(el('div', { class: 'bxw-queue-item', style: 'cursor:default' }, [
                        el('span', { text: f.field_name + ' (' + typeLabel + ')' }),
                        el('button', {
                            type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir',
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
                }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(addBtn, false, 'Adicionar'); });
            };
            renderList();
            openModal({
                title: 'Campos extras dos contatos',
                body: el('div', {}, [el('div', { class: 'bxw-actions-row' }, [nameInp, typeSel, addBtn]), listEl]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Fechar', onclick: closeModal })]
            });
        }

        function openImportModal() {
            var ta = el('textarea', { class: 'bxw-textarea', rows: '6', placeholder: 'telefone,nome,email,empresa,etiquetas\n+5511999990001,Maria Silva,maria@loja.com,Loja X,VIP|Novo' });
            var importBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Importar lista' });
            importBtn.onclick = function () {
                setBtnLoading(importBtn, true);
                ajax('bxw_portal_lead_import', { csv: ta.value }).then(function (d) {
                    closeModal();
                    setFeedback(null, 'Lista importada! Novos: ' + (d.created || 0) + ' • Atualizados: ' + (d.updated || 0), 'ok');
                    loadLeads();
                }).catch(function (e) { setBtnLoading(importBtn, false, 'Importar lista'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: 'Importar contatos em lote',
                body: el('div', {}, [el('p', { class: 'bxw-muted', text: 'Cole uma linha por contato no formato: telefone,nome,email,empresa,etiquetas (até 200 por vez).' }), ta]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), importBtn]
            });
        }

        function loadLeads() {
            showLoading(tableWrap, 'Carregando contatos...');
            ajax('bxw_portal_leads', { search: searchVal, tag_id: tagFilter }).then(function (d) {
                availableTags = d.available_tags || [];
                customFields = d.custom_fields || [];
                var leads = d.leads || [];
                countLabel.textContent = (d.total || leads.length) + ' contatos cadastrados.';

                clear(tagFilterSel);
                tagFilterSel.appendChild(el('option', { value: '', text: 'Filtrar por etiqueta (Todas)' }));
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
                        el('td', {}, [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Editar', onclick: function () { openContactDrawer(l); } })])
                    ]);
                });
                tableWrap.appendChild(el('table', { class: 'bxw-table' }, [
                    el('thead', {}, [el('tr', {}, [el('th', { text: 'Nome' }), el('th', { text: 'Telefone' }), el('th', { text: 'E-mail' }), el('th', { text: 'Empresa' }), el('th', { text: 'Etiquetas' }), el('th', { text: 'Cadastro' }), el('th', { text: 'Ações' })])]),
                    el('tbody', {}, rows)
                ]));
            }).catch(function (err) { clear(tableWrap); setFeedback(null, err.message, 'err'); });
        }

        clear(mount);
        mount.appendChild(el('div', { class: 'bxw-section-head' }, [
            el('div', {}, [el('h3', { text: 'Contatos' }), countLabel]),
            el('div', { class: 'bxw-actions-row' }, [
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Campos extras', onclick: openCustomFieldsModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Etiquetas', onclick: openTagsModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Importar', onclick: openImportModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Baixar dados', onclick: function (e) { downloadContactsExport(e.currentTarget); } }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Novo contato', onclick: function () { openContactDrawer(null); } })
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
     * 4. VENDAS (Quadro de Oportunidades + Arrastar e Soltar)
     * ===================================================================== */
    function renderPipelines() {
        var selectedPipeId = '';
        var pipelines = [];
        var stages = [];
        var deals = [];
        var teamMembers = [];
        var allContacts = [];

        function load(pipeId) {
            showLoading(mount, 'Carregando suas vendas...');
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
            var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: Vendas da Loja' });
            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Criar quadro' });
            saveBtn.onclick = function () {
                if (!nameInp.value.trim()) return;
                setBtnLoading(saveBtn, true);
                ajax('bxw_portal_pipeline_create', { name: nameInp.value.trim() }).then(function (d) {
                    closeModal();
                    setFeedback(null, 'Quadro de vendas criado!', 'ok');
                    load(d.pipeline ? d.pipeline.id : '');
                }).catch(function (e) { setBtnLoading(saveBtn, false, 'Criar quadro'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: 'Novo quadro de vendas',
                body: el('div', {}, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome do quadro' }), nameInp]),
                    el('p', { class: 'bxw-muted', text: 'As etapas iniciais (Novo contato até Venda ganha) serão criadas automaticamente.' })
                ]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), saveBtn]
            });
        }

        function openDealDrawer(deal, defaultStageId) {
            var isEdit = Boolean(deal && deal.id);
            var titleInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (deal.title || '') : '', placeholder: 'Ex.: Pedido de 20 camisas' });
            var contactSel = el('select', { class: 'bxw-select' }, [el('option', { value: '', text: 'Escolha um contato' })].concat(allContacts.map(function (c) {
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
            var assignSel = el('select', { class: 'bxw-select' }, [el('option', { value: '', text: 'Sem responsável' })].concat(teamMembers.map(function (m) {
                return el('option', { value: m.user_id, selected: isEdit && deal.assigned_to === m.user_id, text: m.full_name || m.user_id });
            })));
            var statusSel = el('select', { class: 'bxw-select' }, ['open', 'won', 'lost'].map(function (st) {
                return el('option', { value: st, selected: (isEdit ? (deal.status || 'open') : 'open') === st, text: st === 'won' ? 'Ganha' : (st === 'lost' ? 'Perdida' : 'Em andamento') });
            }));
            var notesInp = el('textarea', { class: 'bxw-textarea', rows: '3', placeholder: 'Adicione observações...' });
            if (isEdit && deal.notes) notesInp.value = deal.notes;

            var body = el('div', {}, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Título*' }), titleInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Cliente' }), contactSel]),
                el('div', { class: 'bxw-form-grid' }, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Valor' }), valInp]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Moeda' }), currSel])
                ]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Previsão de fechamento' }), dateInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Etapa' }), stageSel]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Responsável' }), assignSel]),
                isEdit ? el('div', { class: 'bxw-field' }, [el('label', { text: 'Situação' }), statusSel]) : null,
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Anotações' }), notesInp])
            ]);

            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Salvar alterações' : 'Criar oportunidade' });
            var footer = [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), saveBtn];
            if (isEdit) {
                var delBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-danger', text: 'Excluir', style: 'margin-right:auto' });
                delBtn.onclick = function () {
                    if (!window.confirm('Deseja excluir esta oportunidade?')) return;
                    setBtnLoading(delBtn, true);
                    ajax('bxw_portal_deal_delete', { deal_id: deal.id }).then(function () {
                        closeModal();
                        setFeedback(null, 'Oportunidade excluída.', 'ok');
                        load(selectedPipeId);
                    }).catch(function (e) { setBtnLoading(delBtn, false, 'Excluir'); setFeedback(null, e.message, 'err'); });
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
                    setFeedback(null, isEdit ? 'Oportunidade atualizada!' : 'Oportunidade criada!', 'ok');
                    load(selectedPipeId);
                }).catch(function (e) { setBtnLoading(saveBtn, false, isEdit ? 'Salvar alterações' : 'Criar oportunidade'); setFeedback(null, e.message, 'err'); });
            };

            openModal({ title: isEdit ? 'Editar oportunidade' : 'Nova oportunidade', body: body, footer: footer, drawer: true });
        }

        function draw(a) {
            clear(mount);
            var pipeSel = el('select', { class: 'bxw-select', style: 'width:auto;min-width:190px' }, pipelines.map(function (p) {
                return el('option', { value: p.id, selected: p.id === selectedPipeId, text: p.name });
            }));
            pipeSel.addEventListener('change', function () { load(pipeSel.value); });

            var headActions = [
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: '+ Novo quadro', onclick: openNewPipelineModal }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Nova oportunidade', onclick: function () { openDealDrawer(null, stages[0] ? stages[0].id : ''); } })
            ];
            if (pipelines.length > 1) {
                headActions.unshift(el('button', {
                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir quadro',
                    onclick: function () {
                        if (!window.confirm('Excluir este quadro de vendas e suas oportunidades?')) return;
                        ajax('bxw_portal_pipeline_delete', { pipeline_id: selectedPipeId }).then(function () { load(''); }).catch(function (e) { setFeedback(null, e.message, 'err'); });
                    }
                }));
            }

            mount.appendChild(el('div', { class: 'bxw-section-head' }, [
                el('div', { class: 'bxw-actions-row' }, [el('h3', { text: 'Vendas' }), pipeSel]),
                el('div', { class: 'bxw-actions-row' }, headActions)
            ]));

            mount.appendChild(el('div', { class: 'bxw-kpi-grid' }, [
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Oportunidades' }), el('strong', { text: String(a.total_deals || 0) })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Valor em aberto' }), el('strong', { text: fmtMoney(a.pipeline_value || 0, 'BRL') })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Valor médio' }), el('strong', { text: fmtMoney(a.avg_deal_size || 0, 'BRL') })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Previsão estimada' }), el('strong', { text: fmtMoney(a.weighted_value || 0, 'BRL') })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Ganhas no mês' }), el('strong', { text: String(a.won_this_month || 0) })]),
                el('div', { class: 'bxw-kpi-tile' }, [el('span', { text: 'Perdidas no mês' }), el('strong', { text: String(a.lost_this_month || 0) })])
            ]));

            var cols = stages.map(function (st) {
                var stDeals = deals.filter(function (d) { return d.stage_id === st.id; });
                var stTotal = stDeals.reduce(function (s, d) { return s + (Number(d.value) || 0); }, 0);
                var listEl = el('div', { class: 'bxw-kanban-list' });

                if (!stDeals.length) {
                    listEl.appendChild(el('p', { class: 'bxw-muted', style: 'text-align:center;margin:24px 0', text: 'Arraste uma oportunidade para cá' }));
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
                        el('button', { type: 'button', class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', style: 'width:100%', text: '+ Adicionar aqui', onclick: function () { openDealDrawer(null, st.id); } })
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
     * 5. CAMPANHAS E MODELOS (com seletor de público!)
     * ===================================================================== */
    function renderBroadcasts() {
        var bcWrap = el('div', { class: 'bxw-table-wrap' });
        var tplWrap = el('div', { class: 'bxw-table-wrap' });
        var tplSel = el('select', { class: 'bxw-select' });
        var nameInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: Promoção da semana' });
        var audienceSel = el('select', { class: 'bxw-select' }, [
            el('option', { value: 'manual', text: 'Digitar números manualmente' }),
            el('option', { value: 'all', text: 'Usar todos os meus contatos' }),
            el('option', { value: 'tag', text: 'Filtrar contatos por etiqueta' })
        ]);
        var tagPickSel = el('select', { class: 'bxw-select', style: 'display:none' });
        var phonesInp = el('textarea', { class: 'bxw-textarea', rows: '3', placeholder: 'Um número por linha, com código do país. Ex.: 5511999998888' });
        var sendBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Enviar campanha' });
        var templates = [];
        var cachedLeads = [];
        var cachedTags = [];

        function fillPhonesFromAudience() {
            var mode = audienceSel.value;
            tagPickSel.style.display = mode === 'tag' ? 'block' : 'none';
            if (mode === 'all') {
                phonesInp.value = cachedLeads.map(function (c) { return c.phone || ''; }).filter(Boolean).join('\n');
            } else if (mode === 'tag') {
                var tid = tagPickSel.value;
                phonesInp.value = cachedLeads
                    .filter(function (c) { return (c.tags || []).some(function (t) { return t.id === tid; }); })
                    .map(function (c) { return c.phone || ''; })
                    .filter(Boolean)
                    .join('\n');
            }
        }
        audienceSel.addEventListener('change', fillPhonesFromAudience);
        tagPickSel.addEventListener('change', fillPhonesFromAudience);

        function loadAll() {
            showLoading(bcWrap, 'Carregando campanhas...');
            showLoading(tplWrap, 'Carregando modelos...');
            Promise.all([
                ajax('bxw_portal_templates', {}),
                ajax('bxw_portal_broadcasts', {}),
                ajax('bxw_portal_leads', { search: '' })
            ]).then(function (res) {
                templates = res[0].templates || [];
                var bcs = res[1].broadcasts || [];
                cachedLeads = res[2].leads || [];
                cachedTags = res[2].available_tags || [];

                clear(tagPickSel);
                tagPickSel.appendChild(el('option', { value: '', text: 'Escolha uma etiqueta' }));
                cachedTags.forEach(function (t) {
                    tagPickSel.appendChild(el('option', { value: t.id, text: t.name }));
                });

                clear(tplSel);
                var approved = templates.filter(function (t) { return !t.status || t.status === 'APPROVED'; });
                if (!approved.length) {
                    tplSel.appendChild(el('option', { value: '', text: 'Nenhum modelo aprovado ainda' }));
                } else {
                    approved.forEach(function (t) {
                        tplSel.appendChild(el('option', { value: t.name + '|' + (t.language || 'pt_BR'), text: t.name + ' (' + (t.language || 'pt_BR') + ')' }));
                    });
                }

                clear(tplWrap);
                if (!templates.length) {
                    tplWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum modelo salvo. Clique em Atualizar modelos ou crie um rascunho.' }));
                } else {
                    tplWrap.appendChild(el('table', { class: 'bxw-table' }, [
                        el('thead', {}, [el('tr', {}, [el('th', { text: 'Nome' }), el('th', { text: 'Tipo' }), el('th', { text: 'Idioma' }), el('th', { text: 'Situação' }), el('th', { text: 'Mensagem' }), el('th', { text: 'Ações' })])]),
                        el('tbody', {}, templates.map(function (t) {
                            return el('tr', {}, [
                                el('td', {}, [el('strong', { text: t.name })]),
                                el('td', { text: t.category || '-' }),
                                el('td', { text: t.language || 'pt_BR' }),
                                el('td', {}, [el('span', { class: 'bxw-badge ' + (t.status === 'APPROVED' ? 'bxw-badge-ok' : 'bxw-badge-warn'), text: tplStatusLabel(t.status) })]),
                                el('td', { text: (t.body_text || '').slice(0, 70) }),
                                el('td', {}, [el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir',
                                    onclick: function () {
                                        if (!window.confirm('Deseja excluir este modelo?')) return;
                                        ajax('bxw_portal_template_delete', { template_id: t.id }).then(loadAll).catch(function (e) { setFeedback(null, e.message, 'err'); });
                                    }
                                })])
                            ]);
                        }))
                    ]));
                }

                clear(bcWrap);
                if (!bcs.length) {
                    bcWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhuma campanha enviada ainda.' }));
                } else {
                    bcWrap.appendChild(el('table', { class: 'bxw-table' }, [
                        el('thead', {}, [el('tr', {}, [el('th', { text: 'Campanha' }), el('th', { text: 'Modelo' }), el('th', { text: 'Situação' }), el('th', { text: 'Enviadas / Lidas / Falhas' }), el('th', { text: 'Ações' })])]),
                        el('tbody', {}, bcs.map(function (b) {
                            return el('tr', {}, [
                                el('td', {}, [el('strong', { text: b.name })]),
                                el('td', { text: b.template_name || '-' }),
                                el('td', {}, [el('span', { class: 'bxw-badge bxw-badge-info', text: b.status === 'sending' ? 'Enviando' : 'Enviada' })]),
                                el('td', { text: (b.sent_count || 0) + ' / ' + (b.read_count || 0) + ' / ' + (b.failed_count || 0) }),
                                el('td', {}, [el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir',
                                    onclick: function () {
                                        if (!window.confirm('Deseja excluir esta campanha do histórico?')) return;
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
            var nInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: aviso_promocao' });
            var cSel = el('select', { class: 'bxw-select' }, [
                el('option', { value: 'UTILITY', text: 'Aviso / Utilidade' }),
                el('option', { value: 'MARKETING', text: 'Promoção / Novidade' }),
                el('option', { value: 'AUTHENTICATION', text: 'Código de verificação' })
            ]);
            var lInp = el('input', { type: 'text', class: 'bxw-input', value: 'pt_BR' });
            var bInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Olá {{1}}, temos uma novidade especial para você!' });
            var fInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Rodapé opcional' });
            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Salvar rascunho' });
            saveBtn.onclick = function () {
                setBtnLoading(saveBtn, true);
                ajax('bxw_portal_template_create', { name: nInp.value.trim(), category: cSel.value, language: lInp.value.trim(), body_text: bInp.value.trim(), footer_text: fInp.value.trim() }).then(function () {
                    closeModal(); setFeedback(null, 'Rascunho de modelo salvo!', 'ok'); loadAll();
                }).catch(function (e) { setBtnLoading(saveBtn, false, 'Salvar rascunho'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: 'Novo rascunho de modelo',
                body: el('div', {}, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome do modelo (sem espaços)' }), nInp]),
                    el('div', { class: 'bxw-form-grid' }, [el('div', { class: 'bxw-field' }, [el('label', { text: 'Tipo' }), cSel]), el('div', { class: 'bxw-field' }, [el('label', { text: 'Idioma' }), lInp])]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Texto da mensagem' }), bInp]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Rodapé (opcional)' }), fInp])
                ]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), saveBtn]
            });
        }

        sendBtn.onclick = function () {
            var val = tplSel.value || '';
            var parts = val.split('|');
            if (!parts[0]) { setFeedback(null, 'Escolha um modelo aprovado primeiro.', 'err'); return; }
            setBtnLoading(sendBtn, true);
            ajax('bxw_portal_broadcast_send', { name: nameInp.value.trim(), template_name: parts[0], template_language: parts[1] || 'pt_BR', phones: phonesInp.value }).then(function (d) {
                nameInp.value = ''; phonesInp.value = ''; audienceSel.value = 'manual'; tagPickSel.style.display = 'none';
                setFeedback(null, 'Campanha iniciada para ' + (d.total_recipients || 0) + ' contatos!', 'ok');
                loadAll();
            }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(sendBtn, false, 'Enviar campanha'); });
        };

        var syncBtn = el('button', {
            type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Atualizar modelos',
            onclick: function () {
                setBtnLoading(syncBtn, true);
                ajax('bxw_portal_template_sync', {}).then(function (d) {
                    setFeedback(null, (d.total || 0) + ' modelos atualizados do WhatsApp!', 'ok');
                    loadAll();
                }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(syncBtn, false, 'Atualizar modelos'); });
            }
        });

        clear(mount);
        mount.appendChild(el('h3', { text: 'Campanhas e modelos prontos' }));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Criar nova campanha' }),
            el('div', { class: 'bxw-form-grid' }, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome da campanha' }), nameInp]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Modelo aprovado' }), tplSel]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Quem vai receber' }), audienceSel])
            ]),
            el('div', { class: 'bxw-field' }, [tagPickSel]),
            el('div', { class: 'bxw-field' }, [el('label', { text: 'Números de telefone (1 por linha)' }), phonesInp]),
            sendBtn
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [el('h4', { text: 'Campanhas enviadas' }), bcWrap]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                el('h4', { text: 'Modelos de mensagem' }),
                el('div', { class: 'bxw-actions-row' }, [syncBtn, el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp bxw-btn-sm', text: '+ Novo modelo', onclick: openNewTemplateModal })])
            ]),
            tplWrap
        ]));
        loadAll();
    }

    /* =====================================================================
     * 6. AUTOMAÇÕES (Respostas automáticas 24h)
     * ===================================================================== */
    function renderAutomations() {
        var listWrap = el('div', { class: 'bxw-table-wrap' });

        function openAutoModal(auto) {
            var isEdit = Boolean(auto && auto.id);
            var nInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (auto.name || '') : '', placeholder: 'Ex.: Mensagem de boas-vindas' });
            var tSel = el('select', { class: 'bxw-select' }, [
                el('option', { value: 'keyword', selected: !isEdit || auto.trigger_type === 'keyword', text: 'Quando o cliente digitar uma palavra' }),
                el('option', { value: 'first_message', selected: isEdit && auto.trigger_type === 'first_message', text: 'Na primeira mensagem do cliente' }),
                el('option', { value: 'any_message', selected: isEdit && auto.trigger_type === 'any_message', text: 'Em qualquer mensagem' })
            ]);
            var kVal = isEdit && auto.trigger_config && Array.isArray(auto.trigger_config.keywords) ? auto.trigger_config.keywords.join(', ') : '';
            var kInp = el('input', { type: 'text', class: 'bxw-input', value: kVal, placeholder: 'Ex.: preço, horário, entrega' });
            var rInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Escreva a resposta que será enviada automaticamente...' });
            if (isEdit && auto.reply_text) rInp.value = auto.reply_text;
            var activeChk = el('input', { type: 'checkbox', checked: !isEdit || Boolean(auto.is_active) });
            var saveBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Salvar alterações' : 'Criar automação' });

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
                }).catch(function (e) { setBtnLoading(saveBtn, false, isEdit ? 'Salvar alterações' : 'Criar automação'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: isEdit ? 'Editar automação' : 'Nova automação',
                body: el('div', {}, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome*' }), nInp]),
                    el('div', { class: 'bxw-form-grid' }, [
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Quando disparar' }), tSel]),
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Palavras (separadas por vírgula)' }), kInp])
                    ]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Mensagem de resposta*' }), rInp]),
                    el('label', { class: 'bxw-checkbox-row' }, [activeChk, 'Deixar ligada imediatamente'])
                ]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), saveBtn]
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
                    el('thead', {}, [el('tr', {}, [el('th', { text: 'Nome' }), el('th', { text: 'Quando dispara' }), el('th', { text: 'Resposta' }), el('th', { text: 'Situação' }), el('th', { text: 'Ações' })])]),
                    el('tbody', {}, items.map(function (a) {
                        var kws = a.trigger_config && Array.isArray(a.trigger_config.keywords) ? (' (' + a.trigger_config.keywords.join(', ') + ')') : '';
                        return el('tr', {}, [
                            el('td', {}, [el('strong', { text: a.name })]),
                            el('td', { text: triggerLabel(a.trigger_type) + kws }),
                            el('td', { text: (a.reply_text || '-').slice(0, 55) }),
                            el('td', {}, [el('span', { class: 'bxw-badge ' + (a.is_active ? 'bxw-badge-ok' : 'bxw-badge-warn'), text: a.is_active ? 'Ligada' : 'Pausada' })]),
                            el('td', {}, [el('div', { class: 'bxw-actions-row' }, [
                                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Editar', onclick: function () { openAutoModal(a); } }),
                                el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-ghost bxw-btn-sm', text: a.is_active ? 'Pausar' : 'Ligar',
                                    onclick: function () { ajax('bxw_portal_auto_toggle', { automation_id: a.id, is_active: a.is_active ? '0' : '1' }).then(load); }
                                }),
                                el('button', {
                                    type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir',
                                    onclick: function () {
                                        if (!window.confirm('Deseja excluir esta automação?')) return;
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
            el('h3', { text: 'Respostas automáticas (24h)' }),
            el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: '+ Nova automação', onclick: function () { openAutoModal(null); } })
        ]));
        mount.appendChild(listWrap);
        load();
    }

    /* =====================================================================
     * 7. ASSISTENTE IA (Configuração + PDF/Word + Perguntas e Respostas)
     * ===================================================================== */
    function renderAi() {
        var promptInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Explique como o assistente deve falar com seus clientes, horários de atendimento, entregas e formas de pagamento...' });
        var autoChk = el('input', { type: 'checkbox' });
        var maxInp = el('input', { type: 'number', min: '1', max: '100', class: 'bxw-input', style: 'max-width:110px', value: '10' });
        var saveAiBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Salvar orientações' });

        var docTitle = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Ex.: Tabela de preços 2026' });
        var docFile = el('input', { type: 'file', class: 'bxw-input', accept: '.pdf,.docx,.txt,.md' });
        var uploadBtn = el('button', { type: 'button', class: 'bxw-btn', text: 'Enviar arquivo' });

        var kbListWrap = el('div');

        function openFaqModal(doc) {
            var isEdit = Boolean(doc && doc.id);
            var tInp = el('input', { type: 'text', class: 'bxw-input', value: isEdit ? (doc.title || '') : '', placeholder: 'Ex.: Qual o prazo de entrega?' });
            var cInp = el('textarea', { class: 'bxw-textarea', rows: '4', placeholder: 'Escreva a resposta completa...' });
            if (isEdit && doc.content) cInp.value = doc.content;
            var sBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: isEdit ? 'Salvar alterações' : 'Adicionar resposta' });
            sBtn.onclick = function () {
                var p = { title: tInp.value.trim(), content: cInp.value.trim() };
                if (isEdit) p.doc_id = doc.id;
                setBtnLoading(sBtn, true);
                ajax(isEdit ? 'bxw_portal_kb_update' : 'bxw_portal_kb_save', p).then(function () {
                    closeModal(); setFeedback(null, 'Conhecimento atualizado!', 'ok'); loadKb();
                }).catch(function (e) { setBtnLoading(sBtn, false, isEdit ? 'Salvar alterações' : 'Adicionar resposta'); setFeedback(null, e.message, 'err'); });
            };
            openModal({
                title: isEdit ? 'Editar pergunta e resposta' : 'Nova pergunta e resposta',
                body: el('div', {}, [el('div', { class: 'bxw-field' }, [el('label', { text: 'Pergunta ou assunto*' }), tInp]), el('div', { class: 'bxw-field' }, [el('label', { text: 'Resposta*' }), cInp])]),
                footer: [el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Cancelar', onclick: closeModal }), sBtn]
            });
        }

        function loadKb() {
            showLoading(kbListWrap, 'Carregando informações...');
            ajax('bxw_portal_kb_list', {}).then(function (d) {
                var docs = d.documents || [];
                clear(kbListWrap);
                if (!docs.length) {
                    kbListWrap.appendChild(el('p', { class: 'bxw-muted', text: 'Nenhum arquivo ou pergunta cadastrada ainda.' }));
                    return;
                }
                docs.forEach(function (doc) {
                    kbListWrap.appendChild(el('div', { class: 'bxw-queue-item', style: 'cursor:default' }, [
                        el('div', { style: 'min-width:0;flex:1' }, [
                            el('strong', { text: doc.title || 'Documento' }),
                            el('div', { class: 'bxw-muted', text: (doc.content || '').slice(0, 110) })
                        ]),
                        el('div', { class: 'bxw-actions-row' }, [
                            el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Editar', onclick: function () { openFaqModal(doc); } }),
                            el('button', {
                                type: 'button', class: 'bxw-btn bxw-btn-danger bxw-btn-sm', text: 'Excluir',
                                onclick: function () {
                                    if (!window.confirm('Deseja excluir esta informação do assistente?')) return;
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
                .then(function () { setFeedback(null, 'Orientações do assistente salvas!', 'ok'); })
                .catch(function (e) { setFeedback(null, e.message, 'err'); })
                .finally(function () { setBtnLoading(saveAiBtn, false, 'Salvar orientações'); });
        };

        uploadBtn.onclick = function () {
            if (!docFile.files || !docFile.files[0]) { setFeedback(null, 'Escolha um arquivo PDF, Word (.docx) ou texto.', 'err'); return; }
            var fd = new FormData();
            fd.append('file', docFile.files[0]);
            fd.append('title', docTitle.value.trim());
            setBtnLoading(uploadBtn, true);
            ajaxUpload('bxw_portal_kb_upload', fd).then(function () {
                docFile.value = ''; docTitle.value = '';
                setFeedback(null, 'Arquivo enviado e adicionado ao assistente!', 'ok');
                loadKb();
            }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(uploadBtn, false, 'Enviar arquivo'); });
        };

        clear(mount);
        mount.appendChild(el('h3', { text: 'Seu Assistente Virtual (IA)' }));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Como o assistente deve atender' }),
            el('div', { class: 'bxw-field' }, [el('label', { text: 'Orientações para o assistente' }), promptInp]),
            el('div', { class: 'bxw-actions-row' }, [
                el('label', { class: 'bxw-checkbox-row' }, [autoChk, 'Responder clientes automaticamente']),
                el('label', { class: 'bxw-checkbox-row' }, ['Máximo por conversa:', maxInp]),
                saveAiBtn
            ])
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Enviar arquivos (PDF, Word ou texto)' }),
            el('p', { class: 'bxw-muted', text: 'Envie seu catálogo, regras ou perguntas frequentes para o assistente aprender automaticamente.' }),
            el('div', { class: 'bxw-form-grid' }, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome do arquivo (opcional)' }), docTitle]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Arquivo (até 10 MB)' }), docFile])
            ]),
            uploadBtn
        ]));
        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('div', { class: 'bxw-section-head', style: 'margin-bottom:6px' }, [
                el('h4', { text: 'Perguntas e arquivos salvos' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp bxw-btn-sm', text: '+ Adicionar pergunta', onclick: function () { openFaqModal(null); } })
            ]),
            kbListWrap
        ]));
        /* Function 3 — Chat para Site Externo (Unificação — Plano Business, v6.1.0) */
        var extCard = el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Chat para seu Site Externo (Unificação)' })
        ]);
        if (cfg.isBusiness) {
            var wEnabled = el('input', { type: 'checkbox' });
            var wTitle = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Atendimento Online' });
            var wSub = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Respostas rápidas em tempo real' });
            var wGreet = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Olá! Como posso ajudar você hoje?' });
            var wAccent = el('input', { type: 'color', value: '#00C875', style: 'width:52px;height:38px;padding:2px;border-radius:8px;' });
            var wPos = el('select', { class: 'bxw-select' }, [
                el('option', { value: 'right', text: 'Canto inferior direito' }),
                el('option', { value: 'left', text: 'Canto inferior esquerdo' })
            ]);
            var wDomains = el('textarea', { class: 'bxw-textarea', rows: '3', placeholder: 'sualoja.com.br\nwww.sualoja.com.br' });
            var wSnippet = el('textarea', { class: 'bxw-textarea', rows: '2', readonly: true, placeholder: 'Salve para gerar o código de instalação' });
            var wWcUrl = el('input', { type: 'url', class: 'bxw-input', placeholder: 'https://sualoja.com.br' });
            var wWcCk = el('input', { type: 'password', class: 'bxw-input', placeholder: 'Consumer Key (somente leitura)' });
            var wWcCs = el('input', { type: 'password', class: 'bxw-input', placeholder: 'Consumer Secret (somente leitura)' });
            var wStatus = el('p', { class: 'bxw-feedback', 'aria-live': 'polite' });

            var copyBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Copiar código' });
            copyBtn.onclick = function () {
                if (!wSnippet.value) return;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(wSnippet.value).then(function () { setFeedback(wStatus, 'Código copiado!', 'ok'); });
                } else {
                    wSnippet.select();
                    document.execCommand('copy');
                    setFeedback(wStatus, 'Código copiado!', 'ok');
                }
            };

            var rotBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Gerar nova chave' });
            rotBtn.onclick = function () {
                if (!window.confirm('Gerar uma nova chave desativa o código antigo imediatamente. Continuar?')) return;
                setBtnLoading(rotBtn, true);
                ajax('bxw_portal_widget_rotate', {}).then(function (r) {
                    wSnippet.value = r.embed_snippet || '';
                    setFeedback(wStatus, 'Nova chave gerada! Atualize o código no seu site.', 'ok');
                }).catch(function (e) { setFeedback(wStatus, e.message, 'err'); }).finally(function () { setBtnLoading(rotBtn, false, 'Gerar nova chave'); });
            };

            var testWooBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-btn-sm', text: 'Testar loja externa' });
            testWooBtn.onclick = function () {
                setBtnLoading(testWooBtn, true);
                ajax('bxw_portal_widget_test_woo', {
                    external_wc_url: wWcUrl.value.trim(),
                    external_wc_ck: wWcCk.value.trim(),
                    external_wc_cs: wWcCs.value.trim()
                }).then(function () {
                    setFeedback(wStatus, 'Conexão WooCommerce externa OK!', 'ok');
                }).catch(function (e) { setFeedback(wStatus, e.message, 'err'); }).finally(function () { setBtnLoading(testWooBtn, false, 'Testar loja externa'); });
            };

            var saveWidgetBtn = el('button', { type: 'button', class: 'bxw-btn', text: 'Salvar chat externo' });
            saveWidgetBtn.onclick = function () {
                setBtnLoading(saveWidgetBtn, true);
                ajax('bxw_portal_widget_save', {
                    enabled: wEnabled.checked ? '1' : '0',
                    domains: wDomains.value,
                    title: wTitle.value.trim(),
                    subtitle: wSub.value.trim(),
                    greeting: wGreet.value.trim(),
                    accent_color: wAccent.value,
                    position: wPos.value,
                    external_wc_url: wWcUrl.value.trim(),
                    external_wc_ck: wWcCk.value.trim(),
                    external_wc_cs: wWcCs.value.trim()
                }).then(function (r) {
                    wSnippet.value = r.embed_snippet || '';
                    wWcCk.value = '';
                    wWcCs.value = '';
                    setFeedback(wStatus, 'Configurações do chat externo salvas!', 'ok');
                }).catch(function (e) { setFeedback(wStatus, e.message, 'err'); }).finally(function () { setBtnLoading(saveWidgetBtn, false, 'Salvar chat externo'); });
            };

            extCard.appendChild(el('p', { class: 'bxw-muted', text: 'Use o mesmo assistente (e a mesma cota mensal de respostas) no WhatsApp, na BALLX e no seu próprio site.' }));
            extCard.appendChild(el('label', { class: 'bxw-checkbox-row', style: 'margin-bottom:10px;display:flex;' }, [wEnabled, 'Ativar chat no meu site externo']));
            extCard.appendChild(el('div', { class: 'bxw-form-grid' }, [
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Título do chat' }), wTitle]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Subtítulo' }), wSub]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Saudação inicial' }), wGreet]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Posição na tela' }), wPos]),
                el('div', { class: 'bxw-field' }, [el('label', { text: 'Cor principal' }), wAccent])
            ]));
            extCard.appendChild(el('div', { class: 'bxw-field' }, [el('label', { text: 'Domínios autorizados (um por linha, ex.: sualoja.com.br)' }), wDomains]));
            extCard.appendChild(el('div', { class: 'bxw-field' }, [el('label', { text: 'Código para colar antes de </body> no seu site' }), wSnippet]));
            extCard.appendChild(el('div', { class: 'bxw-actions-row' }, [copyBtn, rotBtn]));
            extCard.appendChild(el('div', { style: 'margin-top:12px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);' }, [
                el('strong', { text: 'Conectar loja WooCommerce externa (opcional)' }),
                el('p', { class: 'bxw-muted', text: 'Permite consultar produtos e pedidos da sua própria loja fora da BALLX (chaves criptografadas, somente leitura).' }),
                el('div', { class: 'bxw-form-grid' }, [
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'URL da loja externa' }), wWcUrl]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Consumer Key' }), wWcCk]),
                    el('div', { class: 'bxw-field' }, [el('label', { text: 'Consumer Secret' }), wWcCs])
                ]),
                el('div', { class: 'bxw-actions-row' }, [testWooBtn, saveWidgetBtn])
            ]));
            extCard.appendChild(wStatus);

            ajax('bxw_portal_widget_get', {}).then(function (r) {
                wEnabled.checked = Boolean(r.enabled);
                wTitle.value = r.title || 'Atendimento Online';
                wSub.value = r.subtitle || '';
                wGreet.value = r.greeting || '';
                wAccent.value = r.accent_color || '#00C875';
                wPos.value = r.position === 'left' ? 'left' : 'right';
                wDomains.value = Array.isArray(r.domains) ? r.domains.join('\n') : '';
                wSnippet.value = r.embed_snippet || '';
                wWcUrl.value = r.external_wc_url || '';
                if (r.external_wc_configured) {
                    wWcCk.placeholder = 'Chave salva (deixe vazio para manter)';
                    wWcCs.placeholder = 'Chave salva (deixe vazio para manter)';
                }
            }).catch(function () {});
        } else {
            extCard.appendChild(el('p', { class: 'bxw-muted', text: 'Recurso exclusivo do plano Business: unifique seu assistente com carrinho passo a passo no WhatsApp e chat em seu próprio site externo usando uma única cota mensal.' }));
            extCard.appendChild(el('button', { type: 'button', class: 'bxw-btn bxw-mp-checkout', 'data-item-type': 'plan', 'data-plan-tier': 'business', text: 'Fazer upgrade para Business' }));
        }
        mount.appendChild(extCard);

        mount.appendChild(el('div', { class: 'bxw-subcard' }, [
            el('h4', { text: 'Comprar mais respostas automáticas (Mercado Pago)' }),
            el('div', { class: 'bxw-actions-row' }, [
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '1000', text: '+1.000 respostas — R$ 39' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '2000', text: '+2.000 respostas — R$ 69' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '3000', text: '+3.000 respostas — R$ 99' }),
                el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary bxw-mp-checkout', 'data-item-type': 'ai_pack', 'data-credits': '10000', text: '+10.000 respostas — R$ 249' })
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
     * 8. CONFIGURAÇÕES (Toggle estrito Conectado/Desconectado + Auto-refresh)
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

                mount.appendChild(el('h3', { text: 'Configurações' }));

                if (connected) {
                    var discBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-danger', text: 'Desconectar WhatsApp' });
                    discBtn.onclick = function () {
                        if (!window.confirm('Tem certeza que deseja desconectar este número?')) return;
                        setBtnLoading(discBtn, true);
                        ajax('bxw_portal_wa_disconnect', {}).then(function () {
                            setFeedback(null, 'WhatsApp desconectado.', 'ok');
                            load();
                        }).catch(function (e) { setBtnLoading(discBtn, false, 'Desconectar WhatsApp'); setFeedback(null, e.message, 'err'); });
                    };
                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('div', { class: 'bxw-section-head' }, [
                            el('div', {}, [
                                el('h4', { text: 'WhatsApp conectado' }),
                                el('span', { class: 'bxw-badge bxw-badge-ok', text: 'Ativo' })
                            ]),
                            discBtn
                        ]),
                        el('p', { text: 'Empresa: ' + (wa.verified_name || '—') }),
                        el('p', { text: 'Número: ' + (wa.display_phone_number || '—') })
                    ]));
                } else {
                    var pidInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Cole o código do número da Meta' });
                    var wabaInp = el('input', { type: 'text', class: 'bxw-input', placeholder: 'Cole o código da conta comercial da Meta' });
                    var tokInp = el('input', { type: 'password', class: 'bxw-input', placeholder: 'Cole a chave de acesso da Meta' });
                    var connBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-whatsapp', text: 'Conectar meu número' });
                    connBtn.onclick = function () {
                        setBtnLoading(connBtn, true);
                        ajax('bxw_portal_wa_direct', { phone_number_id: pidInp.value.trim(), waba_id: wabaInp.value.trim(), access_token: tokInp.value.trim() }).then(function () {
                            setFeedback(null, 'WhatsApp conectado com sucesso!', 'ok');
                            load();
                        }).catch(function (e) { setBtnLoading(connBtn, false, 'Conectar meu número'); setFeedback(null, e.message, 'err'); });
                    };
                    var embBtn = el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Conectar com minha conta Facebook' });
                    embBtn.onclick = function () {
                        setBtnLoading(embBtn, true);
                        ajax('bxw_portal_wa_embedded', { context: root.getAttribute('data-bxw-context') || 'my_account' }).then(function (r) {
                            if (r.signup_url) {
                                window.open(r.signup_url, 'watbot_meta_signup', 'width=640,height=760,scrollbars=yes');
                                window.addEventListener('focus', function onFocus() {
                                    window.removeEventListener('focus', onFocus);
                                    window.setTimeout(load, 1500);
                                });
                            }
                        }).catch(function (e) { setFeedback(null, e.message, 'err'); }).finally(function () { setBtnLoading(embBtn, false, 'Conectar com minha conta Facebook'); });
                    };

                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('h4', { text: 'Opção 1 (Mais privada): Conectar com dados da sua conta Meta' }),
                        el('p', { class: 'bxw-muted', text: 'Ideal para quem já tem o WhatsApp Business configurado. Seu número fica exclusivo da sua loja.' }),
                        el('div', { class: 'bxw-form-grid' }, [
                            el('div', { class: 'bxw-field' }, [el('label', { text: 'Código do número (Meta)' }), pidInp]),
                            el('div', { class: 'bxw-field' }, [el('label', { text: 'Código da conta comercial (Meta)' }), wabaInp]),
                            el('div', { class: 'bxw-field' }, [el('label', { text: 'Chave de acesso permanente' }), tokInp])
                        ]),
                        connBtn
                    ]));
                    mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                        el('h4', { text: 'Opção 2 (Passo a passo): Conectar pelo Facebook' }),
                        el('p', { class: 'bxw-muted', text: 'Abre uma janela segura da Meta para escolher ou cadastrar seu número.' }),
                        embBtn
                    ]));
                }

                var nameInp = el('input', { type: 'text', class: 'bxw-input', value: acct.name || '' });
                var localeSel = el('select', { class: 'bxw-select' }, [
                    el('option', { value: 'pt', selected: (acct.locale || 'pt') === 'pt', text: 'Português (BR)' }),
                    el('option', { value: 'en', selected: acct.locale === 'en', text: 'Inglês' }),
                    el('option', { value: 'es', selected: acct.locale === 'es', text: 'Espanhol' })
                ]);
                var mirrorChk = el('input', { type: 'checkbox', checked: d.mirror_inbound_media !== false });
                var saveBtn = el('button', { type: 'button', class: 'bxw-btn', text: 'Salvar dados' });
                saveBtn.onclick = function () {
                    setBtnLoading(saveBtn, true);
                    ajax('bxw_portal_settings_save', { name: nameInp.value.trim(), locale: localeSel.value, mirror_inbound_media: mirrorChk.checked ? '1' : '0' })
                        .then(function () { setFeedback(null, 'Configurações salvas!', 'ok'); })
                        .catch(function (e) { setFeedback(null, e.message, 'err'); })
                        .finally(function () { setBtnLoading(saveBtn, false, 'Salvar dados'); });
                };

                mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                    el('h4', { text: 'Dados da sua loja' }),
                    el('div', { class: 'bxw-form-grid' }, [
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Nome da empresa ou loja' }), nameInp]),
                        el('div', { class: 'bxw-field' }, [el('label', { text: 'Idioma' }), localeSel])
                    ]),
                    el('div', { class: 'bxw-actions-row' }, [
                        el('label', { class: 'bxw-checkbox-row' }, [mirrorChk, 'Guardar fotos e áudios recebidos por mais de 30 dias']),
                        saveBtn
                    ])
                ]));

                mount.appendChild(el('div', { class: 'bxw-subcard' }, [
                    el('h4', { text: 'Assinatura e seus dados' }),
                    el('p', { text: 'Plano mensal ativo • Válido até: ' + (cfg.subExpiresAt || '—') }),
                    el('p', { class: 'bxw-muted', text: 'Respostas da IA usadas: ' + (acct.ai_monthly_replies_used || 0) + ' de ' + (acct.ai_monthly_reply_limit || 1000) + ' (+' + (acct.ai_extra_credits || 0) + ' extras)' }),
                    el('button', { type: 'button', class: 'bxw-btn bxw-btn-secondary', text: 'Baixar cópia dos meus dados', onclick: function (e) { downloadContactsExport(e.currentTarget); } })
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
