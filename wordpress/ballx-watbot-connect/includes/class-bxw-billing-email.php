<?php
/**
 * WatBot Billing Email Listener (isolated mirror of BALLX_Socio\Socio_Email).
 * Listens to `ballx_watbot_cobranca( $user_id, $type, $data )`, applies sender
 * headers strictly during its own wp_mail() call, and guards against duplicates.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Billing_Email {

	private static $sending_bxw = false;

	public static function init() {
		add_action( 'ballx_watbot_cobranca', [ __CLASS__, 'handle_cobranca' ], 10, 3 );
	}

	public static function filter_from_email( $original ) {
		if ( self::$sending_bxw ) {
			$addr = sanitize_email( (string) BXW_Settings::get( 'email_from_address', 'notificacao@ballx.store' ) );
			return '' !== $addr ? $addr : $original;
		}
		return $original;
	}

	public static function filter_from_name( $original ) {
		if ( self::$sending_bxw ) {
			$name = sanitize_text_field( (string) BXW_Settings::get( 'email_from_name', 'BALLX WatBot' ) );
			return '' !== $name ? $name : $original;
		}
		return $original;
	}

	public static function handle_cobranca( $user_id, $type, $data = [] ) {
		if ( '1' !== BXW_Settings::get( 'billing_reminders_enabled', '1' ) ) {
			return false;
		}

		$user_id = absint( $user_id );
		$type    = sanitize_key( (string) $type );
		$data    = is_array( $data ) ? $data : [];

		$user = 0 < $user_id ? get_userdata( $user_id ) : false;
		if ( ! $user || ! is_email( $user->user_email ) ) {
			return false;
		}

		$dedupe_key = 'bxw_mail_' . $user_id . '_' . $type;
		if ( get_transient( $dedupe_key ) ) {
			return false;
		}

		$copy = self::build_email_copy( $type, $data );
		if ( null === $copy ) {
			return false;
		}

		$html = self::render_html( $copy['heading'], $copy['body'], $copy['cta_label'], $copy['cta_url'] );

		set_transient( $dedupe_key, 1, 12 * HOUR_IN_SECONDS );

		$sent    = false;
		$headers = [ 'Content-Type: text/html; charset=UTF-8' ];
		self::$sending_bxw = true;
		add_filter( 'wp_mail_from', [ __CLASS__, 'filter_from_email' ], 999999 );
		add_filter( 'wp_mail_from_name', [ __CLASS__, 'filter_from_name' ], 999999 );
		try {
			$sent = (bool) wp_mail( $user->user_email, $copy['subject'], $html, $headers );
		} finally {
			self::$sending_bxw = false;
			remove_filter( 'wp_mail_from', [ __CLASS__, 'filter_from_email' ], 999999 );
			remove_filter( 'wp_mail_from_name', [ __CLASS__, 'filter_from_name' ], 999999 );
		}

		BXW_Logger::write(
			'billing_email',
			$sent ? 'E-mail de cobrança enviado.' : 'Falha ao enviar e-mail de cobrança.',
			[
				'user_id' => $user_id,
				'type'    => $type,
			],
			$sent ? 'info' : 'warning'
		);

		return $sent;
	}

	public static function build_email_copy( $type, array $data ) {
		$name = sanitize_text_field( (string) ( $data['customer_name'] ?? 'Cliente' ) );
		$plan = sanitize_text_field( (string) ( $data['plan_name'] ?? 'WhatsApp Pro BALLX' ) );
		$date = sanitize_text_field( (string) ( $data['expire_date'] ?? '' ) );
		$url  = esc_url_raw( (string) ( $data['pay_url'] ?? home_url( '/minha-conta/whatsapp-pro/' ) ) );

		switch ( $type ) {
			case 'warning':
				return [
					'subject'   => 'Seu plano vence em breve — BALLX',
					'heading'   => 'Renovação automática próxima',
					'body'      => "Olá {$name}, seu plano {$plan} vence em {$date}. A cobrança será realizada automaticamente no cartão cadastrado.",
					'cta_label' => 'Ver assinatura',
					'cta_url'   => $url,
				];
			case 'renewal_link':
				return [
					'subject'   => 'Sua renovação está disponível — BALLX',
					'heading'   => 'Hora de renovar seu WhatsApp Pro',
					'body'      => "Olá {$name}, a renovação do seu plano {$plan} já está disponível (vencimento em {$date}). Clique no botão abaixo para ir direto ao pagamento.",
					'cta_label' => 'Pagar renovação agora',
					'cta_url'   => $url,
				];
			case 'overdue':
				return [
					'subject'   => 'Seu plano venceu — BALLX',
					'heading'   => 'Pagamento pendente',
					'body'      => "Olá {$name}, seu plano {$plan} venceu em {$date}. Regularize pelo link abaixo para manter seu atendimento e automações ativos.",
					'cta_label' => 'Regularizar pagamento',
					'cta_url'   => $url,
				];
			case 'suspended':
				return [
					'subject'   => 'Assinatura pausada — BALLX',
					'heading'   => 'Seu acesso foi pausado',
					'body'      => "Olá {$name}, seu plano {$plan} venceu em {$date} e foi pausado temporariamente após o prazo de tolerância. Seus dados continuam salvos — reative quando quiser.",
					'cta_label' => 'Reativar agora',
					'cta_url'   => $url,
				];
			case 'reactivation':
				return [
					'subject'   => 'Quer reativar seu plano? — BALLX',
					'heading'   => 'Sentimos sua falta!',
					'body'      => "Olá {$name}, seu plano {$plan} está vencido desde {$date}. Se quiser voltar a vender e atender no automático, clique abaixo.",
					'cta_label' => 'Reativar meu plano',
					'cta_url'   => $url,
				];
			case 'canceled':
				return [
					'subject'   => 'Assinatura cancelada — BALLX',
					'heading'   => 'Plano cancelado',
					'body'      => "Olá {$name}, seu plano {$plan} foi cancelado em {$date}. Se quiser voltar, basta assinar novamente pelo botão abaixo.",
					'cta_label' => 'Assinar novamente',
					'cta_url'   => $url,
				];
			case 'confirmed':
				return [
					'subject'   => 'Pagamento confirmado — BALLX',
					'heading'   => 'Tudo certo com sua assinatura!',
					'body'      => "Olá {$name}, o pagamento do seu plano {$plan} foi confirmado. Próximo vencimento: {$date}.",
					'cta_label' => 'Abrir meu painel',
					'cta_url'   => $url,
				];
			default:
				return null;
		}
	}

	private static function render_html( $heading, $body, $cta_label, $cta_url ) {
		return '<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#0b1220;font-family:Arial,sans-serif;color:#e5e7eb;">'
			. '<div style="max-width:560px;margin:0 auto;background:#111a2e;border:1px solid #f5b400;border-radius:12px;padding:28px;">'
			. '<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#f5b400;font-weight:700;margin-bottom:8px;">BALLX × WatBot</div>'
			. '<h1 style="margin:0 0 14px;font-size:22px;color:#ffffff;">' . esc_html( $heading ) . '</h1>'
			. '<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#d1d5db;">' . esc_html( $body ) . '</p>'
			. '<a href="' . esc_url( $cta_url ) . '" style="display:inline-block;background:#f5b400;color:#0b1220;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;font-size:15px;">' . esc_html( $cta_label ) . '</a>'
			. '<p style="margin:28px 0 0;font-size:13px;color:#9ca3af;">Equipe BALLX</p>'
			. '</div></body></html>';
	}
}
