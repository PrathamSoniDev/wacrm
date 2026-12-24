<?php
/**
 * Outbound REST API client for WatBot Partner API v1 (v3.0.0 full native surface).
 * Security rule: Reads X-Partner-Api-Key from Settings only, detects HTML 404/502
 * proxy errors explicitly, caches read-only GET responses via transients, and
 * never logs API keys, access tokens, or passwords.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_API_Client {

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
		foreach ( [ 'kb', 'usage', 'leads', 'analytics', 'analytics_1', 'analytics_7', 'analytics_30', 'analytics_90', 'wa', 'ai' ] as $p ) {
			delete_transient( self::cache_key( $p, $merchant_id ) );
		}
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
				$msg = __( 'Serviço temporariamente indisponível. Tente novamente em instantes ou avise o suporte.', 'ballx-watbot-connect' );
			} elseif ( $is_html ) {
				$msg = __( 'Não foi possível conectar ao servidor do WatBot agora. Tente novamente em instantes.', 'ballx-watbot-connect' );
			} elseif ( is_array( $decoded ) && ! empty( $decoded['error'] ) ) {
				$msg = (string) $decoded['error'];
			} else {
				$msg = __( 'Não foi possível completar sua solicitação agora. Tente novamente.', 'ballx-watbot-connect' );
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
				__( 'Não foi possível ler a resposta do servidor. Tente novamente em instantes.', 'ballx-watbot-connect' ),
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

	/* Health & Provisioning */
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

	public static function update_merchant_status( $merchant_id, $status ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/status',
			[ 'status' => sanitize_key( (string) $status ) ],
			'',
			15
		);
	}

	public static function grant_ai_credits( $merchant_id, $credits, $order_id, $pack_type = 'addon' ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/ai-credits',
			[
				'credits'   => (int) $credits,
				'order_id'  => (string) $order_id,
				'pack_type' => sanitize_key( (string) $pack_type ),
			],
			'credits-' . sanitize_key( (string) $order_id ),
			20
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

	/* Direct WhatsApp Cloud API (zero Facebook popup/dropdown!) */
	public static function get_whatsapp_status( $merchant_id, $force = false ) {
		$ck = $force ? '' : self::cache_key( 'wa', $merchant_id );
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/whatsapp', null, '', 12, $ck, 45 );
	}

	public static function connect_whatsapp_direct( $merchant_id, $phone_number_id, $waba_id, $access_token ) {
		$res = self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/whatsapp',
			[
				'phone_number_id' => trim( (string) $phone_number_id ),
				'waba_id'         => trim( (string) $waba_id ),
				'access_token'    => trim( (string) $access_token ),
			],
			'',
			25
		);
		if ( ! is_wp_error( $res ) ) {
			self::flush_merchant_caches( $merchant_id );
		}
		return $res;
	}

	public static function disconnect_whatsapp( $merchant_id ) {
		$res = self::request( 'DELETE', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/whatsapp', null, '', 15 );
		if ( ! is_wp_error( $res ) ) {
			self::flush_merchant_caches( $merchant_id );
		}
		return $res;
	}

	/* Analytics & Usage (v4 supports range=1|7|30|90) */
	public static function get_analytics( $merchant_id, $force = false, $range = 7 ) {
		$r  = in_array( (int) $range, [ 1, 7, 30, 90 ], true ) ? (int) $range : 7;
		$ck = $force ? '' : self::cache_key( 'analytics_' . $r, $merchant_id );
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/analytics?range=' . $r, null, '', 15, $ck, 30 );
	}

	public static function get_usage( $merchant_id, $force = false ) {
		$ck = $force ? '' : self::cache_key( 'usage', $merchant_id );
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/usage', null, '', 12, $ck, 60 );
	}

	/* Native Inbox Conversations (v4: status/search filter, PATCH status/assign/ai, template send, AI draft) */
	public static function get_conversations( $merchant_id, $limit = 30, $status = 'all', $search = '' ) {
		$path = '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/conversations?limit=' . (int) $limit;
		if ( '' !== $status && 'all' !== $status ) {
			$path .= '&status=' . rawurlencode( (string) $status );
		}
		if ( '' !== trim( (string) $search ) ) {
			$path .= '&search=' . rawurlencode( trim( (string) $search ) );
		}
		return self::request( 'GET', $path, null, '', 15 );
	}

	public static function get_conversation_messages( $merchant_id, $conversation_id, $limit = 50 ) {
		return self::request(
			'GET',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/conversations?conversation_id=' . rawurlencode( (string) $conversation_id ) . '&limit=' . (int) $limit,
			null,
			'',
			15
		);
	}

	public static function update_conversation( $merchant_id, $conversation_id, $fields ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/conversations/' . rawurlencode( (string) $conversation_id ),
			$fields,
			'',
			15
		);
	}

	public static function send_conversation_message( $merchant_id, $conversation_id, $text ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/conversations/' . rawurlencode( (string) $conversation_id ) . '/messages',
			[
				'message_type' => 'text',
				'text'         => (string) $text,
			],
			'',
			20
		);
	}

	public static function send_conversation_template( $merchant_id, $conversation_id, $template_name, $template_language = 'pt_BR', $template_params = [] ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/conversations/' . rawurlencode( (string) $conversation_id ) . '/messages',
			[
				'message_type'      => 'template',
				'template_name'     => (string) $template_name,
				'template_language' => (string) $template_language,
				'template_params'   => array_values( (array) $template_params ),
			],
			'',
			20
		);
	}

	public static function draft_conversation_reply( $merchant_id, $conversation_id ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/conversations/' . rawurlencode( (string) $conversation_id ) . '/draft',
			[],
			'',
			30
		);
	}

	/* CRM Contacts / Leads Full CRUD, Tags, Custom Fields & Export */
	public static function get_leads( $merchant_id, $search = '', $force = false, $tag_id = '' ) {
		$path = '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/leads?limit=50';
		if ( '' !== trim( (string) $search ) ) {
			$path .= '&search=' . rawurlencode( trim( (string) $search ) );
			$ck    = '';
		} elseif ( '' !== trim( (string) $tag_id ) ) {
			$path .= '&tag_id=' . rawurlencode( trim( (string) $tag_id ) );
			$ck    = '';
		} else {
			$ck = $force ? '' : self::cache_key( 'leads', $merchant_id );
		}
		return self::request( 'GET', $path, null, '', 15, $ck, 30 );
	}

	public static function create_lead( $merchant_id, $payload ) {
		$res = self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/leads',
			$payload,
			'',
			25
		);
		if ( ! is_wp_error( $res ) ) {
			delete_transient( self::cache_key( 'leads', $merchant_id ) );
		}
		return $res;
	}

	public static function update_lead( $merchant_id, $lead_id, $fields ) {
		$res = self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/leads/' . rawurlencode( (string) $lead_id ),
			$fields,
			'',
			15
		);
		if ( ! is_wp_error( $res ) ) {
			delete_transient( self::cache_key( 'leads', $merchant_id ) );
		}
		return $res;
	}

	public static function delete_lead( $merchant_id, $lead_id ) {
		$res = self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/leads/' . rawurlencode( (string) $lead_id ),
			null,
			'',
			15
		);
		if ( ! is_wp_error( $res ) ) {
			delete_transient( self::cache_key( 'leads', $merchant_id ) );
		}
		return $res;
	}

	public static function get_tags( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/tags', null, '', 12 );
	}

	public static function create_tag( $merchant_id, $name, $color = '#22c55e' ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/tags',
			[
				'name'  => (string) $name,
				'color' => (string) $color,
			],
			'',
			15
		);
	}

	public static function delete_tag( $merchant_id, $tag_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/tags?tag_id=' . rawurlencode( (string) $tag_id ),
			null,
			'',
			15
		);
	}

	public static function get_custom_fields( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/custom-fields', null, '', 12 );
	}

	public static function create_custom_field( $merchant_id, $field_name, $field_type = 'text', $field_options = null ) {
		$body = [
			'field_name' => (string) $field_name,
			'field_type' => (string) $field_type,
		];
		if ( null !== $field_options ) {
			$body['field_options'] = $field_options;
		}
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/custom-fields',
			$body,
			'',
			15
		);
	}

	public static function delete_custom_field( $merchant_id, $field_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/custom-fields?field_id=' . rawurlencode( (string) $field_id ),
			null,
			'',
			15
		);
	}

	public static function export_merchant_data( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/export', null, '', 25 );
	}

	/* Pipelines & Deals Full CRUD */
	public static function get_pipelines( $merchant_id, $pipeline_id = '' ) {
		$path = '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/pipelines';
		if ( '' !== trim( (string) $pipeline_id ) ) {
			$path .= '?pipeline_id=' . rawurlencode( trim( (string) $pipeline_id ) );
		}
		return self::request( 'GET', $path, null, '', 15 );
	}

	public static function create_pipeline( $merchant_id, $name ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/pipelines',
			[ 'name' => (string) $name ],
			'',
			15
		);
	}

	public static function update_pipeline( $merchant_id, $payload ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/pipelines',
			$payload,
			'',
			15
		);
	}

	public static function delete_pipeline( $merchant_id, $pipeline_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/pipelines?pipeline_id=' . rawurlencode( (string) $pipeline_id ),
			null,
			'',
			15
		);
	}

	public static function create_deal( $merchant_id, $payload ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/deals',
			$payload,
			'',
			15
		);
	}

	public static function update_deal( $merchant_id, $deal_id, $payload ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/deals/' . rawurlencode( (string) $deal_id ),
			$payload,
			'',
			15
		);
	}

	public static function delete_deal( $merchant_id, $deal_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/deals/' . rawurlencode( (string) $deal_id ),
			null,
			'',
			15
		);
	}

	/* Templates & Broadcasts Full CRUD */
	public static function get_templates( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/templates', null, '', 15 );
	}

	public static function sync_templates( $merchant_id ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/templates',
			[ 'action' => 'sync' ],
			'',
			30
		);
	}

	public static function create_template( $merchant_id, $payload ) {
		$payload['action'] = 'create';
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/templates',
			$payload,
			'',
			20
		);
	}

	public static function delete_template( $merchant_id, $template_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/templates?template_id=' . rawurlencode( (string) $template_id ),
			null,
			'',
			15
		);
	}

	public static function get_broadcasts( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/broadcasts', null, '', 15 );
	}

	public static function create_broadcast( $merchant_id, $payload ) {
		return self::request( 'POST', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/broadcasts', $payload, '', 30 );
	}

	public static function delete_broadcast( $merchant_id, $broadcast_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/broadcasts?broadcast_id=' . rawurlencode( (string) $broadcast_id ),
			null,
			'',
			15
		);
	}

	/* Automations Full CRUD */
	public static function get_automations( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/automations', null, '', 15 );
	}

	public static function create_automation( $merchant_id, $payload ) {
		return self::request( 'POST', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/automations', $payload, '', 20 );
	}

	public static function update_automation( $merchant_id, $payload ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/automations',
			$payload,
			'',
			15
		);
	}

	public static function toggle_automation( $merchant_id, $automation_id, $is_active ) {
		return self::update_automation(
			$merchant_id,
			[
				'automation_id' => (string) $automation_id,
				'is_active'     => (bool) $is_active,
			]
		);
	}

	public static function delete_automation( $merchant_id, $automation_id ) {
		return self::request(
			'DELETE',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/automations?automation_id=' . rawurlencode( (string) $automation_id ),
			null,
			'',
			15
		);
	}

	/* Workspace Settings */
	public static function get_workspace_settings( $merchant_id ) {
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/settings', null, '', 15 );
	}

	public static function update_workspace_settings( $merchant_id, $payload ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/settings',
			$payload,
			'',
			15
		);
	}

	/* AI Config & Webchat */
	public static function get_ai_config( $merchant_id, $force = false ) {
		$ck = $force ? '' : self::cache_key( 'ai', $merchant_id );
		return self::request( 'GET', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/ai-config', null, '', 12, $ck, 45 );
	}

	public static function update_ai_config( $merchant_id, $fields ) {
		$res = self::request( 'PATCH', '/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/ai-config', $fields, '', 15 );
		if ( ! is_wp_error( $res ) ) {
			delete_transient( self::cache_key( 'ai', $merchant_id ) );
		}
		return $res;
	}

	public static function send_webchat_message( $payload ) {
		return self::request( 'POST', '/api/partner/v1/webchat/messages', $payload, '', 25 );
	}

	/* Knowledge Base FAQ + PDF/Word Document Upload */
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

	public static function upload_knowledge_document( $merchant_id, $filename, $binary_content, $title = '' ) {
		$res = self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/knowledge/upload',
			[
				'filename'       => (string) $filename,
				'title'          => (string) $title,
				'content_base64' => base64_encode( $binary_content ),
			],
			'',
			60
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

	/* Universal send-by-phone hub (`ballx_whatsapp_enviar`) & billing template seeder (v6.0.0) */
	public static function send_whatsapp_by_phone( $merchant_id, $phone, $message = '', $template = '', $language = 'pt_BR', $params = [], $metadata = [] ) {
		$payload = [
			'phone'    => (string) $phone,
			'message'  => (string) $message,
			'language' => '' !== trim( (string) $language ) ? trim( (string) $language ) : 'pt_BR',
		];
		if ( '' !== trim( (string) $template ) ) {
			$payload['template'] = trim( (string) $template );
		}
		if ( is_array( $params ) && ! empty( $params ) ) {
			$payload['params'] = array_map( 'strval', array_values( $params ) );
		}
		if ( is_array( $metadata ) && ! empty( $metadata ) ) {
			$payload['metadata'] = $metadata;
		}
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/messages/send-by-phone',
			$payload,
			'',
			25
		);
	}

	public static function seed_ballx_billing_templates( $merchant_id ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/templates/seed-ballx',
			[],
			'',
			45
		);
	}

	/* Function 3 — External Merchant Website Chat Widget (v6.1.0, Business plan only) */
	public static function get_external_widget_config( $merchant_id ) {
		return self::request(
			'GET',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/external-widget',
			null,
			'',
			15
		);
	}

	public static function save_external_widget_config( $merchant_id, array $payload ) {
		return self::request(
			'PATCH',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/external-widget',
			$payload,
			'',
			20
		);
	}

	public static function rotate_external_widget_key( $merchant_id ) {
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/external-widget',
			[ 'action' => 'rotate_key' ],
			'',
			15
		);
	}

	public static function test_external_woo( $merchant_id, array $payload ) {
		$payload['action'] = 'test_woo';
		return self::request(
			'POST',
			'/api/partner/v1/merchants/' . rawurlencode( (string) $merchant_id ) . '/external-widget',
			$payload,
			'',
			20
		);
	}
}
