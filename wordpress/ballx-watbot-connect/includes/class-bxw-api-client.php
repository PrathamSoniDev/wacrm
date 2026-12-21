<?php
/**
 * Outbound REST API client for WatBot Partner API v1.
 * Origin: BALLX WatBot Connect v2.0.0.
 * Security rule: Reads X-Partner-Api-Key from Settings only, detects HTML 404/502
 * proxy errors explicitly, caches read-only GET responses via transients, and
 * never logs API keys or passwords.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_API_Client {

	/* =====================================================================
	 * INÍCIO BLOCO 1 — REQUISIÇÃO BASE E CACHE (START BLOCK 1 — HTTP CORE)
	 * ===================================================================== */
	public static function is_configured() {
		$base = trim( (string) BXW_Settings::get( 'api_base_url', '' ) );
		$key  = trim( (string) BXW_Settings::get( 'partner_api_key', '' ) );
		return '' !== $base && '' !== $key;
	}

	private static function cache_key( $prefix, $identifier ) {
		return 'bxw_api_' . sanitize_key( (string) $prefix ) . '_' . md5( (string) $identifier );
	}

	public static function flush_knowledge_cache( $merchant_id ) {
		delete_transient( self::cache_key( 'kb', $merchant_id ) );
	}

	public static function flush_merchant_caches( $merchant_id ) {
		delete_transient( self::cache_key( 'kb', $merchant_id ) );
		delete_transient( self::cache_key( 'usage', $merchant_id ) );
		delete_transient( self::cache_key( 'leads', $merchant_id ) );
	}

	public static function request( $method, $path, $body = null, $idempotency_key = '', $timeout = 20, $cache_key = '', $cache_ttl = 0 ) {
		$http_method = strtoupper( (string) $method );

		if ( 'GET' === $http_method && '' !== $cache_key && 0 < (int) $cache_ttl ) {
			$cached = get_transient( $cache_key );
			if ( false !== $cached && is_array( $cached ) ) {
				return $cached;
			}
		}

		$base = rtrim( trim( (string) BXW_Settings::get( 'api_base_url', '' ) ), '/' );
		$key  = trim( (string) BXW_Settings::get( 'partner_api_key', '' ) );

		if ( '' === $base || '' === $key ) {
			return new WP_Error(
				'bxw_not_configured',
				__( 'WatBot API URL or Partner API Key is not configured in BALLX WatBot settings.', 'ballx-watbot-connect' )
			);
		}

		$url     = $base . '/' . ltrim( (string) $path, '/' );
		$headers = [
			'X-Partner-Api-Key' => $key,
			'Accept'            => 'application/json',
		];

		$args = [
			'method'  => $http_method,
			'headers' => $headers,
			'timeout' => max( 5, (int) $timeout ),
		];

		if ( '' !== $idempotency_key ) {
			$args['headers']['Idempotency-Key'] = sanitize_text_field( $idempotency_key );
		}

		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json; charset=utf-8';
			$args['body']                    = wp_json_encode( $body );
		}

		BXW_Logger::write(
			'api_request',
			$http_method . ' ' . $path,
			[ 'idempotency_key' => $idempotency_key ],
			'debug'
		);

		$response = wp_remote_request( $url, $args );

		if ( is_wp_error( $response ) ) {
			BXW_Logger::write( 'api_error', $http_method . ' ' . $path . ' — ' . $response->get_error_message(), [], 'error' );
			return $response;
		}

		$status       = (int) wp_remote_retrieve_response_code( $response );
		$raw          = (string) wp_remote_retrieve_body( $response );
		$content_type = strtolower( (string) wp_remote_retrieve_header( $response, 'content-type' ) );
		$is_html      = ( false !== strpos( $content_type, 'text/html' ) ) || ( 0 === strpos( ltrim( $raw ), '<!DOCTYPE html' ) ) || ( 0 === strpos( ltrim( $raw ), '<html' ) );
		$decoded      = $is_html ? null : json_decode( $raw, true );

		if ( 200 > $status || 300 <= $status ) {
			if ( $is_html && 404 === $status ) {
				$msg = __( 'Endpoint não encontrado na API WatBot (HTTP 404 HTML). Confirme se a versão mais recente da API foi publicada em produção e se a URL está correta.', 'ballx-watbot-connect' );
			} elseif ( $is_html ) {
				/* translators: %d: HTTP status code */
				$msg = sprintf( __( 'Resposta HTML inesperada da API WatBot (HTTP %d). Verifique proxy, deploy ou URL.', 'ballx-watbot-connect' ), $status );
			} elseif ( is_array( $decoded ) && ! empty( $decoded['error'] ) ) {
				$msg = (string) $decoded['error'];
			} else {
				$msg = 'HTTP ' . $status;
			}

			BXW_Logger::write(
				'api_http_error',
				$http_method . ' ' . $path . ' -> ' . $status,
				[
					'error'   => $msg,
					'is_html' => $is_html,
				],
				'warning'
			);

			return new WP_Error(
				'bxw_api_error',
				$msg,
				[
					'status'  => $status,
					'is_html' => $is_html,
					'body'    => $decoded,
				]
			);
		}

		if ( $is_html ) {
			return new WP_Error(
				'bxw_invalid_json',
				__( 'A API WatBot retornou HTML em vez de JSON. Verifique a URL configurada.', 'ballx-watbot-connect' ),
				[
					'status'  => $status,
					'is_html' => true,
				]
			);
		}

		$result = is_array( $decoded ) ? $decoded : [];

		if ( 'GET' === $http_method && '' !== $cache_key && 0 < (int) $cache_ttl ) {
			set_transient( $cache_key, $result, (int) $cache_ttl );
		}

		return $result;
	}
	/* ===== FIM BLOCO 1 — REQUISIÇÃO BASE E CACHE (END BLOCK 1) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 2 — SAÚDE E MÉTODOS DE PARCERIA (START BLOCK 2)
	 * ===================================================================== */
	public static function health_check( $merchant_id = '' ) {
		$path = '/api/partner/v1/health';
		if ( '' !== trim( (string) $merchant_id ) ) {
			$path .= '?merchant_id=' . rawurlencode( trim( (string) $merchant_id ) );
		}
		return self::request( 'GET', $path, null, '', 12 );
	}

	public static function connect_merchant( $payload, $idempotency_key = '' ) {
		return self::request( 'POST', '/api/partner/v1/connect', $payload, $idempotency_key, 25 );
	}

	public static function provision_merchant( $payload, $idempotency_key = '' ) {
		return self::request( 'POST', '/api/partner/v1/merchants', $payload, $idempotency_key, 25 );
	}

	public static function create_sso_link( $merchant_id, $redirect_path = '/dashboard' ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/sso',
			[ 'redirect_path' => (string) $redirect_path ],
			'',
			15
		);
	}

	public static function create_embedded_signup_link( $merchant_id, $return_url = '', $coexistence_default = true ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/embedded-signup',
			[
				'return_url'          => (string) $return_url,
				'coexistence_default' => (bool) $coexistence_default,
			],
			'',
			15
		);
	}

	public static function get_usage( $merchant_id, $force_refresh = false ) {
		$ck = $force_refresh ? '' : self::cache_key( 'usage', $merchant_id );
		return self::request(
			'GET',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/usage',
			null,
			'',
			12,
			$ck,
			60
		);
	}

	public static function get_leads( $merchant_id, $force_refresh = false ) {
		$ck = $force_refresh ? '' : self::cache_key( 'leads', $merchant_id );
		return self::request(
			'GET',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/leads',
			null,
			'',
			12,
			$ck,
			60
		);
	}

	public static function send_webchat_message( $payload ) {
		return self::request( 'POST', '/api/partner/v1/webchat/messages', $payload, '', 25 );
	}
	/* ===== FIM BLOCO 2 — SAÚDE E MÉTODOS DE PARCERIA (END BLOCK 2) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 3 — BASE DE CONHECIMENTO / FAQ (START BLOCK 3 — KB)
	 * Syncs WordPress Admin FAQ entries directly with WatBot Gemini RAG.
	 * ===================================================================== */
	public static function list_knowledge( $merchant_id, $force_refresh = false ) {
		$ck = $force_refresh ? '' : self::cache_key( 'kb', $merchant_id );
		return self::request(
			'GET',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/knowledge',
			null,
			'',
			12,
			$ck,
			90
		);
	}

	public static function create_knowledge( $merchant_id, $title, $content, $idempotency_key = '' ) {
		$res = self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/knowledge',
			[
				'title'   => (string) $title,
				'content' => (string) $content,
			],
			$idempotency_key,
			25
		);
		if ( ! is_wp_error( $res ) ) {
			self::flush_knowledge_cache( $merchant_id );
		}
		return $res;
	}

	public static function update_knowledge( $merchant_id, $doc_id, $fields ) {
		$res = self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/knowledge/' . rawurlencode( (string) $doc_id ),
			$fields,
			'',
			25
		);
		if ( ! is_wp_error( $res ) ) {
			self::flush_knowledge_cache( $merchant_id );
		}
		return $res;
	}

	public static function delete_knowledge( $merchant_id, $doc_id ) {
		$res = self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/knowledge/' . rawurlencode( (string) $doc_id ),
			null,
			'',
			15
		);
		if ( ! is_wp_error( $res ) ) {
			self::flush_knowledge_cache( $merchant_id );
		}
		return $res;
	}
	/* ===== FIM BLOCO 3 — BASE DE CONHECIMENTO / FAQ (END BLOCK 3) ===== */
}
