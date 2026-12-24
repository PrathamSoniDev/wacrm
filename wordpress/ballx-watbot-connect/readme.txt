=== BALLX WatBot Connect ===
Contributors: selltechind, ballx
Tags: whatsapp, crm, ai-assistant, dokan, woocommerce, mercado-pago, kanban
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 5.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Official bridge between ballx.store (WordPress/WooCommerce/Dokan) and WatBot by Sell Tech IND. Productions.

== Description ==

**BALLX WatBot Connect** integra o WordPress, WooCommerce, Mercado Pago e Dokan ao **WatBot** — oferecendo atendimento pelo WhatsApp, contatos, vendas, campanhas, automações e assistente virtual completo direto dentro do painel BALLX, com linguagem simples e fácil de usar.

Destaques da versão 5.0.0:

* **Pagamento Mercado Pago corrigido** — Agora utiliza o mesmo fluxo direto de checkout usado pelo plugin BALLX Sócio, corrigindo o erro ao adicionar o plano ao carrinho, alinhando os campos de recorrência mensal e aplicando descontos automaticamente.
* **Linguagem simples e clara para todos os usuários** — Textos técnicos e termos internos foram substituídos por português direto e amigável em todas as telas, botões, avisos e mensagens de erro.
* **Experiência completa ponta a ponta** — Todos os recursos da versão 4 foram mantidos (logos Sell Tech e WatBot no chat, botões circulares, indicadores de carregamento, modelos para retomar conversas após 24h, rascunho automático com IA, quadro de vendas, campanhas, automações e opção de desconectar o WhatsApp), agora com marcação automática de conversas lidas, histórico de anotações em contatos, seleção de público em campanhas (todos os contatos, por etiqueta ou manual) e atualização automática ao conectar o WhatsApp.

== Installation ==

1. Envie o arquivo `ballx-watbot-connect-5.0.0.zip` em **Plugins → Adicionar Novo → Enviar Plugin** e clique em **Substituir atual pelo enviado** (não exclua a versão anterior antes, para manter todas as configurações salvas).
2. Ative o plugin. Todas as chaves, assinaturas e dados existentes são preservados automaticamente.
3. Abra **BALLX WatBot → Configurações & Logs** e clique em **Testar Conexão com WatBot** para confirmar a comunicação.

== Changelog ==

= 5.0.0 =
* Corrigido o erro "Erro ao adicionar o plano ao carrinho" no pagamento via Mercado Pago utilizando o fluxo direto de checkout (`template_redirect`), alinhando os metadados de recorrência mensal (`_frequency = 'monthly'`, `_frequency_cycle = 1`), reparando automaticamente produtos já criados e evitando bloqueios de compra no Dokan.
* Adicionado suporte a preço com desconto dinâmico no carrinho do WooCommerce/Mercado Pago e aviso amigável caso algum problema ocorra no checkout.
* Reescritos todos os textos visíveis no portal do usuário, painel administrativo e mensagens de erro em português simples e fácil de entender, removendo termos técnicos e anotações internas.
* Melhorias ponta a ponta: marcação automática de conversas como lidas no Inbox, exibição do histórico de anotações no painel de edição de contatos, seletor de público em campanhas (Todos os contatos / Por etiqueta / Manual), tradução amigável da atividade recente e atualização automática do status ao conectar o WhatsApp.
* Mantidos integralmente todos os recursos da v4.0.0 (logos Sell Tech e WatBot no chat, link WhatsApp em preto, botões circulares, indicadores circulares de carregamento, modelos para janela de 24h fechada, quadro de vendas e CRUD completo).

= 4.0.0 =
* Logos oficiais Sell Tech e WatBot no Assistente BALLX, link WhatsApp preto, botões circulares, spinners, paridade completa de 8 módulos WatBot, modelos de 24h, toggle conectar/desconectar WhatsApp e auditoria de contraste WCAG AA.

= 3.0.0 =
* Correção da minificação CSS `calc()`, portal escuro e dourado, gate Mercado Pago, upload de PDF/Word para IA e conexão direta.

= 2.0.0 =
* Hooks multi-perfil para `BALLX Menu da Conta` e diagnóstico `/health`.

= 1.0.0 =
* Lançamento inicial para validação.
