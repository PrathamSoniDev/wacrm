<?php
/**
 * Assistente BALLX floating webchat widget + resilient JSON proxy.
 * Replaces fragile third-party WordPress AI plugins with WatBot's Gemini RAG engine.
 * Fixes in v2.0.0:
 *   - Renders at wp_footer priority 10 (before footer scripts at priority 20)
 *   - Adds translate="no" / notranslate on "AI" badge and brand credit
 *   - Exposes ballx_watbot_show_assistant_widget filter for BALLX Menu da Conta
 *   - Uses explicit check_ajax_referer() and sanitized payload handling
 * Security rule: API key stays server-side; verified phone is read ONLY from the
 * logged-in WP user's profile (never trusted from browser payload).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Assistant_Widget {

	const NONCE_ACTION = 'bxw_assistant_chat';

	/* =====================================================================
	 * INÍCIO BLOCO 1 — INICIALIZAÇÃO (START BLOCK 1 — INIT)
	 * ===================================================================== */
	public static function init() {
		add_action( 'wp_enqueue_scripts', [ __CLASS__, 'enqueue_assets' ], 20 );
		// Priority 10 ensures #bxw-assistant-root is in the DOM before footer JS prints at priority 20.
		add_action( 'wp_footer', [ __CLASS__, 'render_widget' ], 10 );

		add_action( 'rest_api_init', [ __CLASS__, 'register_routes' ] );
		add_action( 'wp_ajax_bxw_assistant_chat', [ __CLASS__, 'handle_ajax_chat' ] );
		add_action( 'wp_ajax_nopriv_bxw_assistant_chat', [ __CLASS__, 'handle_ajax_chat' ] );
	}

	public static function is_enabled() {
		if ( is_admin() ) {
			return false;
		}
		$enabled = ( '1' === BXW_Settings::get( 'assistant_enabled', '1' ) );
		/**
		 * Allows BALLX Menu da Conta or page rules to show/hide the floating widget.
		 *
		 * @param bool $enabled Whether widget is enabled in settings.
		 * @param int  $user_id Current WordPress user ID (0 for visitors).
		 */
		return (bool) apply_filters( 'ballx_watbot_show_assistant_widget', $enabled, get_current_user_id() );
	}

	public static function enqueue_assets() {
		if ( ! self::is_enabled() ) {
			return;
		}

		wp_enqueue_style( 'bxw-tokens' );
		wp_enqueue_style( 'bxw-assistant' );
		wp_enqueue_script( 'bxw-assistant', '', [], BXW_VERSION, true );

		$product_id = 0;
		$vendor_id  = 0;
		if ( function_exists( 'is_product' ) && is_product() ) {
			$product_id = (int) get_the_ID();
			if ( $product_id > 0 ) {
				$vendor_id = (int) get_post_field( 'post_author', $product_id );
			}
		} elseif ( function_exists( 'dokan_is_store_page' ) && dokan_is_store_page() ) {
			$vendor_id = (int) get_query_var( 'author' );
		}

		$page_path = '';
		if ( isset( $GLOBALS['wp'] ) && is_object( $GLOBALS['wp'] ) && isset( $GLOBALS['wp']->request ) ) {
			$page_path = (string) $GLOBALS['wp']->request;
		}

		wp_localize_script(
			'bxw-assistant',
			'BXW_ASSISTANT_CFG',
			[
				'restUrl'        => esc_url_raw( rest_url( BXW_REST_NS . '/assistant/chat' ) ),
				'ajaxUrl'        => esc_url_raw( admin_url( 'admin-ajax.php' ) ),
				'nonce'          => wp_create_nonce( self::NONCE_ACTION ),
				// 7.0.3: crachá do próprio WordPress — sem ele, cliente LOGADO vira "visitante"
				// na API e o crachá acima não bate ("Sessão expirada").
				'restNonce'      => wp_create_nonce( 'wp_rest' ),
				'title'          => (string) BXW_Settings::get( 'assistant_title', 'Assistente BALLX' ),
				'subtitle'       => (string) BXW_Settings::get( 'assistant_subtitle', 'Suporte oficial em tempo real' ),
				'greeting'       => (string) BXW_Settings::get( 'assistant_greeting', '' ),
				'placeholder'    => (string) BXW_Settings::get( 'assistant_placeholder', 'Escreva sua dúvida...' ),
				'whatsappNumber' => self::handoff_number( $vendor_id ), // 7.0.3: loja da página ou número BALLX
				'showBranding'   => '1' === BXW_Settings::get( 'assistant_show_branding', '1' ),
				'brandingLabel'  => 'Powered by Sell Tech • WatBot',
				'brandingUrl'    => 'https://watbot.selltechindproductions.in/',
				'pageUrl'        => esc_url_raw( home_url( add_query_arg( [], $page_path ) ) ),
				'productId'      => $product_id,
				'vendorId'       => $vendor_id,
			]
		);
	}
	/* ===== FIM BLOCO 1 — INICIALIZAÇÃO (END BLOCK 1) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 2 — PROXY JSON LIMPO (START BLOCK 2 — CLEAN JSON PROXY)
	 * Supports BOTH REST API and admin-ajax fallback to survive security plugins.
	 * ===================================================================== */
	public static function register_routes() {
		register_rest_route(
			BXW_REST_NS,
			'/assistant/chat',
			[
				'methods'             => 'POST',
				'callback'            => [ __CLASS__, 'handle_rest_chat' ],
				'permission_callback' => '__return_true', // Nonce + rate limit enforced inside handler.
			]
		);
	}

	public static function handle_rest_chat( WP_REST_Request $request ) {
		$nonce = (string) $request->get_header( 'x-bxw-nonce' );
		if ( '' === $nonce || ! wp_verify_nonce( $nonce, self::NONCE_ACTION ) ) {
			return new WP_REST_Response( [ 'error' => __( 'Sessão expirada. Atualize a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			$body = [];
		}

		$result = self::process_message( $body );
		return new WP_REST_Response( $result['body'], $result['status'] );
	}

	public static function handle_ajax_chat() {
		BXW_Utils::clean_output_buffers();

		if ( false === check_ajax_referer( self::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json( [ 'error' => __( 'Sessão expirada. Atualize a página e tente novamente.', 'ballx-watbot-connect' ) ], 403 );
		}

		$raw_payload = isset( $_POST['payload'] ) ? sanitize_textarea_field( wp_unslash( $_POST['payload'] ) ) : '';
		$body        = '' !== $raw_payload ? json_decode( $raw_payload, true ) : [];
		if ( ! is_array( $body ) ) {
			$body = [];
		}

		$result = self::process_message( $body );
		wp_send_json( $result['body'], $result['status'] );
	}

	private static function process_message( $body ) {
		$ip = BXW_Utils::client_ip();
		if ( ! BXW_Utils::check_rate_limit( 'assistant_chat_' . $ip, 20, 60 ) ) {
			return [
				'status' => 429,
				'body'   => [ 'error' => __( 'Muitas mensagens em pouco tempo. Aguarde alguns segundos.', 'ballx-watbot-connect' ) ],
			];
		}

		$message    = isset( $body['message'] ) && is_string( $body['message'] )
			? trim( substr( sanitize_textarea_field( $body['message'] ), 0, 2000 ) )
			: '';
		$session_id = isset( $body['session_id'] ) && is_string( $body['session_id'] )
			? sanitize_text_field( substr( $body['session_id'], 0, 120 ) )
			: '';

		if ( '' === $message || '' === $session_id ) {
			return [
				'status' => 400,
				'body'   => [ 'error' => __( 'Digite uma mensagem para continuar.', 'ballx-watbot-connect' ) ],
			];
		}

		$merchant_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		if ( '' === $merchant_id ) {
			$merchant_id = 'ballx-store-main';
		}

		if ( ! BXW_API_Client::is_configured() ) {
			return [
				'status' => 503,
				'body'   => [ 'error' => __( 'O Assistente BALLX está sendo configurado. Tente novamente em breve.', 'ballx-watbot-connect' ) ],
			];
		}

		$history = [];
		if ( isset( $body['history'] ) && is_array( $body['history'] ) ) {
			foreach ( array_slice( $body['history'], -10 ) as $turn ) {
				if ( ! is_array( $turn ) ) {
					continue;
				}
				$raw_role = isset( $turn['role'] ) ? (string) $turn['role'] : '';
				$role     = 'assistant' === $raw_role ? 'assistant' : ( 'user' === $raw_role ? 'user' : '' );
				$content  = isset( $turn['content'] ) && is_string( $turn['content'] )
					? trim( substr( sanitize_textarea_field( $turn['content'] ), 0, 1200 ) )
					: '';
				if ( '' !== $role && '' !== $content ) {
					$history[] = [
						'role'    => $role,
						'content' => $content,
					];
				}
			}
		}

		// Security rule: attach verified identity ONLY for logged-in WordPress users.
		$visitor = [
			'page_url'   => isset( $body['page_url'] ) && is_string( $body['page_url'] ) ? esc_url_raw( $body['page_url'] ) : '',
			'product_id' => isset( $body['product_id'] ) ? (int) $body['product_id'] : 0,
			'vendor_id'  => isset( $body['vendor_id'] ) ? (int) $body['vendor_id'] : 0,
		];

		// ===== INÍCIO BLOCO BALLX 7.0.3 — ORIGEM DA VISITA (ANÚNCIO) =====
		// O navegador manda de onde a pessoa veio (utm_*, fbclid, gclid).
		// came_from_ad = true → a IA conduz para fechar a venda ou criar a conta.
		if ( isset( $body['origem'] ) && is_array( $body['origem'] ) ) {
			$origem = [];
			foreach ( [ 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'landing' ] as $k ) {
				if ( isset( $body['origem'][ $k ] ) && is_string( $body['origem'][ $k ] ) && '' !== $body['origem'][ $k ] ) {
					$origem[ $k ] = sanitize_text_field( substr( $body['origem'][ $k ], 0, 200 ) );
				}
			}
			$from_click = ! empty( $body['origem']['fbclid'] ) || ! empty( $body['origem']['gclid'] );
			if ( ! empty( $body['origem']['fbclid'] ) ) {
				$origem['click_from'] = 'meta';
			} elseif ( ! empty( $body['origem']['gclid'] ) ) {
				$origem['click_from'] = 'google';
			}
			if ( ! empty( $origem ) ) {
				$visitor['traffic_source'] = $origem;
				$visitor['came_from_ad']   = $from_click || isset( $origem['utm_source'] );
			}
		}
		// ===== FIM BLOCO BALLX 7.0.3 — ORIGEM DA VISITA =====
		if ( is_user_logged_in() ) {
			$user = wp_get_current_user();
			if ( $user && 0 < $user->ID ) {
				$visitor['name']  = sanitize_text_field( $user->display_name );
				$visitor['email'] = sanitize_email( $user->user_email );
				$verified_phone   = BXW_Utils::get_user_verified_phone( $user->ID );
				if ( '' !== $verified_phone ) {
					$visitor['verified_phone'] = $verified_phone;
				}
			}
		}

		$response = BXW_API_Client::send_webchat_message(
			[
				'merchant_id' => $merchant_id,
				'session_id'  => $session_id,
				'message'     => $message,
				'channel'     => 'ballx_web',
				'history'     => $history,
				'visitor'     => $visitor,
			]
		);

		if ( is_wp_error( $response ) ) {
			$data   = $response->get_error_data();
			$status = is_array( $data ) && ! empty( $data['status'] ) ? (int) $data['status'] : 502;
			return [
				'status' => ( 400 <= $status && 600 > $status ) ? $status : 502,
				'body'   => [
					'error' => __( 'Não foi possível responder agora. Tente novamente em instantes.', 'ballx-watbot-connect' ),
				],
			];
		}

		return [
			'status' => 200,
			'body'   => [
				'reply'                => (string) ( $response['reply'] ?? '' ),
				'handoff'              => ! empty( $response['handoff'] ),
				'whatsapp_handoff_url' => self::handoff_url( $response, (int) $visitor['vendor_id'] ), // 7.0.3: loja ou BALLX
				'handoff_store_name'   => ! empty( $response['handoff_store_name'] ) ? sanitize_text_field( (string) $response['handoff_store_name'] ) : null,
				'handoff_store_url'    => ! empty( $response['handoff_store_url'] ) ? esc_url_raw( (string) $response['handoff_store_url'] ) : null,
				'branding'             => $response['branding'] ?? null,
			],
		];
	}
	/* ===== FIM BLOCO 2 — PROXY JSON LIMPO (END BLOCK 2) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 3 — RENDERIZAÇÃO DO WIDGET (START BLOCK 3 — RENDER)
	 * Bottom-right floating launcher + isolated chat drawer.
	 * ===================================================================== */
	public static function render_widget() {
		if ( ! self::is_enabled() ) {
			return;
		}
		$title         = (string) BXW_Settings::get( 'assistant_title', 'Assistente BALLX' );
		$subtitle      = (string) BXW_Settings::get( 'assistant_subtitle', 'Suporte oficial em tempo real' );
		$placeholder   = (string) BXW_Settings::get( 'assistant_placeholder', 'Escreva sua dúvida...' );
		$show_branding = ( '1' === BXW_Settings::get( 'assistant_show_branding', '1' ) );
		$wa_number     = self::handoff_number( self::page_vendor_id() ); // 7.0.3: loja da página ou número BALLX
		$watbot_logo   = BXW_URL . 'assets/img/watbot-logo.png';
		$selltech_logo = BXW_URL . 'assets/img/selltech-logo.png';
		?>
		<div id="bxw-assistant-root" class="bxw-assistant-root" data-open="false">
			<div id="bxw-assistant-panel" class="bxw-assistant-panel" role="dialog" aria-label="<?php echo esc_attr( $title ); ?>" aria-hidden="true">
				<div class="bxw-assistant-header">
					<div class="bxw-assistant-header-main">
						<span class="bxw-assistant-avatar notranslate" translate="no" aria-hidden="true">
							<img src="<?php echo esc_url( $watbot_logo ); ?>" alt="WatBot" class="bxw-assistant-avatar-img" width="24" height="24" />
						</span>
						<div class="bxw-assistant-titles">
							<strong class="bxw-assistant-title"><?php echo esc_html( $title ); ?></strong>
							<span class="bxw-assistant-subtitle"><?php echo esc_html( $subtitle ); ?></span>
						</div>
					</div>
					<button type="button" id="bxw-assistant-close" class="bxw-assistant-icon-btn" aria-label="<?php echo esc_attr__( 'Fechar assistente', 'ballx-watbot-connect' ); ?>">
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
					</button>
				</div>

				<?php if ( $show_branding ) : ?>
					<div class="bxw-assistant-brandbar">
						<a href="https://watbot.selltechindproductions.in/" target="_blank" rel="noopener noreferrer" class="bxw-assistant-brandlink notranslate" translate="no">
							<img src="<?php echo esc_url( $selltech_logo ); ?>" alt="Sell Tech" class="bxw-brand-logo" width="18" height="18" />
							<span class="bxw-brand-text">Powered by <strong>Sell Tech</strong></span>
							<span class="bxw-brand-sep" aria-hidden="true">•</span>
							<img src="<?php echo esc_url( $watbot_logo ); ?>" alt="WatBot" class="bxw-brand-logo" width="18" height="18" />
							<strong class="bxw-brand-watbot">WatBot</strong>
						</a>
					</div>
				<?php endif; ?>

				<div id="bxw-assistant-messages" class="bxw-assistant-messages" aria-live="polite"></div>

				<?php if ( '' !== $wa_number ) : ?>
					<div class="bxw-assistant-wa-strip">
						<a href="<?php echo esc_url( 'https://wa.me/' . $wa_number ); ?>" target="_blank" rel="noopener noreferrer" class="bxw-assistant-wa-link">
							<?php echo esc_html__( 'Continuar no WhatsApp ↗', 'ballx-watbot-connect' ); ?>
						</a>
					</div>
				<?php endif; ?>

				<form id="bxw-assistant-form" class="bxw-assistant-form" autocomplete="off">
					<input
						id="bxw-assistant-input"
						type="text"
						class="bxw-assistant-input"
						maxlength="2000"
						placeholder="<?php echo esc_attr( $placeholder ); ?>"
						aria-label="<?php echo esc_attr( $placeholder ); ?>"
					/>
					<button type="submit" id="bxw-assistant-send" class="bxw-assistant-send" aria-label="<?php echo esc_attr__( 'Enviar mensagem', 'ballx-watbot-connect' ); ?>">
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
					</button>
				</form>
			</div>

			<button type="button" id="bxw-assistant-launcher" class="bxw-assistant-launcher" aria-expanded="false" aria-controls="bxw-assistant-panel" aria-label="<?php echo esc_attr( sprintf( __( 'Abrir %s', 'ballx-watbot-connect' ), $title ) ); ?>">
				<span class="bxw-launcher-badge notranslate" translate="no" aria-hidden="true">AI</span>
				<span class="bxw-launcher-text"><?php echo esc_html( $title ); ?></span>
			</button>
		</div>
		<?php
	}
	/* ===== FIM BLOCO 3 — RENDERIZAÇÃO DO WIDGET (END BLOCK 3) ===== */

	/* =====================================================================
	 * INÍCIO BLOCO 4 — WHATSAPP DINÂMICO (BALLX 7.0.3)
	 * Página de produto/loja → WhatsApp da LOJA (telefone do Dokan).
	 * Resto do site (ou loja sem telefone) → "WhatsApp de Suporte" (BALLX).
	 * ===================================================================== */

	/** Loja (vendedor) da página atual: produto → autor; página da loja → dono */
	public static function page_vendor_id() {
		$vendor_id = 0;
		if ( function_exists( 'is_product' ) && is_product() ) {
			$vendor_id = (int) get_post_field( 'post_author', (int) get_the_ID() );
		} elseif ( function_exists( 'dokan_is_store_page' ) && dokan_is_store_page() ) {
			$vendor_id = (int) get_query_var( 'author' );
			if ( 0 >= $vendor_id ) {
				$slug = (string) get_query_var( 'store' );
				$user = '' !== $slug ? get_user_by( 'slug', $slug ) : false;
				$vendor_id = $user ? (int) $user->ID : 0;
			}
		}
		return $vendor_id;
	}

	/** Número para o "Continuar no WhatsApp": loja primeiro, BALLX como reserva */
	public static function handoff_number( $vendor_id ) {
		$vendor_id = (int) $vendor_id;
		if ( 0 < $vendor_id && function_exists( 'dokan_get_store_info' ) ) {
			$info  = dokan_get_store_info( $vendor_id );
			$phone = is_array( $info ) ? BXW_Utils::normalize_phone( $info['phone'] ?? '' ) : '';
			if ( 10 <= strlen( $phone ) && 11 >= strlen( $phone ) ) {
				$phone = '55' . $phone; // número brasileiro sem o +55
			}
			if ( 12 <= strlen( $phone ) ) {
				return $phone;
			}
		}
		$ballx = BXW_Utils::normalize_phone( BXW_Settings::get( 'assistant_whatsapp_number', '' ) );
		return 12 <= strlen( $ballx ) ? $ballx : '';
	}

	/** Link de "falar com alguém": usa o nosso número; se não houver, mantém o da Sell Tech */
	private static function handoff_url( $response, $vendor_id ) {
		// 7.0.4: o botão "Continuar no WhatsApp" só aparece quando a IA REALMENTE
		// passa a conversa para um humano (handoff = true), e não em toda resposta.
		if ( empty( $response['handoff'] ) || empty( $response['whatsapp_handoff_url'] ) ) {
			return null;
		}
		$numero = self::handoff_number( $vendor_id );
		if ( '' === $numero ) {
			return esc_url_raw( (string) $response['whatsapp_handoff_url'] );
		}
		return esc_url_raw( 'https://wa.me/' . $numero . '?text=' . rawurlencode( 'Olá! Vim pelo Assistente BALLX.' ) );
	}
	/* ===== FIM BLOCO 4 — WHATSAPP DINÂMICO ===== */
}