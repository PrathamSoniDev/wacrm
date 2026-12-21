/* =====================================================================
 * BALLX WatBot Connect v3.0.0 — 100% Native Inside-BALLX Portal JS
 * Zero redirects to WatBot website. Uses textContent exclusively (zero XSS).
 * ===================================================================== */
(function () {
    'use strict';

    function boot() {
        var cfg = window.BXW_DOKAN_CFG;
        var root = document.getElementById('bxw-portal-root');
        if (!cfg || !root || root.getAttribute('data-bxw-bound') === '1') return;
        root.setAttribute('data-bxw-bound', '1');

        function postAjax(action, fields) {
            var params = new URLSearchParams();
            params.append('action', action);
            params.append('nonce', cfg.nonce);
            Object.keys(fields || {}).forEach(function (k) {
                params.append(k, String(fields[k]));
            });
            return fetch(cfg.ajaxUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: params.toString()
            }).then(function (r) { return r.json(); });
        }

        function postFile(action, file, title) {
            var fd = new FormData();
            fd.append('action', action);
            fd.append('nonce', cfg.nonce);
            fd.append('file', file);
            if (title) fd.append('title', title);
            return fetch(cfg.ajaxUrl, { method: 'POST', body: fd }).then(function (r) { return r.json(); });
        }

        function setMsg(id, text, isErr) {
            var el = document.getElementById(id);
            if (!el) return;
            el.textContent = text;
            el.className = 'bxw-feedback ' + (isErr ? 'is-error' : 'is-ok');
        }

        // 1. Mercado Pago Checkout (Plan & AI Add-On Packs)
        root.querySelectorAll('.bxw-mp-checkout').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var itemType = btn.getAttribute('data-item-type') || 'plan';
                var credits = btn.getAttribute('data-credits') || '0';
                btn.disabled = true;
                var orig = btn.textContent;
                btn.textContent = 'Preparando Mercado Pago...';
                postAjax('bxw_start_checkout', { item_type: itemType, credits: credits })
                    .then(function (json) {
                        if (json && json.success && json.data && json.data.checkout_url) {
                            window.location.href = String(json.data.checkout_url);
                            return;
                        }
                        var msg = (json && json.data && json.data.message) ? json.data.message : 'Erro ao iniciar checkout.';
                        setMsg('bxw-checkout-feedback', msg, true);
                        setMsg('bxw-ia-feedback', msg, true);
                        btn.disabled = false;
                        btn.textContent = orig;
                    })
                    .catch(function () {
                        setMsg('bxw-checkout-feedback', 'Erro de conexão com Mercado Pago.', true);
                        btn.disabled = false;
                        btn.textContent = orig;
                    });
            });
        });

        var card = root.querySelector('[data-bxw-active-tab]');
        var tab = card ? card.getAttribute('data-bxw-active-tab') : '';

        // 2. Overview Analytics
        if (tab === 'overview') {
            postAjax('bxw_portal_analytics').then(function (json) {
                if (!json || !json.success || !json.data) return;
                Object.keys(json.data).forEach(function (k) {
                    var el = root.querySelector('[data-kpi="' + k + '"]');
                    if (el) el.textContent = String(json.data[k]);
                });
            });
        }

        // 3. WhatsApp Direct Cloud API + Embedded Signup Popup
        if (tab === 'whatsapp') {
            var statusBox = document.getElementById('bxw-wa-status-box');
            var discBtn = document.getElementById('bxw-wa-disconnect-btn');
            function loadWaStatus(force) {
                postAjax('bxw_portal_wa_status', { force: force ? '1' : '0' }).then(function (json) {
                    if (!statusBox) return;
                    statusBox.textContent = '';
                    var p = document.createElement('p');
                    if (json && json.success && json.data && json.data.connected) {
                        p.textContent = 'Conectado: ' + (json.data.display_phone_number || json.data.phone_number_id) + (json.data.verified_name ? ' (' + json.data.verified_name + ')' : '');
                        if (discBtn) discBtn.style.display = 'inline-flex';
                    } else {
                        p.textContent = 'Nenhum número conectado ainda.';
                        if (discBtn) discBtn.style.display = 'none';
                    }
                    statusBox.appendChild(p);
                });
            }
            loadWaStatus(false);

            var directBtn = document.getElementById('bxw-wa-direct-btn');
            if (directBtn) {
                directBtn.addEventListener('click', function () {
                    directBtn.disabled = true;
                    setMsg('bxw-wa-feedback', 'Verificando com a Meta e conectando...', false);
                    postAjax('bxw_portal_wa_direct', {
                        phone_number_id: (document.getElementById('bxw-wa-phone-id') || {}).value || '',
                        waba_id: (document.getElementById('bxw-wa-waba-id') || {}).value || '',
                        access_token: (document.getElementById('bxw-wa-token') || {}).value || ''
                    }).then(function (json) {
                        if (json && json.success) {
                            setMsg('bxw-wa-feedback', 'Número conectado com sucesso e protegido exclusivamente para sua conta!', false);
                            var tok = document.getElementById('bxw-wa-token');
                            if (tok) tok.value = '';
                            loadWaStatus(true);
                        } else {
                            setMsg('bxw-wa-feedback', (json && json.data && json.data.message) ? json.data.message : 'Falha ao conectar.', true);
                        }
                    }).finally(function () { directBtn.disabled = false; });
                });
            }

            if (discBtn) {
                discBtn.addEventListener('click', function () {
                    if (!window.confirm('Desconectar este número do WhatsApp?')) return;
                    postAjax('bxw_portal_wa_disconnect').then(function (json) {
                        setMsg('bxw-wa-feedback', json && json.success ? 'Número desconectado.' : 'Erro ao desconectar.', !(json && json.success));
                        loadWaStatus(true);
                    });
                });
            }

            var embBtn = document.getElementById('bxw-wa-embedded-btn');
            if (embBtn) {
                embBtn.addEventListener('click', function () {
                    embBtn.disabled = true;
                    postAjax('bxw_portal_wa_embedded', { context: embBtn.getAttribute('data-context') || 'my_account' })
                        .then(function (json) {
                            if (json && json.success && json.data && json.data.url) {
                                window.open(String(json.data.url), 'bxw_meta_signup', 'width=640,height=740,noopener,noreferrer');
                                setMsg('bxw-wa-feedback', 'Popup oficial da Meta aberto. Ao finalizar, atualize esta página.', false);
                            } else {
                                setMsg('bxw-wa-feedback', (json && json.data && json.data.message) ? json.data.message : 'Popup indisponível no momento.', true);
                            }
                        }).finally(function () { embBtn.disabled = false; });
                });
            }
        }

        // 4. Native 2-Pane Inbox
        if (tab === 'inbox') {
            var convList = document.getElementById('bxw-conv-list');
            var msgPane = document.getElementById('bxw-chat-messages');
            var chatForm = document.getElementById('bxw-chat-form');
            var chatInput = document.getElementById('bxw-chat-input');
            var activeConvId = '';

            function loadMessages(convId) {
                activeConvId = convId;
                msgPane.textContent = '';
                var loading = document.createElement('p');
                loading.className = 'bxw-muted';
                loading.textContent = 'Carregando mensagens...';
                msgPane.appendChild(loading);
                postAjax('bxw_portal_messages', { conversation_id: convId }).then(function (json) {
                    msgPane.textContent = '';
                    var msgs = (json && json.success && json.data && Array.isArray(json.data.messages)) ? json.data.messages : [];
                    if (!msgs.length) {
                        var emp = document.createElement('p');
                        emp.className = 'bxw-muted';
                        emp.textContent = 'Nenhuma mensagem ainda.';
                        msgPane.appendChild(emp);
                        return;
                    }
                    msgs.forEach(function (m) {
                        var b = document.createElement('div');
                        var out = m.sender_type === 'agent' || m.sender_type === 'ai' || m.sender_type === 'business';
                        b.className = 'bxw-bubble ' + (out ? 'bxw-bubble-out' : 'bxw-bubble-in');
                        b.textContent = String(m.content_text || '[' + (m.content_type || 'mídia') + ']');
                        msgPane.appendChild(b);
                    });
                    msgPane.scrollTop = msgPane.scrollHeight;
                });
            }

            postAjax('bxw_portal_conversations').then(function (json) {
                convList.textContent = '';
                var convs = (json && json.success && json.data && Array.isArray(json.data.conversations)) ? json.data.conversations : [];
                if (!convs.length) {
                    var emp = document.createElement('p');
                    emp.className = 'bxw-muted';
                    emp.textContent = 'Nenhuma conversa recebida ainda.';
                    convList.appendChild(emp);
                    return;
                }
                convs.forEach(function (c) {
                    var item = document.createElement('button');
                    item.type = 'button';
                    item.className = 'bxw-conv-item';
                    var name = document.createElement('span');
                    name.className = 'bxw-conv-name';
                    name.textContent = (c.contacts && (c.contacts.name || c.contacts.phone)) || 'Contato';
                    var prev = document.createElement('span');
                    prev.className = 'bxw-conv-preview';
                    prev.textContent = c.last_message_text || '';
                    item.appendChild(name);
                    item.appendChild(prev);
                    item.addEventListener('click', function () {
                        convList.querySelectorAll('.bxw-conv-item').forEach(function (x) { x.classList.remove('is-active'); });
                        item.classList.add('is-active');
                        loadMessages(c.id);
                    });
                    convList.appendChild(item);
                });
            });

            if (chatForm) {
                chatForm.addEventListener('submit', function (e) {
                    e.preventDefault();
                    var text = (chatInput.value || '').trim();
                    if (!activeConvId || !text) return;
                    chatInput.value = '';
                    postAjax('bxw_portal_send_message', { conversation_id: activeConvId, text: text }).then(function (json) {
                        if (json && json.success) {
                            loadMessages(activeConvId);
                        } else {
                            setMsg('bxw-inbox-feedback', (json && json.data && json.data.message) ? json.data.message : 'Erro ao enviar.', true);
                        }
                    });
                });
            }
        }

        // 5. CRM Leads & Export
        if (tab === 'crm') {
            var leadsBox = document.getElementById('bxw-leads-container');
            function loadLeads(q) {
                postAjax('bxw_portal_leads', { search: q || '' }).then(function (json) {
                    leadsBox.textContent = '';
                    var leads = (json && json.success && json.data && Array.isArray(json.data.leads)) ? json.data.leads : [];
                    if (!leads.length) {
                        var p = document.createElement('p');
                        p.className = 'bxw-muted';
                        p.textContent = 'Nenhum lead encontrado.';
                        leadsBox.appendChild(p);
                        return;
                    }
                    var tbl = document.createElement('table');
                    tbl.className = 'bxw-table';
                    var thead = document.createElement('thead');
                    var htr = document.createElement('tr');
                    ['Nome', 'Telefone', 'E-mail'].forEach(function (h) {
                        var th = document.createElement('th');
                        th.textContent = h;
                        htr.appendChild(th);
                    });
                    thead.appendChild(htr);
                    tbl.appendChild(thead);
                    var tbody = document.createElement('tbody');
                    leads.forEach(function (l) {
                        var tr = document.createElement('tr');
                        [l.name || '—', l.phone || '—', l.email || '—'].forEach(function (v) {
                            var td = document.createElement('td');
                            td.textContent = String(v);
                            tr.appendChild(td);
                        });
                        tbody.appendChild(tr);
                    });
                    tbl.appendChild(tbody);
                    leadsBox.appendChild(tbl);
                });
            }
            loadLeads('');
            var sBtn = document.getElementById('bxw-lead-search-btn');
            if (sBtn) sBtn.addEventListener('click', function () { loadLeads((document.getElementById('bxw-lead-search') || {}).value || ''); });
            var eBtn = document.getElementById('bxw-export-btn');
            if (eBtn) {
                eBtn.addEventListener('click', function () {
                    postAjax('bxw_portal_export').then(function (json) {
                        if (!json || !json.success) return;
                        var blob = new Blob([JSON.stringify(json.data, null, 2)], { type: 'application/json' });
                        var url = URL.createObjectURL(blob);
                        var a = document.createElement('a');
                        a.href = url;
                        a.download = 'ballx-watbot-export.json';
                        a.click();
                        URL.revokeObjectURL(url);
                    });
                });
            }
        }

        // 6. Campaigns & Templates
        if (tab === 'campanhas') {
            var tplSel = document.getElementById('bxw-bc-template');
            var bcList = document.getElementById('bxw-bc-list');
            postAjax('bxw_portal_templates').then(function (json) {
                if (!tplSel) return;
                tplSel.textContent = '';
                var tpls = (json && json.success && json.data && Array.isArray(json.data.templates)) ? json.data.templates : [];
                if (!tpls.length) {
                    var o = document.createElement('option');
                    o.value = '';
                    o.textContent = 'Nenhum template aprovado';
                    tplSel.appendChild(o);
                    return;
                }
                tpls.forEach(function (t) {
                    var opt = document.createElement('option');
                    opt.value = t.name;
                    opt.textContent = t.name + ' (' + t.status + ')';
                    tplSel.appendChild(opt);
                });
            });
            function loadBroadcasts() {
                postAjax('bxw_portal_broadcasts').then(function (json) {
                    bcList.textContent = '';
                    var rows = (json && json.success && json.data && Array.isArray(json.data.broadcasts)) ? json.data.broadcasts : [];
                    if (!rows.length) {
                        var p = document.createElement('p');
                        p.className = 'bxw-muted';
                        p.textContent = 'Nenhuma campanha enviada ainda.';
                        bcList.appendChild(p);
                        return;
                    }
                    var tbl = document.createElement('table');
                    tbl.className = 'bxw-table';
                    var tb = document.createElement('tbody');
                    rows.forEach(function (r) {
                        var tr = document.createElement('tr');
                        [r.name || r.template_name, r.status, (r.sent_count || 0) + '/' + (r.total_recipients || 0)].forEach(function (v) {
                            var td = document.createElement('td');
                            td.textContent = String(v);
                            tr.appendChild(td);
                        });
                        tb.appendChild(tr);
                    });
                    tbl.appendChild(tb);
                    bcList.appendChild(tbl);
                });
            }
            loadBroadcasts();
            var bcBtn = document.getElementById('bxw-bc-send-btn');
            if (bcBtn) {
                bcBtn.addEventListener('click', function () {
                    bcBtn.disabled = true;
                    postAjax('bxw_portal_broadcast_send', {
                        name: (document.getElementById('bxw-bc-name') || {}).value || '',
                        template_name: tplSel ? tplSel.value : '',
                        phones: (document.getElementById('bxw-bc-phones') || {}).value || ''
                    }).then(function (json) {
                        setMsg('bxw-bc-feedback', json && json.success ? 'Campanha iniciada!' : ((json && json.data && json.data.message) || 'Erro ao disparar.'), !(json && json.success));
                        if (json && json.success) loadBroadcasts();
                    }).finally(function () { bcBtn.disabled = false; });
                });
            }
        }

        // 7. Automations
        if (tab === 'automacoes') {
            var autoList = document.getElementById('bxw-auto-list');
            function loadAutos() {
                postAjax('bxw_portal_automations').then(function (json) {
                    autoList.textContent = '';
                    var rows = (json && json.success && json.data && Array.isArray(json.data.automations)) ? json.data.automations : [];
                    if (!rows.length) {
                        var p = document.createElement('p');
                        p.className = 'bxw-muted';
                        p.textContent = 'Nenhuma automação criada ainda.';
                        autoList.appendChild(p);
                        return;
                    }
                    rows.forEach(function (a) {
                        var tile = document.createElement('div');
                        tile.className = 'bxw-subcard';
                        var title = document.createElement('strong');
                        title.textContent = a.name + ' (' + a.trigger_type + ')';
                        var btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'bxw-btn bxw-btn-sm ' + (a.is_active ? 'bxw-btn-whatsapp' : 'bxw-btn-secondary');
                        btn.style.marginLeft = '12px';
                        btn.textContent = a.is_active ? 'Ativa' : 'Pausada';
                        btn.addEventListener('click', function () {
                            postAjax('bxw_portal_auto_toggle', { automation_id: a.id, is_active: a.is_active ? '0' : '1' }).then(loadAutos);
                        });
                        tile.appendChild(title);
                        tile.appendChild(btn);
                        autoList.appendChild(tile);
                    });
                });
            }
            loadAutos();
            var acBtn = document.getElementById('bxw-auto-create-btn');
            if (acBtn) {
                acBtn.addEventListener('click', function () {
                    postAjax('bxw_portal_auto_create', {
                        name: (document.getElementById('bxw-auto-name') || {}).value || '',
                        trigger_type: (document.getElementById('bxw-auto-trigger') || {}).value || 'keyword',
                        keyword: (document.getElementById('bxw-auto-keyword') || {}).value || '',
                        reply_text: (document.getElementById('bxw-auto-reply') || {}).value || ''
                    }).then(function (json) {
                        setMsg('bxw-auto-feedback', json && json.success ? 'Automação criada!' : ((json && json.data && json.data.message) || 'Erro.'), !(json && json.success));
                        if (json && json.success) loadAutos();
                    });
                });
            }
        }

        // 8. AI, FAQ & PDF/Word Document Upload
        if (tab === 'ia') {
            var pInput = document.getElementById('bxw-ai-prompt');
            var arCheck = document.getElementById('bxw-ai-autoreply');
            postAjax('bxw_portal_ai_get').then(function (json) {
                if (json && json.success && json.data) {
                    if (pInput) pInput.value = json.data.system_prompt || '';
                    if (arCheck) arCheck.checked = !!json.data.auto_reply_enabled;
                }
            });
            var aiSave = document.getElementById('bxw-ai-save-btn');
            if (aiSave) {
                aiSave.addEventListener('click', function () {
                    postAjax('bxw_portal_ai_save', {
                        system_prompt: pInput ? pInput.value : '',
                        auto_reply_enabled: arCheck && arCheck.checked ? '1' : '0'
                    }).then(function (json) {
                        setMsg('bxw-ia-feedback', json && json.success ? 'Configurações de IA salvas!' : 'Erro ao salvar IA.', !(json && json.success));
                    });
                });
            }

            var kbList = document.getElementById('bxw-portal-kb-list');
            function loadKb() {
                postAjax('bxw_portal_kb_list').then(function (json) {
                    if (!kbList) return;
                    kbList.textContent = '';
                    var docs = (json && json.success && json.data && Array.isArray(json.data.documents)) ? json.data.documents : [];
                    if (!docs.length) {
                        var p = document.createElement('p');
                        p.className = 'bxw-muted';
                        p.textContent = 'Nenhum documento/FAQ indexado ainda.';
                        kbList.appendChild(p);
                        return;
                    }
                    docs.forEach(function (d) {
                        var row = document.createElement('div');
                        row.className = 'bxw-subcard';
                        var st = document.createElement('strong');
                        st.textContent = d.title || 'Documento';
                        var del = document.createElement('button');
                        del.type = 'button';
                        del.className = 'bxw-btn bxw-btn-sm bxw-btn-danger';
                        del.style.marginLeft = '10px';
                        del.textContent = 'Remover';
                        del.addEventListener('click', function () {
                            postAjax('bxw_portal_kb_delete', { doc_id: d.id }).then(loadKb);
                        });
                        row.appendChild(st);
                        row.appendChild(del);
                        kbList.appendChild(row);
                    });
                });
            }
            loadKb();

            var kbSave = document.getElementById('bxw-portal-kb-save');
            if (kbSave) {
                kbSave.addEventListener('click', function () {
                    postAjax('bxw_portal_kb_save', {
                        title: (document.getElementById('bxw-portal-kb-title') || {}).value || '',
                        content: (document.getElementById('bxw-portal-kb-content') || {}).value || ''
                    }).then(function (json) {
                        setMsg('bxw-ia-feedback', json && json.success ? 'FAQ salvo no Gemini!' : ((json && json.data && json.data.message) || 'Erro.'), !(json && json.success));
                        if (json && json.success) loadKb();
                    });
                });
            }

            var upBtn = document.getElementById('bxw-kb-upload-btn');
            if (upBtn) {
                upBtn.addEventListener('click', function () {
                    var fileEl = document.getElementById('bxw-kb-doc-file');
                    var titleEl = document.getElementById('bxw-kb-doc-title');
                    if (!fileEl || !fileEl.files || !fileEl.files[0]) {
                        setMsg('bxw-ia-feedback', 'Selecione um arquivo PDF, Word (.docx) ou TXT.', true);
                        return;
                    }
                    upBtn.disabled = true;
                    setMsg('bxw-ia-feedback', 'Enviando e indexando documento no Gemini...', false);
                    postFile('bxw_portal_kb_upload', fileEl.files[0], titleEl ? titleEl.value : '')
                        .then(function (json) {
                            if (json && json.success) {
                                setMsg('bxw-ia-feedback', 'Documento indexado (' + (json.data.chars_extracted || 0) + ' caracteres)!', false);
                                fileEl.value = '';
                                if (titleEl) titleEl.value = '';
                                loadKb();
                            } else {
                                setMsg('bxw-ia-feedback', (json && json.data && json.data.message) ? json.data.message : 'Erro no upload.', true);
                            }
                        })
                        .finally(function () { upBtn.disabled = false; });
                });
            }
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }
})();
