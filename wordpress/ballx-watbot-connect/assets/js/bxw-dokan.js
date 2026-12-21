/* =====================================================================
 * BALLX WatBot Connect — Multi-Role Portal One-Click Connect Script (v2.0.0)
 * Sends context (dokan | my_account | shortcode), flow, and optional
 * redirect_path using existing BALLX credentials via server-side AJAX.
 * ===================================================================== */
(function () {
    'use strict';

    var cfg = window.BXW_DOKAN_CFG;
    if (!cfg) return;

    function bindButtons() {
        var buttons = document.querySelectorAll('.bxw-connect-trigger');
        buttons.forEach(function (btn) {
            if (btn.getAttribute('data-bxw-bound') === '1') return;
            btn.setAttribute('data-bxw-bound', '1');

            btn.addEventListener('click', function () {
                var flow = btn.getAttribute('data-flow') || 'dashboard';
                var context = btn.getAttribute('data-context') || 'auto';
                var redirectPath = btn.getAttribute('data-redirect') || '/dashboard';
                var box = btn.closest('.bxw-connect-box, .bxw-card, .bxw-panel') || document;
                var feedback = box.querySelector('.bxw-connect-feedback');
                var originalText = btn.textContent;

                btn.disabled = true;
                btn.textContent = 'Conectando com WatBot...';
                if (feedback) feedback.textContent = 'Preparando seu acesso seguro com suas credenciais BALLX...';

                var params = new URLSearchParams();
                params.append('action', 'bxw_connect_watbot');
                params.append('nonce', cfg.nonce);
                params.append('flow', flow);
                params.append('context', context);
                params.append('redirect_path', redirectPath);

                fetch(cfg.ajaxUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                    body: params.toString()
                })
                    .then(function (res) { return res.json(); })
                    .then(function (json) {
                        if (!json || !json.success || !json.data || !json.data.sso_url) {
                            var msg = (json && json.data && json.data.message)
                                ? String(json.data.message)
                                : 'Não foi possível conectar ao WatBot agora.';
                            if (feedback) feedback.textContent = msg;
                            btn.disabled = false;
                            btn.textContent = originalText;
                            return;
                        }
                        if (feedback) feedback.textContent = 'Acesso liberado! Redirecionando para o WatBot...';
                        window.location.href = String(json.data.sso_url);
                    })
                    .catch(function () {
                        if (feedback) feedback.textContent = 'Erro de conexão. Tente novamente.';
                        btn.disabled = false;
                        btn.textContent = originalText;
                    });
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindButtons);
    } else {
        bindButtons();
    }
})();
