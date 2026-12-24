<?php
/**
 * Universal WhatsApp Sender Hub (`ballx_whatsapp_enviar`, priority 10, 3 args).
 *
 * Delivers billing & lifecycle reminders for BOTH:
 *   1. WatBot Connect subscriptions (`ballx_watbot_cobranca` -> `ballx_whatsapp_enviar`)
 *   2. BALLX Sócio 3.8.1 club memberships (`origem === 'ballx_socio'`)
 *
 * Routing rule (per Thiago Report 1 p. 6):
 *   - For `ballx_socio` with `vendor_id > 0`: if that club has an active WhatsApp Pro
 *     subscription AND a connected number, sends from the club's workspace.
 *   - Otherwise, sends from BALLX's central workspace (`assistant_merchant_id`).
 *
 * Template rule (Meta 24h window):
 *   - Passes `message`, `template`, `language` (`pt_BR`), and `params` (`{{1}}..{{4}}`)
 *     to WatBot Cloud `POST /api/partner/v1/merchants/{id}/messages/send-by-phone`.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_WhatsApp_Sender {

	const TEMPLATE_MAP = [
		'warning'      => 'ballx_cobranca_aviso',
		'renewal_link' => 'ballx_cobranca_renovacao',
		'overdue'      => 'ballx_cobranca_vencido',
		'suspended'    => 'ballx_cobranca_vencido',
		'reactivation' => 'ballx_cobranca_reativacao',
		'canceled'     => 'ballx_cobranca_cancelado',
		'cancelled'    => 'ballx_cobranca_cancelado',
		'confirmed'    => 'ballx_cobranca_confirmada',
	];

	public static function init() {
		// Exact hooks contract (priority 10, 3 arguments).
		add_action( 'ballx_whatsapp_enviar', [ __CLASS__, 'handle_send' ], 10, 3 );
		add_action( 'ballx_watbot_cobranca', [ __CLASS__, 'on_watbot_cobranca' ], 10, 3 );
	}

	/**
	 * Listens to WatBot Connect's own billing notices, builds the approved
	 * Portuguese message + Meta template context, and fires `ballx_whatsapp_enviar`.
	 */
	public static function on_watbot_cobranca( $user_id, $type, $data = [] ) {
		if ( '1' !== BXW_Settings::get( 'billing_whatsapp_enabled', '1' ) ) {
			return false;
		}

		$user_id = absint( $user_id );
		$type    = sanitize_key( (string) $type );
		$data    = is_array( $data ) ? $data : [];

		$phone = BXW_Utils::get_user_verified_phone( $user_id );
		if ( 8 > strlen( $phone ) ) {
			BXW_Logger::write( 'wa_cobranca_skip', 'Usuário sem telefone válido para WhatsApp.', [ 'user_id' => $user_id, 'type' => $type ], 'debug' );
			return false;
		}

		$dedupe_key = 'bxw_wa_sent_' . $user_id . '_' . $type;
		if ( get_transient( $dedupe_key ) ) {
			return false;
		}

		$template = self::TEMPLATE_MAP[ $type ] ?? '';
		if ( '' === $template ) {
			return false;
		}

		$name    = sanitize_text_field( (string) ( $data['customer_name'] ?? 'Cliente' ) );
		$plan    = sanitize_text_field( (string) ( $data['plan_name'] ?? 'WhatsApp Pro BALLX' ) );
		$date    = sanitize_text_field( (string) ( $data['expire_date'] ?? gmdate( 'd/m/Y' ) ) );
		$pay_url = esc_url_raw( (string) ( $data['pay_url'] ?? home_url( '/minha-conta/whatsapp-pro/' ) ) );

		$message = self::build_message_text( $type, $name, $plan, $date, $pay_url );
		$context = [
			'origem'    => 'ballx_watbot',
			'tipo'      => $type,
			'user_id'   => $user_id,
			'vendor_id' => 0,
			'plan_id'   => 0,
			'pay_url'   => $pay_url,
			'template'  => $template,
			'language'  => 'pt_BR',
			'params'    => [ $name, $plan, $date, $pay_url ],
		];

		set_transient( $dedupe_key, 1, 12 * HOUR_IN_SECONDS );
		do_action( 'ballx_whatsapp_enviar', $phone, $message, $context );
		return true;
	}

	/**
	 * Universal listener for `do_action( 'ballx_whatsapp_enviar', $phone, $message, $context )`.
	 */
	public static function handle_send( $phone, $message, $context = [] ) {
		$clean_phone = BXW_Utils::normalize_phone( (string) $phone );
		if ( 8 > strlen( $clean_phone ) ) {
			BXW_Logger::write( 'wa_enviar_invalid_phone', 'Telefone inválido em ballx_whatsapp_enviar.', [ 'phone' => $clean_phone ], 'warning' );
			return false;
		}

		if ( ! BXW_API_Client::is_configured() ) {
			BXW_Logger::write( 'wa_enviar_unconfigured', 'WatBot API não configurada.', [], 'warning' );
			return false;
		}

		$ctx      = is_array( $context ) ? $context : [];
		$template = isset( $ctx['template'] ) ? sanitize_text_field( (string) $ctx['template'] ) : '';
		$language = ! empty( $ctx['language'] ) ? sanitize_text_field( (string) $ctx['language'] ) : 'pt_BR';
		$params   = isset( $ctx['params'] ) && is_array( $ctx['params'] )
			? array_map( 'strval', array_values( $ctx['params'] ) )
			: [];

		$merchant_id = self::resolve_target_merchant_id( $ctx );
		$res         = BXW_API_Client::send_whatsapp_by_phone(
			$merchant_id,
			$clean_phone,
			(string) $message,
			$template,
			$language,
			$params,
			$ctx
		);

		if ( is_wp_error( $res ) ) {
			BXW_Logger::write(
				'wa_enviar_error',
				$res->get_error_message(),
				[
					'merchant_id' => $merchant_id,
					'origem'      => (string) ( $ctx['origem'] ?? '' ),
					'tipo'        => (string) ( $ctx['tipo'] ?? '' ),
					'template'    => $template,
				],
				'warning'
			);
			return false;
		}

		BXW_Logger::write(
			'wa_enviar_ok',
			'Mensagem WhatsApp enviada via ' . (string) ( $res['sent_via'] ?? 'unknown' ),
			[
				'merchant_id' => $merchant_id,
				'origem'      => (string) ( $ctx['origem'] ?? '' ),
				'tipo'        => (string) ( $ctx['tipo'] ?? '' ),
				'sent_via'    => (string) ( $res['sent_via'] ?? '' ),
			],
			'info'
		);
		return true;
	}

	/**
	 * Routes `ballx_socio` messages to the club's connected WhatsApp Pro workspace
	 * when active; falls back to BALLX's central number (`assistant_merchant_id`).
	 */
	public static function resolve_target_merchant_id( array $context ) {
		$default_id = trim( (string) BXW_Settings::get( 'assistant_merchant_id', 'ballx-store-main' ) );
		if ( '' === $default_id ) {
			$default_id = 'ballx-store-main';
		}

		$vendor_id = isset( $context['vendor_id'] ) ? absint( $context['vendor_id'] ) : 0;
		$origem    = isset( $context['origem'] ) ? sanitize_key( (string) $context['origem'] ) : '';

		if ( 'ballx_socio' === $origem && 0 < $vendor_id ) {
			global $wpdb;
			$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
			if ( '' !== $table ) {
				$row = $wpdb->get_row(
					$wpdb->prepare(
						'SELECT external_merchant_id, subscription_status, whatsapp_connected FROM %i WHERE wp_user_id = %d LIMIT 1',
						$table,
						$vendor_id
					),
					ARRAY_A
				);
				if ( is_array( $row ) &&
					in_array( (string) ( $row['subscription_status'] ?? '' ), [ 'active', 'grace' ], true ) &&
					1 === (int) ( $row['whatsapp_connected'] ?? 0 ) &&
					! empty( $row['external_merchant_id'] ) ) {
					return (string) $row['external_merchant_id'];
				}
			}
		}

		return $default_id;
	}

	private static function build_message_text( $type, $name, $plan, $date, $pay_url ) {
		switch ( $type ) {
			case 'warning':
				return "Olá {$name}, seu plano {$plan} vence em {$date}. Para manter seus benefícios, a renovação pode ser feita por este link: {$pay_url}\nEquipe BALLX";
			case 'renewal_link':
				return "Olá {$name}, a renovação do seu plano {$plan} já está disponível. Vencimento: {$date}. O link abre direto no pagamento: {$pay_url}\nEquipe BALLX";
			case 'overdue':
			case 'suspended':
				return "Olá {$name}, seu plano {$plan} venceu em {$date}. Para regularizar, é só pagar por este link: {$pay_url}\nEquipe BALLX";
			case 'reactivation':
				return "Olá {$name}, seu plano {$plan} está vencido desde {$date}. Se quiser reativar, o pagamento pode ser feito aqui: {$pay_url}\nEquipe BALLX";
			case 'canceled':
			case 'cancelled':
				return "Olá {$name}, seu plano {$plan} foi cancelado em {$date}. Para assinar de novo, acesse: {$pay_url}\nEquipe BALLX";
			case 'confirmed':
				return "Olá {$name}, o pagamento do seu plano {$plan} foi confirmado. Próximo vencimento: {$date}. Detalhes da sua assinatura: {$pay_url}\nEquipe BALLX";
			default:
				return "Olá {$name}, temos uma atualização sobre o seu plano {$plan} ({$date}): {$pay_url}\nEquipe BALLX";
		}
	}
}
