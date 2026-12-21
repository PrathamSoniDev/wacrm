<?php
/**
 * Shared utility helpers (phone normalization, HMAC verification, rate limit,
 * SQL table allowlist, safe IP extraction, formatting).
 * Origin: BALLX WatBot Connect v2.0.0; mirrors WatBot's X-WatBot-Signature scheme.
 * Security rule: Uses constant-time hash_equals() for all secrets and signatures,
 * sanitizes all server headers, and validates DB table names against an allowlist.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Utils {

	/* =====================================================================
	 * INÍCIO BLOCO 1 — TELEFONE, MOEDA E ALLOWLIST SQL (START BLOCK 1)
	 * ===================================================================== */
	public static function normalize_phone( $phone ) {
		if ( ! is_string( $phone ) && ! is_numeric( $phone ) ) {
			return '';
		}
		return (string) preg_replace( '/\D+/', '', (string) $phone );
	}

	/**
	 * Reads the logged-in user's verified billing/store phone (read-only).
	 * Never reads phone numbers from untrusted chat message text.
	 */
	public static function get_user_verified_phone( $user_id ) {
		$user_id = (int) $user_id;
		if ( 0 >= $user_id ) {
			return '';
		}

		$billing = get_user_meta( $user_id, 'billing_phone', true );
		$clean   = self::normalize_phone( $billing );
		if ( 8 <= strlen( $clean ) ) {
			return $clean;
		}

		if ( function_exists( 'dokan_get_store_info' ) ) {
			try {
				$info = dokan_get_store_info( $user_id );
				if ( is_array( $info ) && ! empty( $info['phone'] ) ) {
					$store_clean = self::normalize_phone( $info['phone'] );
					if ( 8 <= strlen( $store_clean ) ) {
						return $store_clean;
					}
				}
			} catch ( \Throwable $e ) {
				if ( class_exists( 'BXW_Logger' ) ) {
					BXW_Logger::write( 'dokan_phone_lookup_error', $e->getMessage(), [ 'user_id' => $user_id ], 'debug' );
				}
				return '';
			}
		}

		return '';
	}

	public static function format_brl( $amount ) {
		$num = is_numeric( $amount ) ? (float) $amount : 0.0;
		return 'R$ ' . number_format( $num, 2, ',', '.' );
	}

	public static function mask_secret( $value ) {
		$str = is_string( $value ) ? trim( $value ) : '';
		if ( '' === $str ) {
			return '';
		}
		$len = strlen( $str );
		if ( 6 >= $len ) {
			return str_repeat( '*', $len );
		}
		return substr( $str, 0, 3 ) . str_repeat( '*', min( 12, $len - 6 ) ) . substr( $str, -3 );
	}

	/**
	 * Validates a full table name against the plugin's strict table allowlist
	 * before passing it to $wpdb->prepare( '... %i ...', $table ).
	 */
	public static function allowed_table( $table_name ) {
		global $wpdb;
		$allowed = [
			$wpdb->prefix . 'bxw_merchants',
			$wpdb->prefix . 'bxw_webhook_events',
			$wpdb->prefix . 'bxw_payout_ledger',
			$wpdb->prefix . 'ballx_raffle_tickets',
			$wpdb->prefix . 'ballx_raffle_prizes',
			$wpdb->prefix . 'ballx_raffle_winners',
		];
		return in_array( (string) $table_name, $allowed, true ) ? (string) $table_name : '';
	}

	/**
	 * Validates admin tab slug against an explicit allowlist.
	 */
	public static function allowed_tab( $raw, array $tabs, $default = 'overview' ) {
		$slug = sanitize_key( (string) $raw );
		return array_key_exists( $slug, $tabs ) ? $slug : (string) $default;
	}
	/* ===== FIM BLOCO 1 — TELEFONE, MOEDA E ALLOWLIST SQL (END BLOCK 1) ===== */


	/* =====================================================================
	 * INÍCIO BLOCO 2 — SEGURANÇA HMAC E RATE LIMIT (START BLOCK 2)
	 * Matches WatBot's Stripe-style header: "t=<unix>,v1=<hex_hmac_sha256>".
	 * ===================================================================== */
	public static function verify_watbot_hmac( $raw_body, $signature_header, $secret, $tolerance_sec = 300 ) {
		if ( ! is_string( $secret ) || '' === trim( $secret ) ) {
			return false;
		}
		if ( ! is_string( $signature_header ) || '' === trim( $signature_header ) ) {
			return false;
		}

		$parts      = explode( ',', $signature_header );
		$timestamp  = null;
		$signatures = [];

		foreach ( $parts as $part ) {
			$kv = explode( '=', trim( $part ), 2 );
			if ( 2 !== count( $kv ) ) {
				continue;
			}
			$k = trim( $kv[0] );
			$v = trim( $kv[1] );
			if ( 't' === $k && ctype_digit( $v ) ) {
				$timestamp = (int) $v;
			} elseif ( 'v1' === $k && '' !== $v ) {
				$signatures[] = strtolower( $v );
			}
		}

		if ( null === $timestamp || empty( $signatures ) ) {
			return false;
		}

		if ( 0 < $tolerance_sec && abs( time() - $timestamp ) > $tolerance_sec ) {
			return false;
		}

		$signed_payload = $timestamp . '.' . (string) $raw_body;
		$expected       = strtolower( hash_hmac( 'sha256', $signed_payload, trim( $secret ) ) );

		foreach ( $signatures as $candidate ) {
			if ( hash_equals( $expected, $candidate ) ) {
				return true;
			}
		}

		return false;
	}

	public static function constant_time_equals( $presented, $expected ) {
		if ( ! is_string( $presented ) || ! is_string( $expected ) ) {
			return false;
		}
		$p = trim( $presented );
		$e = trim( $expected );
		if ( '' === $p || '' === $e ) {
			return false;
		}
		return hash_equals( $e, $p );
	}

	public static function client_ip() {
		$server_keys = [ 'HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'REMOTE_ADDR' ];
		foreach ( $server_keys as $key ) {
			if ( ! isset( $_SERVER[ $key ] ) || ! is_string( $_SERVER[ $key ] ) ) {
				continue;
			}
			$raw = sanitize_text_field( wp_unslash( $_SERVER[ $key ] ) );
			if ( '' === $raw ) {
				continue;
			}
			$first = trim( explode( ',', $raw )[0] );
			if ( false !== filter_var( $first, FILTER_VALIDATE_IP ) ) {
				return $first;
			}
		}
		return 'unknown';
	}

	public static function check_rate_limit( $bucket_key, $max_requests, $window_seconds = 60 ) {
		$key   = 'bxw_rl_' . md5( (string) $bucket_key );
		$count = (int) get_transient( $key );
		if ( $count >= (int) $max_requests ) {
			return false;
		}
		set_transient( $key, $count + 1, max( 1, (int) $window_seconds ) );
		return true;
	}

	/**
	 * Clears any stray PHP output buffers before returning strict JSON responses
	 * without using error suppression operators.
	 */
	public static function clean_output_buffers() {
		while ( 0 < ob_get_level() ) {
			if ( false === ob_end_clean() ) {
				break;
			}
		}
	}
	/* ===== FIM BLOCO 2 — SEGURANÇA HMAC E RATE LIMIT (END BLOCK 2) ===== */
}
