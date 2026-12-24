<?php
/**
 * BALLX WatBot Connect v6.0.0 — Automated Contract Test Suite.
 *
 * Tests every single requirement from Thiago's Staging Test Report,
 * Multi-Store Sales Bot Functions 1 & 2, 5-slot Business Pilot,
 * Universal `ballx_whatsapp_enviar` Hub, Hooks Contract, and Dokan Router.
 */

define( 'ABSPATH', __DIR__ . '/ballx-watbot-connect/' );
define( 'DAY_IN_SECONDS', 86400 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'BXW_VERSION', '6.0.0' );
define( 'BXW_FILE', __DIR__ . '/ballx-watbot-connect/ballx-watbot-connect.php' );
define( 'BXW_PATH', __DIR__ . '/ballx-watbot-connect/' );
define( 'BXW_URL', 'https://teste.ballx.store/wp-content/plugins/ballx-watbot-connect/' );
define( 'BXW_REST_NS', 'ballx-watbot/v1' );

// Minimal WordPress mock state
$GLOBALS['mock_options']      = [];
$GLOBALS['mock_posts']        = [];
$GLOBALS['mock_post_meta']    = [];
$GLOBALS['mock_user_meta']    = [];
$GLOBALS['mock_transients']   = [];
$GLOBALS['mock_cache']        = [];
$GLOBALS['mock_actions']      = [];
$GLOBALS['mock_filters']      = [];
$GLOBALS['mock_fired']        = [];
$GLOBALS['mock_mail']         = [];
$GLOBALS['mock_next_pid']     = 1000;
$GLOBALS['mock_current_user'] = 0;
$GLOBALS['mock_users']        = [
	2   => (object) [ 'ID' => 2, 'user_email' => 'thiago@ballx.store', 'display_name' => 'Thiago Henrique', 'user_login' => 'thiago' ],
	77  => (object) [ 'ID' => 77, 'user_email' => 'clube@ballx.store', 'display_name' => 'Clube 77', 'user_login' => 'clube77' ],
	101 => (object) [ 'ID' => 101, 'user_email' => 'merchant@ballx.store', 'display_name' => 'Loja Teste', 'user_login' => 'lojateste' ],
	202 => (object) [ 'ID' => 202, 'user_email' => 'buyer2@ballx.store', 'display_name' => 'Loja 202', 'user_login' => 'loja202' ],
];
$GLOBALS['mock_orders']       = [];
$GLOBALS['mock_api_calls']    = [];
$GLOBALS['mock_http_handler'] = null;

