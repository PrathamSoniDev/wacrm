/* =====================================================================
 * BALLX WatBot Connect — WordPress Admin Script (v2.0.0)
 * Handles /health diagnostics, Provision Assistente BALLX, and live FAQ CRUD.
 * Security rule: Renders all server text via textContent (zero innerHTML XSS).
 * ===================================================================== */
(function () {
    'use strict';

    var cfg = window.BXW_ADMIN_CFG;
    if (!cfg) return;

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

    function renderHealthPills(checks) {
        var host = document.getElementById('bxw-health-checks');
        if (!host || !checks) return;
        host.textContent = '';
        var items = [
            ['API WatBot', !!checks.api, 'is-ok', 'is-err'],
            ['Banco (Migration 064)', !!checks.db_ready, 'is-ok', 'is-err'],
            ['Gemini AI', !!checks.gemini, 'is-ok', 'is-warn'],
            ['Assistente BALLX', !!checks.assistant, 'is-ok', 'is-warn']
        ];
        items.forEach(function (item) {
            var span = document.createElement('span');
            span.className = 'bxw-health-pill ' + (item[1] ? item[2] : item[3]);
            span.textContent = item[0] + (item[1] ? ' ✓' : ' • Pendente');
            host.appendChild(span);
        });
    }

    var testBtn = document.getElementById('bxw-btn-test-conn');
    var testStatus = document.getElementById('bxw-test-conn-status');
    if (testBtn && testStatus) {
        testBtn.addEventListener('click', function () {
            testBtn.disabled = true;
            testStatus.textContent = 'Testando...';
            postAjax('bxw_admin_test_connection')
                .then(function (json) {
                    testStatus.textContent = (json && json.data && json.data.message) ? json.data.message : 'Resposta inesperada.';
                    if (json && json.data && json.data.checks) {
                        renderHealthPills(json.data.checks);
                    }
                })
                .catch(function () {
                    testStatus.textContent = 'Erro ao testar conexão.';
                })
                .finally(function () {
                    testBtn.disabled = false;
                });
        });
    }

    var seedBtn = document.getElementById('bxw-btn-seed-templates');
    var seedHost = document.getElementById('bxw-seed-templates-status');
    if (seedBtn && seedHost) {
        seedBtn.addEventListener('click', function () {
            seedBtn.disabled = true;
            seedHost.textContent = 'Criando/verificando 6 templates na Meta...';
            postAjax('bxw_admin_seed_templates')
                .then(function (json) {
                    seedHost.textContent = '';
                    var list = (json && json.data && Array.isArray(json.data.templates)) ? json.data.templates : [];
                    if (!json || !json.success || list.length === 0) {
                        seedHost.textContent = (json && json.data && json.data.message) ? json.data.message : 'Falha ao sincronizar templates.';
                        return;
                    }
                    list.forEach(function (tpl) {
                        var pill = document.createElement('span');
                        var ok = tpl.action !== 'error';
                        pill.className = 'bxw-health-pill ' + (ok ? 'is-ok' : 'is-err');
                        pill.textContent = String(tpl.name || '') + ': ' + (ok ? String(tpl.status || tpl.action) : String(tpl.error || 'erro'));
                        seedHost.appendChild(pill);
                    });
                })
                .catch(function () {
                    seedHost.textContent = 'Erro ao sincronizar templates.';
                })
                .finally(function () {
                    seedBtn.disabled = false;
                });
        });
    }

    var provBtn = document.getElementById('bxw-btn-provision-assistant');
    var provStatus = document.getElementById('bxw-provision-status');
    if (provBtn && provStatus) {
        provBtn.addEventListener('click', function () {
            provBtn.disabled = true;
            provStatus.textContent = 'Provisionando no WatBot...';
            postAjax('bxw_admin_provision_assistant')
                .then(function (json) {
                    provStatus.textContent = (json && json.data && json.data.message) ? json.data.message : 'Falha ao provisionar.';
                })
                .catch(function () {
                    provStatus.textContent = 'Erro de comunicação.';
                })
                .finally(function () {
                    provBtn.disabled = false;
                });
        });
    }

    var stagingBtn = document.getElementById('bxw-btn-activate-staging-user');
    var stagingStatus = document.getElementById('bxw-staging-user-status');
    if (stagingBtn && stagingStatus) {
        stagingBtn.addEventListener('click', function () {
            stagingBtn.disabled = true;
            stagingStatus.textContent = 'Ativando assinatura de teste...';
            postAjax('bxw_admin_activate_staging_user')
                .then(function (json) {
                    stagingStatus.textContent = (json && json.data && json.data.message) ? json.data.message : 'Falha ao ativar.';
                })
                .catch(function () {
                    stagingStatus.textContent = 'Erro de comunicação.';
                })
                .finally(function () {
                    stagingBtn.disabled = false;
                });
        });
    }

    var docUploadBtn = document.getElementById('bxw-admin-doc-upload');
    var docStatus = document.getElementById('bxw-admin-doc-status');
    if (docUploadBtn && docStatus) {
        docUploadBtn.addEventListener('click', function () {
            var fileInput = document.getElementById('bxw-admin-doc-file');
            var titleInput = document.getElementById('bxw-admin-doc-title');
            if (!fileInput || !fileInput.files || !fileInput.files[0]) {
                docStatus.textContent = 'Selecione um arquivo PDF, Word (.docx) ou TXT.';
                return;
            }
            var fd = new FormData();
            fd.append('action', 'bxw_admin_kb_upload');
            fd.append('nonce', cfg.nonce);
            fd.append('file', fileInput.files[0]);
            if (titleInput && titleInput.value.trim()) {
                fd.append('title', titleInput.value.trim());
            }
            docUploadBtn.disabled = true;
            docStatus.textContent = 'Enviando e indexando no Gemini...';
            fetch(cfg.ajaxUrl, { method: 'POST', body: fd })
                .then(function (r) { return r.json(); })
                .then(function (json) {
                    if (json && json.success) {
                        docStatus.textContent = 'Indexado com sucesso (' + (json.data.chars_extracted || 0) + ' caracteres)!';
                        fileInput.value = '';
                        if (titleInput) titleInput.value = '';
                        loadKbDocs(true);
                    } else {
                        docStatus.textContent = (json && json.data && json.data.message) ? json.data.message : 'Falha no upload.';
                    }
                })
                .catch(function () {
                    docStatus.textContent = 'Erro ao enviar documento.';
                })
                .finally(function () {
                    docUploadBtn.disabled = false;
                });
        });
    }

    // Live Knowledge Base FAQ Manager
    var kbList = document.getElementById('bxw-kb-list');
    var kbDocId = document.getElementById('bxw-kb-doc-id');
    var kbTitle = document.getElementById('bxw-kb-title');
    var kbContent = document.getElementById('bxw-kb-content');
    var kbSave = document.getElementById('bxw-kb-save');
    var kbCancel = document.getElementById('bxw-kb-cancel');
    var kbRefresh = document.getElementById('bxw-kb-refresh');
    var kbStatus = document.getElementById('bxw-kb-status');

    function resetKbForm() {
        if (kbDocId) kbDocId.value = '';
        if (kbTitle) kbTitle.value = '';
        if (kbContent) kbContent.value = '';
        if (kbCancel) kbCancel.style.display = 'none';
    }

    function renderKbDocs(docs) {
        if (!kbList) return;
        kbList.textContent = '';

        if (!Array.isArray(docs) || docs.length === 0) {
            var empty = document.createElement('p');
            empty.className = 'description';
            empty.textContent = 'Nenhum FAQ cadastrado ainda no WatBot.';
            kbList.appendChild(empty);
            return;
        }

        docs.forEach(function (doc) {
            var card = document.createElement('div');
            card.className = 'bxw-kb-item';

            var head = document.createElement('div');
            head.className = 'bxw-kb-item-head';

            var titleEl = document.createElement('strong');
            titleEl.textContent = String(doc.title || '');
            head.appendChild(titleEl);

            var btns = document.createElement('div');
            var editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'button button-small';
            editBtn.textContent = 'Editar';
            editBtn.addEventListener('click', function () {
                kbDocId.value = String(doc.id || '');
                kbTitle.value = String(doc.title || '');
                kbContent.value = String(doc.content || '');
                kbCancel.style.display = 'inline-block';
                kbTitle.focus();
            });

            var delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'button button-small button-link-delete';
            delBtn.style.marginLeft = '6px';
            delBtn.textContent = 'Remover';
            delBtn.addEventListener('click', function () {
                if (!window.confirm('Remover este FAQ da base de conhecimento do WatBot?')) return;
                kbStatus.textContent = 'Removendo...';
                postAjax('bxw_admin_kb_delete', { doc_id: doc.id }).then(function (res) {
                    kbStatus.textContent = res && res.success ? 'Removido!' : 'Erro ao remover.';
                    loadKbDocs(true);
                });
            });

            btns.appendChild(editBtn);
            btns.appendChild(delBtn);
            head.appendChild(btns);

            var body = document.createElement('p');
            body.textContent = String(doc.content || '');

            card.appendChild(head);
            card.appendChild(body);
            kbList.appendChild(card);
        });
    }

    function renderNeedsProvisionNotice() {
        kbList.textContent = '';
        var p = document.createElement('p');
        p.className = 'description';
        p.textContent = 'O workspace interno Assistente BALLX ainda não foi criado no WatBot.';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'button button-primary';
        btn.textContent = 'Provisionar Assistente BALLX agora';
        btn.addEventListener('click', function () {
            btn.disabled = true;
            btn.textContent = 'Provisionando...';
            postAjax('bxw_admin_provision_assistant').then(function (res) {
                if (res && res.success) {
                    if (kbStatus) kbStatus.textContent = 'Workspace criado! Carregando FAQs...';
                    loadKbDocs(true);
                } else {
                    btn.disabled = false;
                    btn.textContent = 'Provisionar Assistente BALLX agora';
                    if (kbStatus) kbStatus.textContent = (res && res.data && res.data.message) ? res.data.message : 'Falha ao provisionar.';
                }
            });
        });
        kbList.appendChild(p);
        kbList.appendChild(btn);
    }

    function loadKbDocs(force) {
        if (!kbList) return;
        postAjax('bxw_admin_kb_list', { force: force ? '1' : '0' })
            .then(function (json) {
                if (!json || !json.success) {
                    if (json && json.data && json.data.needs_provision) {
                        renderNeedsProvisionNotice();
                        return;
                    }
                    kbList.textContent = '';
                    var p = document.createElement('p');
                    p.className = 'description';
                    p.textContent = (json && json.data && json.data.message)
                        ? json.data.message
                        : 'Configure a API e provisione o Assistente BALLX para gerenciar FAQs.';
                    kbList.appendChild(p);
                    return;
                }
                renderKbDocs(json.data.documents || []);
            })
            .catch(function () {
                kbList.textContent = 'Erro ao carregar FAQs.';
            });
    }

    if (kbList) {
        loadKbDocs(false);
    }
    if (kbRefresh) {
        kbRefresh.addEventListener('click', function () { loadKbDocs(true); });
    }
    if (kbCancel) {
        kbCancel.addEventListener('click', resetKbForm);
    }
    if (kbSave) {
        kbSave.addEventListener('click', function () {
            var title = (kbTitle.value || '').trim();
            var content = (kbContent.value || '').trim();
            if (!title || !content) {
                kbStatus.textContent = 'Preencha título e conteúdo.';
                return;
            }
            kbSave.disabled = true;
            kbStatus.textContent = 'Salvando no WatBot...';
            postAjax('bxw_admin_kb_save', {
                doc_id: kbDocId.value || '',
                title: title,
                content: content
            })
                .then(function (json) {
                    if (json && json.success) {
                        kbStatus.textContent = 'FAQ salvo e indexado!';
                        resetKbForm();
                        loadKbDocs(true);
                    } else {
                        kbStatus.textContent = (json && json.data && json.data.message) ? json.data.message : 'Erro ao salvar.';
                    }
                })
                .catch(function () {
                    kbStatus.textContent = 'Erro de comunicação.';
                })
                .finally(function () {
                    kbSave.disabled = false;
                });
        });
    }
})();
