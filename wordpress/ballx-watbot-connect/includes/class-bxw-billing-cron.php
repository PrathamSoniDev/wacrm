<?php
/**
 * WatBot Subscription Billing Cron (mirror of BALLX_Socio\Socio_Cron).
 * Designed to run cleanly under BALLX's 5-minute server cron AND WP-Cron fallback:
 *   - Deterministic ORDER BY subscription_expires_at ASC LIMIT 50 to drain backlogs safely.
 *   - 5 days before expiry: fires 'warning' (card_auto) or 'renewal_link' (pix_link).
 *   - On expiry day: attempts BXW_Autopay for card_auto; enters 'grace' + fires 'overdue'.
 *   - During grace: retries card_auto up to 3x (24h apart) before suspension.
 *   - After grace ends: suspends merchant locally + WatBot Cloud, fires
 *     `ballx_watbot_subscription_suspended( $user_id, $reason )` AND `ballx_watbot_cobranca(..., 'suspended', ...)`.
 *   - 15 days after suspension: fires one-time 'reactivation' reminder.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Billing_Cron {

	const BATCH_LIMIT     = 50;
	const WARN_DAYS_AHEAD = 5;
	const REACTIVATE_DAYS = 15;
	const MAX_AUTO_RETRY  = 3;

	public static function init() {
		add_action( 'ballx_watbot_cron_tick', [ __CLASS__, 'run' ] );
	}

	public static function run() {
		global $wpdb;
		$table = BXW_Utils::allowed_table( BXW_Activator::merchants_table() );
		if ( '' === $table ) {
			return;
		}

		$now_ts         = time();
		$grace_days     = max( 1, (int) BXW_Settings::get( 'grace_days', '5' ) );
		$warn_cut_sql   = gmdate( 'Y-m-d H:i:s', $now_ts + ( self::WARN_DAYS_AHEAD * DAY_IN_SECONDS ) );
		$react_cut_sql  = gmdate( 'Y-m-d H:i:s', $now_ts - ( self::REACTIVATE_DAYS * DAY_IN_SECONDS ) );
		$reminders_on   = ( '1' === BXW_Settings::get( 'billing_reminders_enabled', '1' ) );
		$cache_dirty    = false;

		// 1. Active & Grace merchants expiring within 5 days or already past due
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare(
				'SELECT * FROM %i WHERE subscription_status IN (%s, %s) AND subscription_expires_at IS NOT NULL AND subscription_expires_at <= %s ORDER BY subscription_expires_at ASC LIMIT %d',
				$table,
				'active',
				'grace',
				$warn_cut_sql,
				self::BATCH_LIMIT
			),
			ARRAY_A
		);

		foreach ( $rows as $row ) {
			$row_id   = (int) $row['id'];
			$user_id  = (int) $row['wp_user_id'];
			$exp_str  = (string) $row['subscription_expires_at'];
			$exp_ts   = strtotime( $exp_str );
			if ( ! $exp_ts || 0 >= $user_id ) {
				continue;
			}
			// ===== INÍCIO BALLX 7.1.0 — QUEM ESTÁ EM TESTE GRÁTIS É CUIDADO PELO BXW_Trial =====
			if ( class_exists( 'BXW_Trial' ) && BXW_Trial::em_teste( $user_id ) ) {
				continue;
			}
			// ===== FIM BALLX 7.1.0 =====

			$exp_date = gmdate( 'Y-m-d', $exp_ts );
			$status   = (string) $row['subscription_status'];
			$mode     = (string) ( $row['billing_mode'] ?? 'pix_link' );
			$grace_end = $exp_ts + ( $grace_days * DAY_IN_SECONDS );

			// Stage A: 5 days before expiry (still active, not yet expired)
			if ( 'active' === $status && $exp_ts > $now_ts ) {
				if ( $reminders_on && (string) ( $row['reminder_5d_sent_for'] ?? '' ) !== $exp_date ) {
					$type = ( 'card_auto' === $mode ) ? 'warning' : 'renewal_link';
					$data = self::build_payload( $row, $type );
					$wpdb->update(
						$table,
						[
							'reminder_5d_sent_for' => $exp_date,
							'updated_at'           => current_time( 'mysql' ),
						],
						[ 'id' => $row_id ]
					);
					do_action( 'ballx_watbot_cobranca', $user_id, $type, $data );
					$cache_dirty = true;
				}
				continue;
			}

			// Stage B: Expired, still inside grace window
			if ( $exp_ts <= $now_ts && $now_ts < $grace_end ) {
				$retry_count = (int) ( $row['autopay_retry_count'] ?? 0 );
				$last_try_ts = ! empty( $row['autopay_last_attempt_at'] ) ? strtotime( (string) $row['autopay_last_attempt_at'] ) : 0;
				$can_retry   = ( 'card_auto' === $mode ) && $retry_count < self::MAX_AUTO_RETRY && ( $now_ts - $last_try_ts ) >= DAY_IN_SECONDS;

				if ( $can_retry ) {
					$wpdb->update(
						$table,
						[
							'autopay_retry_count'     => $retry_count + 1,
							'autopay_last_attempt_at' => gmdate( 'Y-m-d H:i:s', $now_ts ),
							'updated_at'              => current_time( 'mysql' ),
						],
						[ 'id' => $row_id ]
					);
					$charge_result = BXW_Autopay::process_recurring_payment( $user_id );
					if ( 'approved' === $charge_result ) {
						wp_cache_delete( 'bxw_merchant_user_' . $user_id, 'bxw' );
						$cache_dirty = true;
						continue;
					}
					if ( 'pending' === $charge_result || 'in_process' === $charge_result ) {
						$cache_dirty = true;
						continue;
					}
				}

				if ( 'active' === $status ) {
					$wpdb->update(
						$table,
						[
							'subscription_status' => 'grace',
							'updated_at'          => current_time( 'mysql' ),
						],
						[ 'id' => $row_id ]
					);
					wp_cache_delete( 'bxw_merchant_user_' . $user_id, 'bxw' );
					$cache_dirty = true;
				}

				if ( $reminders_on && (string) ( $row['reminder_overdue_sent_for'] ?? '' ) !== $exp_date ) {
					$wpdb->update(
						$table,
						[
							'reminder_overdue_sent_for' => $exp_date,
							'updated_at'                => current_time( 'mysql' ),
						],
						[ 'id' => $row_id ]
					);
					do_action( 'ballx_watbot_cobranca', $user_id, 'overdue', self::build_payload( $row, 'overdue' ) );
					$cache_dirty = true;
				}
				continue;
			}

			// Stage C: Grace period ended -> suspend locally + WatBot Cloud
			if ( $now_ts >= $grace_end ) {
				$now_sql = gmdate( 'Y-m-d H:i:s', $now_ts );
				$wpdb->update(
					$table,
					[
						'subscription_status'        => 'suspended',
						'status'                     => 'suspended',
						'reminder_suspended_sent_at' => $now_sql,
						'updated_at'                 => current_time( 'mysql' ),
					],
					[ 'id' => $row_id ]
				);

				if ( BXW_API_Client::is_configured() && ! empty( $row['external_merchant_id'] ) ) {
					BXW_API_Client::update_merchant_status( (string) $row['external_merchant_id'], 'suspended' );
				}

				wp_cache_delete( 'bxw_merchant_user_' . $user_id, 'bxw' );
				$cache_dirty = true;

				do_action( 'ballx_watbot_subscription_suspended', $user_id, 'payment_overdue' );
				if ( $reminders_on ) {
					do_action( 'ballx_watbot_cobranca', $user_id, 'suspended', self::build_payload( $row, 'suspended' ) );
				}
			}
		}

		// 2. Suspended merchants eligible for one-time 15-day reactivation reminder
		if ( $reminders_on ) {
			$suspended = (array) $wpdb->get_results(
				$wpdb->prepare(
					'SELECT * FROM %i WHERE subscription_status = %s AND reminder_suspended_sent_at IS NOT NULL AND reminder_suspended_sent_at <= %s AND reminder_reactivation_sent_at IS NULL ORDER BY reminder_suspended_sent_at ASC LIMIT %d',
					$table,
					'suspended',
					$react_cut_sql,
					self::BATCH_LIMIT
				),
				ARRAY_A
			);

			foreach ( $suspended as $row ) {
				$user_id = (int) $row['wp_user_id'];
				if ( 0 >= $user_id ) {
					continue;
				}
				$wpdb->update(
					$table,
					[
						'reminder_reactivation_sent_at' => gmdate( 'Y-m-d H:i:s', $now_ts ),
						'updated_at'                    => current_time( 'mysql' ),
					],
					[ 'id' => (int) $row['id'] ]
				);
				do_action( 'ballx_watbot_cobranca', $user_id, 'reactivation', self::build_payload( $row, 'reactivation' ) );
				$cache_dirty = true;
			}
		}

		if ( $cache_dirty ) {
			wp_cache_delete( 'bxw_admin_overview', 'bxw' );
		}
	}

	public static function build_payload( array $row, $type ) {
		$user_id = (int) ( $row['wp_user_id'] ?? 0 );
		$user    = 0 < $user_id ? get_userdata( $user_id ) : false;
		$plan    = (string) ( $row['plan'] ?? 'founders' );
		$tier    = BXW_Subscription::resolve_tier_from_plan( $plan );
		$mode    = (string) ( $row['billing_mode'] ?? 'pix_link' );
		$exp_str = (string) ( $row['subscription_expires_at'] ?? '' );
		$exp_ts  = '' !== $exp_str ? strtotime( $exp_str ) : 0;

		$pay_url = BXW_Subscription::get_signed_renewal_url( $user_id, $tier, $mode );
		if ( 'confirmed' === $type ) {
			$pay_url = BXW_Portal::get_url( 'auto', $user_id );
		}

		return [
			'customer_name' => $user && $user->display_name ? (string) $user->display_name : (string) ( $row['business_name'] ?? 'Cliente' ),
			'plan_name'     => BXW_Subscription::get_plan_label( $plan ),
			'expire_date'   => $exp_ts > 0 ? gmdate( 'd/m/Y', $exp_ts ) : gmdate( 'd/m/Y' ),
			'pay_url'       => $pay_url,
			'product_url'   => $pay_url,
			'billing_mode'  => $mode,
			'plan_tier'     => $tier,
			'plan_slug'     => $plan,
			'amount_brl'    => BXW_Subscription::get_renewal_price_for_merchant( $row ),
		];
	}
}