function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $k ) ); }
function sanitize_title( $t ) { return trim( preg_replace( '/[^a-z0-9]+/', '-', strtolower( (string) $t ) ), '-' ); }
function sanitize_text_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function sanitize_textarea_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function sanitize_email( $e ) { return filter_var( trim( (string) $e ), FILTER_VALIDATE_EMAIL ) ? trim( (string) $e ) : ''; }
function sanitize_user( $u, $strict = false ) { return preg_replace( '/[^a-z0-9._-]/i', '', (string) $u ); }
function esc_url_raw( $u ) { return (string) $u; }
function esc_html( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' ); }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES, 'UTF-8' ); }
function esc_url( $s ) { return (string) $s; }
function __( $t, $d = '' ) { return $t; }
function is_email( $e ) { return (bool) filter_var( $e, FILTER_VALIDATE_EMAIL ); }
function absint( $v ) { return abs( (int) $v ); }
function wp_unslash( $v ) { return $v; }
function wp_json_encode( $v ) { return json_encode( $v ); }
function wp_salt( $scheme = 'auth' ) { return 'test-salt-' . $scheme; }
function current_time( $type ) { return gmdate( 'Y-m-d H:i:s' ); }
function home_url( $p = '/' ) { return 'https://teste.ballx.store' . $p; }
function rest_url( $p = '' ) { return 'https://teste.ballx.store/wp-json/' . ltrim( $p, '/' ); }
function get_bloginfo( $k = 'name' ) { return 'BALLX Store'; }
function add_query_arg( $args, $url = '' ) {
	if ( is_string( $args ) ) {
		return $url . ( strpos( $url, '?' ) === false ? '?' : '&' ) . $args;
	}
	return $url . ( strpos( $url, '?' ) === false ? '?' : '&' ) . http_build_query( $args );
}

function get_option( $k, $default = false ) { return array_key_exists( $k, $GLOBALS['mock_options'] ) ? $GLOBALS['mock_options'][ $k ] : $default; }
function update_option( $k, $v ) { $GLOBALS['mock_options'][ $k ] = $v; return true; }
function get_transient( $k ) { return $GLOBALS['mock_transients'][ $k ] ?? false; }
function set_transient( $k, $v, $ttl = 0 ) { $GLOBALS['mock_transients'][ $k ] = $v; return true; }
function delete_transient( $k ) { unset( $GLOBALS['mock_transients'][ $k ] ); return true; }
function wp_cache_get( $k, $g = '' ) { return $GLOBALS['mock_cache'][ "$g:$k" ] ?? false; }
function wp_cache_set( $k, $v, $g = '', $ttl = 0 ) { $GLOBALS['mock_cache'][ "$g:$k" ] = $v; return true; }
function wp_cache_delete( $k, $g = '' ) { unset( $GLOBALS['mock_cache'][ "$g:$k" ] ); return true; }

function get_post( $id ) { return $GLOBALS['mock_posts'][ (int) $id ] ?? null; }
function get_post_type( $id ) { return isset( $GLOBALS['mock_posts'][ (int) $id ] ) ? $GLOBALS['mock_posts'][ (int) $id ]->post_type : false; }
function get_post_status( $id ) { return isset( $GLOBALS['mock_posts'][ (int) $id ] ) ? $GLOBALS['mock_posts'][ (int) $id ]->post_status : false; }
function get_post_field( $field, $id ) { return $GLOBALS['mock_posts'][ (int) $id ]->$field ?? 0; }
function get_the_title( $id ) { return $GLOBALS['mock_posts'][ (int) $id ]->post_title ?? ''; }
function wp_update_post( $arr ) {
	$id = (int) $arr['ID'];
	if ( isset( $GLOBALS['mock_posts'][ $id ] ) ) {
		foreach ( $arr as $k => $v ) {
			if ( 'ID' !== $k ) {
				$GLOBALS['mock_posts'][ $id ]->$k = $v;
			}
		}
	}
	return $id;
}
function get_post_meta( $id, $key = '', $single = false ) {
	if ( '' === $key ) {
		return $GLOBALS['mock_post_meta'][ (int) $id ] ?? [];
	}
	$val = $GLOBALS['mock_post_meta'][ (int) $id ][ $key ] ?? '';
	return $single ? $val : [ $val ];
}
function update_post_meta( $id, $key, $val ) { $GLOBALS['mock_post_meta'][ (int) $id ][ $key ] = $val; return true; }
function delete_post_meta( $id, $key ) { unset( $GLOBALS['mock_post_meta'][ (int) $id ][ $key ] ); return true; }

function get_user_meta( $uid, $key, $single = false ) { return $GLOBALS['mock_user_meta'][ (int) $uid ][ $key ] ?? ''; }
function update_user_meta( $uid, $key, $val ) { $GLOBALS['mock_user_meta'][ (int) $uid ][ $key ] = $val; return true; }
function delete_user_meta( $uid, $key ) { unset( $GLOBALS['mock_user_meta'][ (int) $uid ][ $key ] ); return true; }
function get_userdata( $uid ) { return $GLOBALS['mock_users'][ (int) $uid ] ?? false; }
function get_current_user_id() { return $GLOBALS['mock_current_user']; }
function is_user_logged_in() { return $GLOBALS['mock_current_user'] > 0; }
function current_user_can( $cap ) { return false; }

function add_action( $hook, $cb, $prio = 10, $args = 1 ) { $GLOBALS['mock_actions'][ $hook ][ $prio ][] = [ $cb, $args ]; }
function add_filter( $hook, $cb, $prio = 10, $args = 1 ) { $GLOBALS['mock_filters'][ $hook ][ $prio ][] = [ $cb, $args ]; }
function remove_filter( $hook, $cb, $prio = 10 ) {
	if ( empty( $GLOBALS['mock_filters'][ $hook ][ $prio ] ) ) {
		return false;
	}
	$GLOBALS['mock_filters'][ $hook ][ $prio ] = array_values(
		array_filter(
			$GLOBALS['mock_filters'][ $hook ][ $prio ],
			fn( $entry ) => $entry[0] !== $cb
		)
	);
	return true;
}
function do_action( $hook, ...$args ) {
	$GLOBALS['mock_fired'][] = [ 'hook' => $hook, 'args' => $args ];
	if ( empty( $GLOBALS['mock_actions'][ $hook ] ) ) {
		return;
	}
	ksort( $GLOBALS['mock_actions'][ $hook ] );
	foreach ( $GLOBALS['mock_actions'][ $hook ] as $group ) {
		foreach ( $group as $entry ) {
			call_user_func_array( $entry[0], array_slice( $args, 0, $entry[1] ) );
		}
	}
}
function apply_filters( $hook, $value, ...$args ) {
	if ( empty( $GLOBALS['mock_filters'][ $hook ] ) ) {
		return $value;
	}
	ksort( $GLOBALS['mock_filters'][ $hook ] );
	foreach ( $GLOBALS['mock_filters'][ $hook ] as $group ) {
		foreach ( $group as $entry ) {
			$all   = array_merge( [ $value ], $args );
			$value = call_user_func_array( $entry[0], array_slice( $all, 0, $entry[1] ) );
		}
	}
	return $value;
}
function wp_mail( $to, $subj, $body, $headers = [] ) {
	$from = apply_filters( 'wp_mail_from', 'default@ballx.store' );
	$name = apply_filters( 'wp_mail_from_name', 'Default' );
	$GLOBALS['mock_mail'][] = compact( 'to', 'subj', 'body', 'from', 'name' );
	return true;
}
function wp_remote_request( $url, $args ) {
	$GLOBALS['mock_api_calls'][] = [ 'url' => $url, 'args' => $args ];
	if ( is_callable( $GLOBALS['mock_http_handler'] ) ) {
		return call_user_func( $GLOBALS['mock_http_handler'], $url, $args );
	}
	return [ 'response' => [ 'code' => 200 ], 'headers' => [ 'content-type' => 'application/json' ], 'body' => json_encode( [ 'ok' => true, 'sent_via' => 'template', 'merchant' => [ 'account_id' => 'acct-test' ] ] ) ];
}
function wp_remote_retrieve_response_code( $r ) { return $r['response']['code'] ?? 200; }
function wp_remote_retrieve_body( $r ) { return $r['body'] ?? ''; }
function wp_remote_retrieve_header( $r, $h ) { return $r['headers'][ strtolower( $h ) ] ?? ''; }
function is_wp_error( $x ) { return $x instanceof WP_Error; }
function dokan_get_store_url( $uid ) { return 'https://teste.ballx.store/loja/' . $uid . '/'; }
function dokan_get_store_info( $uid ) { return [ 'store_name' => 'Loja ' . $uid, 'phone' => '55119888800' . str_pad( (string) $uid, 2, '0', STR_PAD_LEFT ) ]; }
function dokan_get_seller_id_by_order( $oid ) { return $GLOBALS['mock_orders'][ (int) $oid ]->seller_id ?? 0; }
function dokan_get_navigation_url( $slug ) { return 'https://teste.ballx.store/painel-do-vendedor/' . $slug . '/'; }
function wc_get_account_endpoint_url( $slug ) { return 'https://teste.ballx.store/minha-conta/' . $slug . '/'; }
function wc_get_order( $oid ) { return $GLOBALS['mock_orders'][ (int) $oid ] ?? null; }
function wc_get_orders( $args = [] ) { return array_values( $GLOBALS['mock_orders'] ); }
function wc_get_order_status_name( $st ) { return ucfirst( $st ); }
function wc_get_product( $pid ) {
	if ( ! isset( $GLOBALS['mock_posts'][ (int) $pid ] ) ) {
		return null;
	}
	$p     = new WC_Product_Simple();
	$p->id = (int) $pid;
	return $p;
}

class WP_Error {
	public $code;
	public $message;
	public $data;
	public function __construct( $code = '', $message = '', $data = null ) { $this->code = $code; $this->message = $message; $this->data = $data; }
	public function get_error_message() { return $this->message; }
	public function get_error_data() { return $this->data; }
}
class WP_User {
	public $ID;
	public $user_email;
	public $display_name;
	public $user_login;
	public function __construct( $id, $email, $name, $login ) {
		$this->ID           = $id;
		$this->user_email   = $email;
		$this->display_name = $name;
		$this->user_login   = $login;
	}
}
class WP_REST_Request {
	public $params  = [];
	public $headers = [];
	public function get_param( $k ) { return $this->params[ $k ] ?? null; }
	public function set_param( $k, $v ) { $this->params[ $k ] = $v; }
	public function get_header( $k ) { return $this->headers[ strtolower( $k ) ] ?? ''; }
}
class WP_REST_Response {
	public $data;
	public $status;
	public function __construct( $data, $status = 200 ) { $this->data = $data; $this->status = $status; }
}
class WC_Product_Simple {
	public $id = 0;
	public $name = '';
	public function set_name( $n ) { $this->name = $n; }
	public function set_catalog_visibility( $v ) {}
	public function set_description( $d ) {}
	public function set_status( $s ) {}
	public function set_virtual( $v ) {}
	public function set_manage_stock( $v ) {}
	public function set_stock_status( $v ) {}
	public function set_sold_individually( $v ) {}
	public function set_regular_price( $p ) {}
	public function set_price( $p ) {}
	public function save() {
		if ( 0 === $this->id ) {
			$this->id = $GLOBALS['mock_next_pid']++;
			$GLOBALS['mock_posts'][ $this->id ] = (object) [
				'ID'          => $this->id,
				'post_type'   => 'product',
				'post_status' => 'publish',
				'post_author' => 0,
				'post_title'  => $this->name,
			];
		}
		return $this->id;
	}
}
class MockOrder {
	public $id;
	public $seller_id;
	public $phone;
	public $status;
	public function __construct( $id, $seller_id, $phone, $status = 'processing' ) {
		$this->id        = $id;
		$this->seller_id = $seller_id;
		$this->phone     = $phone;
		$this->status    = $status;
	}
	public function get_id() { return $this->id; }
	public function get_order_number() { return (string) $this->id; }
	public function get_billing_phone() { return $this->phone; }
	public function get_status() { return $this->status; }
	public function get_total() { return '150.00'; }
	public function get_currency() { return 'BRL'; }
	public function get_meta( $k, $single = true ) { return ''; }
	public function get_date_created() { return null; }
}
class MockWPDB {
	public $prefix   = 'wp_';
	public $postmeta = 'wp_postmeta';
	public $tables   = [
		'wp_bxw_merchants'     => [],
		'wp_bxw_payout_ledger' => [],
	];
	private $next_id = 1;
	public function esc_like( $s ) { return $s; }
	public function prepare( $q, ...$args ) {
		return [ 'q' => $q, 'args' => $args ];
	}
	public function insert( $table, $data ) {
		$data['id']               = $this->next_id++;
		$this->tables[ $table ][] = $data;
		return 1;
	}
	public function update( $table, $data, $where ) {
		foreach ( $this->tables[ $table ] as &$row ) {
			$match = true;
			foreach ( $where as $k => $v ) {
				if ( (string) ( $row[ $k ] ?? '' ) !== (string) $v ) {
					$match = false;
					break;
				}
			}
			if ( $match ) {
				$row = array_merge( $row, $data );
			}
		}
		return 1;
	}
	public function get_var( $prepared ) {
		$q    = is_array( $prepared ) ? $prepared['q'] : $prepared;
		$args = is_array( $prepared ) ? $prepared['args'] : [];
		if ( false !== strpos( $q, 'COUNT(DISTINCT wp_user_id)' ) ) {
			$seen = [];
			foreach ( $this->tables['wp_bxw_merchants'] as $r ) {
				if ( ( $r['plan'] ?? '' ) === 'business_pilot' || ! empty( $r['pilot_locked_until'] ) ) {
					$seen[ $r['wp_user_id'] ] = true;
				}
			}
			return count( $seen );
		}
		if ( false !== strpos( $q, 'SELECT id FROM' ) ) {
			$ext = $args[1] ?? '';
			foreach ( $this->tables['wp_bxw_merchants'] as $r ) {
				if ( ( $r['external_merchant_id'] ?? '' ) === $ext ) {
					return $r['id'];
				}
			}
			return null;
		}
		if ( false !== strpos( $q, 'SHOW TABLES LIKE' ) ) {
			return null;
		}
		return null;
	}
	public function get_row( $prepared, $out = ARRAY_A ) {
		$q    = is_array( $prepared ) ? $prepared['q'] : $prepared;
		$args = is_array( $prepared ) ? $prepared['args'] : [];
		if ( false !== strpos( $q, 'WHERE bot_api_key =' ) ) {
			foreach ( $this->tables['wp_bxw_merchants'] as $r ) {
				if ( ( $r['bot_api_key'] ?? '' ) === ( $args[1] ?? '' ) ) {
					return $r;
				}
			}
			return null;
		}
		if ( false !== strpos( $q, 'WHERE wp_user_id =' ) ) {
			foreach ( $this->tables['wp_bxw_merchants'] as $r ) {
				if ( (int) ( $r['wp_user_id'] ?? 0 ) === (int) ( $args[1] ?? 0 ) ) {
					return $r;
				}
			}
			return null;
		}
		return null;
	}
	public function get_results( $prepared, $out = ARRAY_A ) {
		$q    = is_array( $prepared ) ? $prepared['q'] : $prepared;
		$args = is_array( $prepared ) ? $prepared['args'] : [];
		$out_rows = [];
		if ( false !== strpos( $q, 'WHERE subscription_status IN' ) ) {
			$cut = strtotime( $args[3] );
			foreach ( $this->tables['wp_bxw_merchants'] as $r ) {
				if ( in_array( $r['subscription_status'] ?? '', [ 'active', 'grace' ], true ) && ! empty( $r['subscription_expires_at'] ) && strtotime( $r['subscription_expires_at'] ) <= $cut ) {
					$out_rows[] = $r;
				}
			}
		} elseif ( false !== strpos( $q, 'reminder_reactivation_sent_at IS NULL' ) ) {
			$cut = strtotime( $args[2] );
			foreach ( $this->tables['wp_bxw_merchants'] as $r ) {
				if ( ( $r['subscription_status'] ?? '' ) === 'suspended' && ! empty( $r['reminder_suspended_sent_at'] ) && strtotime( $r['reminder_suspended_sent_at'] ) <= $cut && empty( $r['reminder_reactivation_sent_at'] ) ) {
					$out_rows[] = $r;
				}
			}
		}
		return $out_rows;
	}
	public function get_col( $prepared ) { return []; }
}
define( 'ARRAY_A', 'ARRAY_A' );
$GLOBALS['wpdb'] = new MockWPDB();

// Load plugin classes under test
require_once BXW_PATH . 'includes/class-bxw-activator.php';
require_once BXW_PATH . 'includes/class-bxw-utils.php';
require_once BXW_PATH . 'includes/class-bxw-settings.php';
require_once BXW_PATH . 'includes/class-bxw-logger.php';
require_once BXW_PATH . 'includes/class-bxw-api-client.php';
require_once BXW_PATH . 'includes/class-bxw-card-profile.php';
require_once BXW_PATH . 'includes/class-bxw-autopay.php';
require_once BXW_PATH . 'includes/class-bxw-subscription.php';
require_once BXW_PATH . 'includes/class-bxw-billing-cron.php';
require_once BXW_PATH . 'includes/class-bxw-billing-email.php';
require_once BXW_PATH . 'includes/class-bxw-whatsapp-sender.php';
require_once BXW_PATH . 'includes/class-bxw-portal.php';
require_once BXW_PATH . 'includes/class-bxw-dokan-panel.php';
require_once BXW_PATH . 'includes/class-bxw-bot-data-api.php';

BXW_Settings::save( [
	'environment'             => 'staging',
	'api_base_url'            => 'https://watbot.selltechindproductions.in',
	'partner_api_key'         => 'pk-test',
	'bot_api_key'             => 'global-bot-key',
	'platform_vendor_user_id' => '2',
	'assistant_merchant_id'   => 'ballx-store-main',
	'assistant_whatsapp_number' => '5519990042284',
] );
BXW_Subscription::init();
BXW_Billing_Email::init();
BXW_WhatsApp_Sender::init();
BXW_Dokan_Panel::init();

$pass = 0;
$fail = 0;
function check( $name, $cond, $detail = '' ) {
	global $pass, $fail;
	if ( $cond ) {
		$pass++;
		echo "PASS: {$name}\n";
	} else {
		$fail++;
		echo "FAIL: {$name}" . ( $detail ? " ({$detail})" : '' ) . "\n";
	}
}

// 1. Issue #1, #2, #8: sync_all_products sets post_author=2, ZERO Sócio metas, MP filter contract
$synced = BXW_Subscription::sync_all_products();
$pro_card = $synced['plans']['pro_card'];
$pro_pix  = $synced['plans']['pro_pix'];
$biz_card = $synced['plans']['business_card'];
$pack_1k  = $synced['packs'][1000];
check( 'Issue #1: pro_card post_author === 2', (int) get_post_field( 'post_author', $pro_card ) === 2 );
check( 'Issue #1: pro_pix post_author === 2', (int) get_post_field( 'post_author', $pro_pix ) === 2 );
check( 'Issue #1: pack_1k post_author === 2', (int) get_post_field( 'post_author', $pack_1k ) === 2 );
check( 'Issue #2: zero _recurring_enabled meta on pro_card', '' === get_post_meta( $pro_card, '_recurring_enabled', true ) );
check( 'Issue #2: zero _ballx_socio_plan meta on pro_card', '' === get_post_meta( $pro_card, '_ballx_socio_plan', true ) );
check( 'Issue #2: ballx_mp_is_subscription_product true for card_auto', true === apply_filters( 'ballx_mp_is_subscription_product', false, $pro_card ) );
check( 'Issue #2: ballx_mp_is_subscription_product true for business card_auto', true === apply_filters( 'ballx_mp_is_subscription_product', false, $biz_card ) );
check( 'Issue #2: ballx_mp_is_subscription_product false for pix_link', false === apply_filters( 'ballx_mp_is_subscription_product', true, $pro_pix ) );
check( 'Issue #2: ballx_mp_is_subscription_product false for ai_pack', false === apply_filters( 'ballx_mp_is_subscription_product', true, $pack_1k ) );
check( 'Issue #2: non-WatBot product filter passthrough', true === apply_filters( 'ballx_mp_is_subscription_product', true, 99999 ) );

// 2. Pilot Business 5-slot + Issue #4 early renewal + Issue #6 staging ledger math
$u101 = new WP_User( 101, 'merchant@ballx.store', 'Loja Teste', 'lojateste' );
$GLOBALS['mock_user_meta'][101]['billing_phone'] = '5511977776666';
check( 'Pilot Business available initially (5 left)', BXW_Subscription::is_pilot_business_available() && 5 === BXW_Subscription::get_pilot_slots_remaining() );
check( 'Pilot price is R$ 149 for Business', 149.0 === BXW_Subscription::get_plan_price_for_user( 101, 'business' ) );

BXW_Subscription::activate_user_subscription( $u101, 5001, 30, 1.00, true, 0.35, 'business', 'pix_link' );
$m101 = $GLOBALS['wpdb']->tables['wp_bxw_merchants'][0];
check( 'Pilot locks plan=business_pilot with pilot_locked_until', 'business_pilot' === $m101['plan'] && ! empty( $m101['pilot_locked_until'] ) );
check( 'Pilot decrements remaining slots to 4', 4 === BXW_Subscription::get_pilot_slots_remaining() );
check( 'Function 1: generated unique merchant bot_api_key', 0 === strpos( $m101['bot_api_key'], 'bxw_store_' ) );

$l1 = $GLOBALS['wpdb']->tables['wp_bxw_payout_ledger'][0];
check( 'Issue #6: staging ledger keeps non_commercial + staging_test', 'non_commercial' === $l1['status'] && 'staging_test' === $l1['entry_type'] );
check( 'Issue #6: staging ledger stores real 1.00 / 0.35 / 0.65', 1.00 === (float) $l1['gross_brl'] && 0.35 === (float) $l1['sell_tech_share_brl'] && 0.65 === (float) $l1['ballx_share_brl'] );

// Early renewal extends existing expiry by +30d
$first_exp = strtotime( $m101['subscription_expires_at'] );
BXW_Subscription::activate_user_subscription( $u101, 5002, 30, 1.00, true, 0.35, 'business', 'pix_link' );
$m101_after = $GLOBALS['wpdb']->tables['wp_bxw_merchants'][0];
$second_exp = strtotime( $m101_after['subscription_expires_at'] );
check( 'Issue #4: early renewal adds 30 days to future expiry', abs( ( $second_exp - $first_exp ) - ( 30 * DAY_IN_SECONDS ) ) < 5 );

// 3. Signed 7-day renewal URL
$sig_url = BXW_Subscription::get_signed_renewal_url( 101, 'business', 'pix_link' );
parse_str( parse_url( $sig_url, PHP_URL_QUERY ), $qp );
check( 'Signed renewal URL verifies cleanly', BXW_Subscription::verify_signed_renewal( $qp['uid'], $qp['bxw_tier'], $qp['bxw_billing_mode'], $qp['exp'], $qp['sig'] ) );
check( 'Tampered renewal URL is rejected', ! BXW_Subscription::verify_signed_renewal( 999, $qp['bxw_tier'], $qp['bxw_billing_mode'], $qp['exp'], $qp['sig'] ) );

// 4. Issue #3: Billing cron fires renewal_link at 3 days out, overdue at -1d, suspended at -6d + universal ballx_whatsapp_enviar
$GLOBALS['mock_transients'] = [];
$GLOBALS['mock_mail']       = [];
$GLOBALS['mock_api_calls']  = [];
$GLOBALS['mock_fired']      = [];
$GLOBALS['wpdb']->tables['wp_bxw_merchants'][0]['subscription_expires_at'] = gmdate( 'Y-m-d H:i:s', time() + 3 * DAY_IN_SECONDS );
$GLOBALS['wpdb']->tables['wp_bxw_merchants'][0]['reminder_5d_sent_for']    = null;
BXW_Billing_Cron::run();
check( 'Issue #3: 3-day expiry fires renewal_link email', count( $GLOBALS['mock_mail'] ) === 1 && false !== strpos( $GLOBALS['mock_mail'][0]['subj'], 'renovação' ) );
check( 'Issue #3: 3-day expiry sends WhatsApp with ballx_cobranca_renovacao', count( array_filter( $GLOBALS['mock_fired'], fn( $f ) => 'ballx_whatsapp_enviar' === $f['hook'] && 'ballx_cobranca_renovacao' === ( $f['args'][2]['template'] ?? '' ) ) ) === 1 );

// 4b. Test grace -> suspended
$GLOBALS['mock_transients'] = [];
$GLOBALS['wpdb']->tables['wp_bxw_merchants'][0]['subscription_expires_at'] = gmdate( 'Y-m-d H:i:s', time() - 7 * DAY_IN_SECONDS );
BXW_Billing_Cron::run();
check( 'Issue #3: post-grace sets status=suspended', 'suspended' === $GLOBALS['wpdb']->tables['wp_bxw_merchants'][0]['subscription_status'] );
check( 'Issue #3: post-grace fires ballx_watbot_subscription_suspended', count( array_filter( $GLOBALS['mock_fired'], fn( $f ) => 'ballx_watbot_subscription_suspended' === $f['hook'] ) ) === 1 );

// 4c. BALLX Sócio club routing via universal ballx_whatsapp_enviar
$GLOBALS['wpdb']->tables['wp_bxw_merchants'][] = [
	'id'                   => 99,
	'wp_user_id'           => 77,
	'external_merchant_id' => 'wp-77',
	'plan'                 => 'pro',
	'status'               => 'active',
	'subscription_status'  => 'active',
	'whatsapp_connected'   => 1,
	'display_phone'        => '5519999990077',
	'bot_api_key'          => 'bxw_store_clube77',
];
check( 'Sócio routes to connected club workspace wp-77', 'wp-77' === BXW_WhatsApp_Sender::resolve_target_merchant_id( [ 'origem' => 'ballx_socio', 'vendor_id' => 77 ] ) );
check( 'Sócio falls back to ballx-store-main for disconnected vendor', 'ballx-store-main' === BXW_WhatsApp_Sender::resolve_target_merchant_id( [ 'origem' => 'ballx_socio', 'vendor_id' => 202 ] ) );

// 5. Issue #7: Dokan associative query var registration
$qv = BXW_Dokan_Panel::register_query_var( [ 'orders' => 'orders' ] );
check( 'Issue #7: Dokan query var is associative', isset( $qv['whatsapp-pro'] ) && 'whatsapp-pro' === $qv['whatsapp-pro'] );

// 6. Function 1: Per-store Bot Data API order isolation
$GLOBALS['mock_orders'] = [
	10 => new MockOrder( 10, 77, '5511999998888' ),
	20 => new MockOrder( 20, 202, '5511999998888' ),
];
$req = new WP_REST_Request();
$req->headers['x-ballx-bot-key'] = 'bxw_store_clube77';
$auth = BXW_Bot_Data_Api::authorize_request( $req );
check( 'Function 1: merchant key authorizes cleanly', true === $auth && 'merchant' === $req->get_param( '_bxw_auth_scope' ) && 77 === $req->get_param( '_bxw_auth_vendor_id' ) );
$req->set_param( 'phone', '5511999998888' );
$orders_res = BXW_Bot_Data_Api::get_order_status( $req );
check( 'Function 1: merchant 77 sees ONLY its own order #10', 1 === count( $orders_res->data['orders'] ) && '10' === $orders_res->data['orders'][0]['order_number'] );

// 7. Function 2: /store-contact resolves order_id + prefers active WhatsApp Pro number + returns store_url
$req2 = new WP_REST_Request();
$req2->set_param( '_bxw_auth_scope', 'global' );
$req2->set_param( '_bxw_auth_vendor_id', 0 );
$req2->set_param( 'order_id', 10 );
$contact_res = BXW_Bot_Data_Api::get_store_contact( $req2 );
check( 'Function 2: store-contact resolves order_id=10 to vendor 77', 77 === $contact_res->data['vendor_id'] );
check( 'Function 2: store-contact prefers active WhatsApp Pro number', '5519999990077' === $contact_res->data['whatsapp'] && true === $contact_res->data['has_whatsapp_pro'] );
check( 'Function 2: store-contact includes store_url', 'https://teste.ballx.store/loja/77/' === $contact_res->data['store_url'] );

// 8. v7.0.0: External widget enabled + External WooCommerce connector disabled
check( 'v7.0.0: BXW_API_Client exposes external widget helpers', method_exists( 'BXW_API_Client', 'get_external_widget_config' ) && method_exists( 'BXW_API_Client', 'save_external_widget_config' ) && method_exists( 'BXW_API_Client', 'rotate_external_widget_key' ) && method_exists( 'BXW_API_Client', 'test_external_woo' ) );
check( 'v7.0.0: BXW_Portal exposes widget AJAX handlers', method_exists( 'BXW_Portal', 'ajax_widget_get' ) && method_exists( 'BXW_Portal', 'ajax_widget_save' ) && method_exists( 'BXW_Portal', 'ajax_widget_rotate' ) && method_exists( 'BXW_Portal', 'ajax_widget_test_woo' ) );
check( 'v7.0.0: BXW_Portal::ENABLE_EXTERNAL_WOO_CONNECTOR is false', defined( 'BXW_Portal::ENABLE_EXTERNAL_WOO_CONNECTOR' ) && false === BXW_Portal::ENABLE_EXTERNAL_WOO_CONNECTOR );
$plugin_hdr = file_get_contents( BXW_FILE );
check( 'v7.0.0: Plugin version constant bumped to 7.0.0', false !== strpos( $plugin_hdr, "Version:           7.0.0" ) && false !== strpos( $plugin_hdr, "define( 'BXW_VERSION', '7.0.0' );" ) );
$dokan_js = file_get_contents( BXW_PATH . 'assets/js/bxw-dokan.js' );
check( 'v7.0.0: External WooCommerce inputs removed from portal JS', false === strpos( $dokan_js, 'bxw_portal_widget_test_woo' ) && false === strpos( $dokan_js, 'Conectar loja WooCommerce externa' ) );

echo "\nTOTAL: {$pass} PASSED, {$fail} FAILED\n";
exit( $fail > 0 ? 1 : 0 );
