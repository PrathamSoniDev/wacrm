<?php
/**
 * BALLX 7.1.0 — TESTE GRÁTIS DE 7 DIAS (Business completo)
 *
 * Peça separada (ramificação): a cobrança normal fica no BXW_Billing_Cron,
 * o teste grátis fica AQUI, com as regras dele:
 *   - 1 teste por conta, por loja e por telefone/WhatsApp;
 *   - libera o plano Business completo por 7 dias, sem pedido, sem Mercado Pago
 *     e sem lançar no extrato de repasse da Sell Tech;
 *   - não usa as vagas do Business Piloto;
 *   - avisos no dia 5 e no dia 7 (WhatsApp + e-mail), com link para assinar;
 *   - dia 8 sem pagamento: o bot para na hora (sem carência). Nada é apagado aqui.
 *   - se assinar durante o teste, o mês pago começa no fim dos 7 dias
 *     (a ativação normal já soma os dias que faltam).
 *
 * Ouvidos:  'ballx_watbot_cron_tick' (de hora em hora),
 *           'ballx_watbot_subscription_activated' (pagou → teste vira assinatura),
 *           'ballx_watbot_portal_depois_hero' e 'ballx_watbot_portal_paywall_topo' (telas do portal),
 *           'bxw_admin_overview_depois' (lista "Em teste" no admin).
 * Bocas:    'ballx_watbot_trial_iniciado' ( $user_id, $fim_ts ),
 *           'ballx_watbot_subscription_suspended' ( $user_id, 'trial_ended' ).
 * Chave:    filtro 'ballx_watbot_trial_ligado' (padrão: ligado).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Trial {

	const DIAS        = 7;
	const AVISO1_DIAS = 4;  // começo do dia 5
	const AVISO2_DIAS = 6;  // começo do dia 7 (último dia)

	const META_ESTADO = '_bxw_trial_estado';   // ativo | convertido | encerrado
	const META_INICIO = '_bxw_trial_inicio';   // timestamp
	const META_FIM    = '_bxw_trial_fim';      // timestamp
	const META_AVISO1 = '_bxw_trial_aviso1';
	const META_AVISO2 = '_bxw_trial_aviso2';
	const OPT_FONES   = 'bxw_trial_fones';     // telefones que já testaram (hash)

	/** Ligado só enquanto a ativação do teste está rodando (a Subscription pergunta). */
	private static $ativando = false;


	/* ===== INÍCIO BLOCO 1 — LIGAR ===== */
	public static function init() {
		add_action( 'admin_post_bxw_trial_iniciar', [ __CLASS__, 'handle_iniciar' ] );
		add_action( 'admin_post_bxw_trial_encerrar', [ __CLASS__, 'handle_encerrar_admin' ] );

		add_action( 'ballx_watbot_cron_tick', [ __CLASS__, 'rodar' ] );
		add_action( 'ballx_watbot_subscription_activated', [ __CLASS__, 'ao_ativar' ], 10, 3 );

		add_action( 'ballx_watbot_portal_depois_hero', [ __CLASS__, 'tela_em_teste' ], 10, 2 );
		add_action( 'ballx_watbot_portal_paywall_topo', [ __CLASS__, 'tela_paywall' ], 10, 1 );
		add_action( 'bxw_admin_overview_depois', [ __CLASS__, 'tela_admin' ], 10, 1 );
	}

	public static function ligado() {
		return (bool) apply_filters( 'ballx_watbot_trial_ligado', true );
	}

	/** A Subscription pergunta: "esta ativação é de teste?" */
	public static function ativando() {
		return self::$ativando;
	}
	/* ===== FIM BLOCO 1 — LIGAR ===== */


	/* ===== INÍCIO BLOCO 2 — ESTADO ===== */
	public static function estado( $user_id ) {
		return (string) get_user_meta( (int) $user_id, self::META_ESTADO, true );
	}

	/** Está no meio do teste (o cron normal de cobrança pula). */
	public static function em_teste( $user_id ) {
		return 'ativo' === self::estado( $user_id );
	}

	public static function dias_restantes( $user_id ) {
		$fim = (int) get_user_meta( (int) $user_id, self::META_FIM, true );
		if ( 0 >= $fim ) {
			return 0;
		}
		return max( 0, (int) ceil( ( $fim - time() ) / DAY_IN_SECONDS ) );
	}

	private static function hash_fone( $fone ) {
		$fone = BXW_Utils::normalize_phone( (string) $fone );
		return 8 <= strlen( $fone ) ? hash( 'sha256', 'bxw-trial|' . substr( $fone, -11 ) ) : '';
	}

	private static function fone_ja_usado( $fone ) {
		$h = self::hash_fone( $fone );
		return '' !== $h && in_array( $h, (array) get_option( self::OPT_FONES, [] ), true );
	}

	private static function marcar_fone( $fone ) {
		$h = self::hash_fone( $fone );
		if ( '' === $h ) {
			return;
		}
		$lista = (array) get_option( self::OPT_FONES, [] );
		if ( ! in_array( $h, $lista, true ) ) {
			$lista[] = $h;
			update_option( self::OPT_FONES, $lista, false );
		}
	}

	/**
	 * Pode começar o teste?
	 * @return true|string  true ou o motivo (texto para o lojista)
	 */
	public static function pode_testar( $user_id ) {
		$user_id = (int) $user_id;
		if ( ! self::ligado() || 0 >= $user_id ) {
			return __( 'O teste grátis não está disponível agora.', 'ballx-watbot-connect' );
		}
		if ( '' !== self::estado( $user_id ) ) {
			return __( 'Esta conta já usou o teste grátis.', 'ballx-watbot-connect' );
		}
		if ( BXW_Subscription::has_active_subscription( $user_id ) ) {
			return __( 'Você já tem um plano ativo.', 'ballx-watbot-connect' );
		}
		$m = BXW_Portal::get_merchant_record( $user_id );
		if ( is_array( $m ) && 0 < (int) ( $m['last_order_id'] ?? 0 ) ) {
			return __( 'Esta loja já foi assinante — o teste grátis é só para a primeira vez.', 'ballx-watbot-connect' );
		}
		$fone = BXW_Utils::get_user_verified_phone( $user_id );
		if ( 8 > strlen( $fone ) ) {
			return __( 'Cadastre o telefone da sua loja para liberar o teste grátis.', 'ballx-watbot-connect' );
		}
		if ( self::fone_ja_usado( $fone ) ) {
			return __( 'Este telefone já foi usado em um teste grátis.', 'ballx-watbot-connect' );
		}
		return true;
	}
	/* ===== FIM BLOCO 2 — ESTADO ===== */


	/* ===== INÍCIO BLOCO 3 — COMEÇAR O TESTE ===== */
	public static function handle_iniciar() {
		$user_id = get_current_user_id();
		$volta   = BXW_Portal::get_url( 'auto', $user_id );

		if ( 0 >= $user_id || ! check_admin_referer( 'bxw_trial_iniciar' ) ) {
			wp_safe_redirect( $volta );
			exit;
		}

		$ok = self::iniciar( $user_id );
		if ( true !== $ok ) {
			wp_safe_redirect( add_query_arg( 'bxw_checkout_err', rawurlencode( (string) $ok ), $volta ) );
			exit;
		}

		wp_safe_redirect( $volta );
		exit;
	}

	/** @return true|string */
	public static function iniciar( $user_id ) {
		$user_id = (int) $user_id;
		$pode    = self::pode_testar( $user_id );
		if ( true !== $pode ) {
			return $pode;
		}

		$user = get_userdata( $user_id );
		if ( ! $user ) {
			return __( 'Conta não encontrada.', 'ballx-watbot-connect' );
		}

		$inicio = time();
		$fim    = $inicio + ( self::DIAS * DAY_IN_SECONDS );

		// Marca ANTES de ativar: se clicar duas vezes, o segundo clique já para no "já usou".
		update_user_meta( $user_id, self::META_ESTADO, 'ativo' );
		update_user_meta( $user_id, self::META_INICIO, $inicio );
		update_user_meta( $user_id, self::META_FIM, $fim );
		self::marcar_fone( BXW_Utils::get_user_verified_phone( $user_id ) );

		$is_staging = ( 'staging' === BXW_Settings::get( 'environment', 'staging' ) );
		$share_pct  = ( (float) BXW_Settings::get( 'sell_tech_share_pct', '35' ) ) / 100;

		self::$ativando = true;
		try {
			BXW_Subscription::activate_user_subscription( $user, 0, self::DIAS, 0.0, $is_staging, $share_pct, 'business', 'pix_link' );
		} finally {
			self::$ativando = false;
		}

		BXW_Logger::write( 'trial_inicio', 'Teste grátis de 7 dias iniciado (Business).', [ 'user_id' => $user_id ], 'info' );
		do_action( 'ballx_watbot_trial_iniciado', $user_id, $fim );

		return true;
	}
	/* ===== FIM BLOCO 3 — COMEÇAR O TESTE ===== */


	/* ===== INÍCIO BLOCO 4 — PAGOU DURANTE O TESTE =====
	 * A ativação normal (com pedido) já soma os dias que faltam do teste.
	 * Aqui só tira o lojista da lista "em teste".
	 */
	public static function ao_ativar( $user_id, $order_id, $expires_at = '' ) {
		if ( 0 < (int) $order_id && self::em_teste( $user_id ) ) {
			update_user_meta( (int) $user_id, self::META_ESTADO, 'convertido' );
			BXW_Logger::write( 'trial_convertido', 'Teste grátis virou assinatura.', [ 'user_id' => (int) $user_id, 'order_id' => (int) $order_id ], 'info' );
		}
	}
	/* ===== FIM BLOCO 4 ===== */


	/* ===== INÍCIO BLOCO 5 — RELÓGIO (DE HORA EM HORA) ===== */
	public static function rodar() {
		$ids = get_users(
			[
				'meta_key'   => self::META_ESTADO, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value' => 'ativo',           // phpcs:ignore WordPress.DB.SlowDBQuery
				'fields'     => 'ID',
				'number'     => 100,
			]
		);

		$agora = time();
		foreach ( (array) $ids as $uid ) {
			$uid    = (int) $uid;
			$inicio = (int) get_user_meta( $uid, self::META_INICIO, true );
			$fim    = (int) get_user_meta( $uid, self::META_FIM, true );
			if ( 0 >= $inicio || 0 >= $fim ) {
				continue;
			}

			// O número de WhatsApp que ele conectou também fica marcado (não abre outro teste).
			$m = BXW_Portal::get_merchant_record( $uid );
			if ( is_array( $m ) && ! empty( $m['whatsapp_connected'] ) && ! empty( $m['display_phone'] ) ) {
				self::marcar_fone( (string) $m['display_phone'] );
			}

			if ( $agora >= $fim ) {
				self::encerrar( $uid, 'fim' );
				continue;
			}
			if ( $agora >= $inicio + ( self::AVISO2_DIAS * DAY_IN_SECONDS ) && '' === (string) get_user_meta( $uid, self::META_AVISO2, true ) ) {
				update_user_meta( $uid, self::META_AVISO2, (string) $agora );
				self::avisar( $uid, 2 );
				continue;
			}
			if ( $agora >= $inicio + ( self::AVISO1_DIAS * DAY_IN_SECONDS ) && '' === (string) get_user_meta( $uid, self::META_AVISO1, true ) ) {
				update_user_meta( $uid, self::META_AVISO1, (string) $agora );
				self::avisar( $uid, 1 );
			}
		}
	}

	/**
	 * Fim do teste: o bot para na hora (sem carência).
	 * @param string $motivo fim | admin
	 */
	public static function encerrar( $user_id, $motivo = 'fim' ) {
		$user_id = (int) $user_id;
		if ( ! self::em_teste( $user_id ) ) {
			return;
		}
		update_user_meta( $user_id, self::META_ESTADO, 'encerrado' );

		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		$row   = null;
		if ( '' !== $table ) {
			$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE wp_user_id = %d LIMIT 1', $table, $user_id ), ARRAY_A );
			$wpdb->update(
				$table,
				[
					'subscription_status'        => 'suspended',
					'status'                     => 'suspended',
					'subscription_expires_at'    => gmdate( 'Y-m-d H:i:s' ),
					'reminder_suspended_sent_at' => gmdate( 'Y-m-d H:i:s' ),
					'updated_at'                 => current_time( 'mysql' ),
				],
				[ 'wp_user_id' => $user_id ]
			);
		}

		if ( BXW_API_Client::is_configured() && is_array( $row ) && ! empty( $row['external_merchant_id'] ) ) {
			BXW_API_Client::update_merchant_status( (string) $row['external_merchant_id'], 'suspended' );
		}

		wp_cache_delete( 'bxw_merchant_user_' . $user_id, 'bxw' );
		wp_cache_delete( 'bxw_admin_overview', 'bxw' );

		BXW_Logger::write( 'trial_fim', 'Teste grátis encerrado (' . $motivo . ').', [ 'user_id' => $user_id ], 'info' );
		do_action( 'ballx_watbot_subscription_suspended', $user_id, 'trial_ended' );

		if ( 'fim' === $motivo ) {
			self::avisar( $user_id, 3 );
		}
	}
	/* ===== FIM BLOCO 5 — RELÓGIO ===== */


	/* ===== INÍCIO BLOCO 6 — AVISOS (WHATSAPP + E-MAIL) =====
	 * 1 = dia 5 · 2 = dia 7 (último dia) · 3 = acabou
	 * WhatsApp usa os modelos já aprovados na Meta (renovação / suspenso);
	 * o e-mail tem o texto próprio do teste.
	 */
	private static function avisar( $user_id, $qual ) {
		$user = get_userdata( (int) $user_id );
		if ( ! $user ) {
			return;
		}

		$nome  = $user->display_name ? (string) $user->display_name : (string) $user->user_login;
		$fim   = (int) get_user_meta( (int) $user_id, self::META_FIM, true );
		$data  = $fim > 0 ? wp_date( 'd/m/Y', $fim ) : wp_date( 'd/m/Y' );
		$link  = BXW_Portal::get_url( 'auto', (int) $user_id );
		$plano = 'WhatsApp Pro BALLX — teste grátis';

		// WhatsApp (modelos aprovados)
		if ( class_exists( 'BXW_WhatsApp_Sender' ) ) {
			BXW_WhatsApp_Sender::on_watbot_cobranca(
				(int) $user_id,
				3 === $qual ? 'suspended' : 'renewal_link',
				[
					'customer_name' => $nome,
					'plan_name'     => $plano,
					'expire_date'   => $data,
					'pay_url'       => $link,
				]
			);
		}

		// E-mail
		if ( '1' !== BXW_Settings::get( 'billing_reminders_enabled', '1' ) || ! is_email( $user->user_email ) ) {
			return;
		}
		if ( 1 === $qual ) {
			$assunto = 'Seu teste grátis acaba em ' . $data . ' — BALLX';
			$titulo  = 'Faltam poucos dias do seu teste';
			$texto   = "Olá {$nome}, seu teste grátis do WhatsApp Pro BALLX (Business completo) acaba em {$data}. Escolha o plano Pro ou Business para o seu bot continuar atendendo sem parar. O mês pago só começa depois do fim do teste.";
			$botao   = 'Escolher meu plano';
		} elseif ( 2 === $qual ) {
			$assunto = 'Último dia do seu teste grátis — BALLX';
			$titulo  = 'Hoje é o último dia';
			$texto   = "Olá {$nome}, hoje é o último dia do seu teste grátis. Se não assinar, o bot para amanhã. Assinando agora, o mês pago começa só depois do teste.";
			$botao   = 'Assinar agora';
		} else {
			$assunto = 'Seu teste grátis terminou — BALLX';
			$titulo  = 'O teste terminou';
			$texto   = "Olá {$nome}, seu teste grátis terminou e o bot foi pausado. Suas configurações continuam salvas: assine o Pro ou o Business e tudo volta a funcionar.";
			$botao   = 'Reativar meu bot';
		}

		$html = '<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#0b1220;font-family:Arial,sans-serif;color:#e5e7eb;">'
			. '<div style="max-width:560px;margin:0 auto;background:#111a2e;border:1px solid #f5b400;border-radius:12px;padding:28px;">'
			. '<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#f5b400;font-weight:700;margin-bottom:8px;">BALLX × WatBot</div>'
			. '<h1 style="margin:0 0 14px;font-size:22px;color:#ffffff;">' . esc_html( $titulo ) . '</h1>'
			. '<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#d1d5db;">' . esc_html( $texto ) . '</p>'
			. '<a href="' . esc_url( $link ) . '" style="display:inline-block;background:#f5b400;color:#0b1220;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;font-size:15px;">' . esc_html( $botao ) . '</a>'
			. '<p style="margin:28px 0 0;font-size:13px;color:#9ca3af;">Equipe BALLX</p>'
			. '</div></body></html>';

		wp_mail( $user->user_email, $assunto, $html, [ 'Content-Type: text/html; charset=UTF-8' ] );
	}
	/* ===== FIM BLOCO 6 — AVISOS ===== */


	/* ===== INÍCIO BLOCO 7 — TELAS DO PORTAL ===== */

	/** Antes de assinar: cartão "Testar 7 dias grátis". */
	public static function tela_paywall( $user_id ) {
		$user_id = (int) $user_id;
		$estado  = self::estado( $user_id );

		if ( 'encerrado' === $estado ) {
			echo '<div class="bxw-card" style="margin-bottom:14px;"><span class="bxw-pill">' . esc_html__( 'Teste grátis', 'ballx-watbot-connect' ) . '</span>'
				. '<p style="margin:10px 0 0;">' . esc_html__( 'Seu teste grátis terminou e o bot foi pausado. Suas configurações continuam salvas: escolha o Pro ou o Business abaixo e tudo volta a funcionar.', 'ballx-watbot-connect' ) . '</p></div>';
			return;
		}

		if ( true !== self::pode_testar( $user_id ) ) {
			return;
		}

		$acao = wp_nonce_url( admin_url( 'admin-post.php?action=bxw_trial_iniciar' ), 'bxw_trial_iniciar' );
		?>
		<div class="bxw-card" style="margin-bottom:14px;">
			<span class="bxw-pill"><?php echo esc_html__( 'Teste grátis • 7 dias', 'ballx-watbot-connect' ); ?></span>
			<h3><?php echo esc_html__( 'Teste o Business completo por 7 dias, sem pagar nada', 'ballx-watbot-connect' ); ?></h3>
			<p class="bxw-muted"><?php echo esc_html__( 'Veja tudo o que o bot faz na sua loja. No fim, você escolhe o Pro ou o Business. Se não assinar, o bot só para — nada é cobrado.', 'ballx-watbot-connect' ); ?></p>
			<div class="bxw-actions-row">
				<a href="<?php echo esc_url( $acao ); ?>" class="bxw-btn"><?php echo esc_html__( 'Testar 7 dias grátis', 'ballx-watbot-connect' ); ?></a>
			</div>
		</div>
		<?php
	}

	/** Durante o teste: faixa "faltam X dias" com os botões de assinar. */
	public static function tela_em_teste( $user_id, $subscribed ) {
		$user_id = (int) $user_id;
		if ( ! $subscribed || ! self::em_teste( $user_id ) ) {
			return;
		}

		$dias = self::dias_restantes( $user_id );
		$fim  = (int) get_user_meta( $user_id, self::META_FIM, true );
		?>
		<div class="bxw-subcard" style="margin:0 0 14px;border-color:rgba(245,180,0,0.6);">
			<p style="margin:0 0 10px;">
				<strong><?php echo esc_html( sprintf( _n( 'Teste grátis Business: falta %d dia', 'Teste grátis Business: faltam %d dias', $dias, 'ballx-watbot-connect' ), $dias ) ); ?></strong>
				<span class="bxw-muted"><?php echo esc_html( sprintf( __( '(até %s). Assinando agora, o mês pago começa depois do teste.', 'ballx-watbot-connect' ), wp_date( 'd/m/Y', $fim ) ) ); ?></span>
			</p>
			<div class="bxw-actions-row">
				<a href="<?php echo esc_url( BXW_Subscription::get_direct_checkout_url( 'plan', 0, 'pro', 'pix_link' ) ); ?>" class="bxw-btn bxw-btn-secondary bxw-mp-checkout" data-item-type="plan" data-plan-tier="pro"><?php echo esc_html__( 'Assinar Pro', 'ballx-watbot-connect' ); ?></a>
				<a href="<?php echo esc_url( BXW_Subscription::get_direct_checkout_url( 'plan', 0, 'business', 'pix_link' ) ); ?>" class="bxw-btn bxw-mp-checkout" data-item-type="plan" data-plan-tier="business"><?php echo esc_html__( 'Assinar Business', 'ballx-watbot-connect' ); ?></a>
			</div>
		</div>
		<?php
	}
	/* ===== FIM BLOCO 7 — TELAS DO PORTAL ===== */


	/* ===== INÍCIO BLOCO 8 — ADMIN: LISTA "EM TESTE" ===== */
	public static function tela_admin( $s ) {
		$ids = get_users(
			[
				'meta_key'   => self::META_ESTADO, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value' => 'ativo',           // phpcs:ignore WordPress.DB.SlowDBQuery
				'number'     => 100,
			]
		);
		$msg = isset( $_GET['bxw_trial'] ) ? sanitize_key( wp_unslash( $_GET['bxw_trial'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		?>
		<div class="bxw-admin-card">
			<h2><?php echo esc_html__( 'Em teste grátis (7 dias)', 'ballx-watbot-connect' ); ?></h2>
			<?php if ( 'encerrado' === $msg ) : ?>
				<div class="notice notice-success inline"><p><?php echo esc_html__( 'Teste encerrado.', 'ballx-watbot-connect' ); ?></p></div>
			<?php endif; ?>
			<?php if ( empty( $ids ) ) : ?>
				<p class="description"><?php echo esc_html__( 'Ninguém em teste agora.', 'ballx-watbot-connect' ); ?></p>
			<?php else : ?>
				<table class="widefat striped">
					<thead><tr><th>Lojista</th><th>E-mail</th><th>Começou</th><th>Termina</th><th>Faltam</th><th></th></tr></thead>
					<tbody>
					<?php foreach ( $ids as $u ) : ?>
						<?php
						$ini = (int) get_user_meta( $u->ID, self::META_INICIO, true );
						$fim = (int) get_user_meta( $u->ID, self::META_FIM, true );
						?>
						<tr>
							<td><strong><?php echo esc_html( $u->display_name ? $u->display_name : $u->user_login ); ?></strong></td>
							<td><?php echo esc_html( $u->user_email ); ?></td>
							<td><?php echo esc_html( $ini ? wp_date( 'd/m/Y H:i', $ini ) : '—' ); ?></td>
							<td><?php echo esc_html( $fim ? wp_date( 'd/m/Y H:i', $fim ) : '—' ); ?></td>
							<td><?php echo esc_html( self::dias_restantes( $u->ID ) . ' dia(s)' ); ?></td>
							<td>
								<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" onsubmit="return confirm('Encerrar o teste deste lojista? O bot para na hora.');">
									<input type="hidden" name="action" value="bxw_trial_encerrar" />
									<input type="hidden" name="user_id" value="<?php echo esc_attr( (string) $u->ID ); ?>" />
									<?php wp_nonce_field( 'bxw_trial_encerrar' ); ?>
									<button type="submit" class="button"><?php echo esc_html__( 'Encerrar teste', 'ballx-watbot-connect' ); ?></button>
								</form>
							</td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
			<?php endif; ?>
		</div>
		<?php
	}

	public static function handle_encerrar_admin() {
		if ( ! BXW_Admin::can_manage() || ! check_admin_referer( 'bxw_trial_encerrar' ) ) {
			wp_die( esc_html__( 'Unauthorized', 'ballx-watbot-connect' ), 403 );
		}
		$uid = isset( $_POST['user_id'] ) ? absint( $_POST['user_id'] ) : 0;
		if ( 0 < $uid ) {
			self::encerrar( $uid, 'admin' );
		}
		wp_safe_redirect( add_query_arg( [ 'page' => BXW_Admin::MENU_SLUG, 'bxw_trial' => 'encerrado' ], admin_url( 'admin.php' ) ) );
		exit;
	}
	/* ===== FIM BLOCO 8 — ADMIN ===== */
}