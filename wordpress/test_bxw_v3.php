<?php
/**
 * Standalone PHP CLI smoke & contract test suite for BALLX WatBot Connect v3.0.0.
 * Run with: php wordpress/test_bxw_v3.php
 */

define( 'ABSPATH', __DIR__ . '/' );
define( 'BXW_VERSION', '3.0.0' );
define( 'BXW_FILE', __DIR__ . '/ballx-watbot-connect/ballx-watbot-connect.php' );
define( 'BXW_PATH', __DIR__ . '/ballx-watbot-connect/' );
define( 'BXW_URL', 'https://teste.ballx.store/wp-content/plugins/ballx-watbot-connect/' );
define( 'BXW_REST_NS', 'ballx-watbot/v1' );
define( 'ARRAY_A', 'ARRAY_A' );
define( 'EP_ROOT', 1 );
define( 'EP_PAGES', 2 );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'DAY_IN_SECONDS', 86400 );
if ( ! defined( 'UPLOAD_ERR_OK' ) ) {
	define( 'UPLOAD_ERR_OK', 0 );
}

// Minimal WordPress test harness shims
$GLOBALS['_bxw_options']     = [];
$GLOBALS['_bxw_transients']  = [];
$GLOBALS['_bxw_cache']       = [];
$GLOBALS['_bxw_filters']     = [];
$GLOBALS['_bxw_actions']     = [];
$GLOBALS['_bxw_user_id']     = 42;
$GLOBALS['_bxw_is_seller']   = false;
$GLOBALS['_bxw_caps']        = [ 'manage_options' => true, 'bxw_manage_watbot' => true, 'bxw_view_payout' => true ];
$GLOBALS['_bxw_mock_row']    = null;
$GLOBALS['_bxw_last_json']   = null;
$GLOBALS['_bxw_post_meta']   = [];
$GLOBALS['_bxw_users']       = [];

class BXW_Test_Exit extends Exception {}

class WP_Error {
	private $code;
	private $message;
	private $data;
	public function __construct( $code = '', $message = '', $data = [] ) {
		$this->code    = $code;
		$this->message = $message;
		$this->data    = $data;
	}
	public function get_error_code() { return $this->code; }
	public function get_error_message() { return $this->message; }
	public function get_error_data() { return $this->data; }
}
class WP_REST_Response {
	public $data;
	public $status;
	public function __construct( $data = null, $status = 200 ) {
		$this->data   = $data;
		$this->status = $status;
	}
}
class WP_REST_Request {
	public $headers = [];
	public $params  = [];
	public $body    = '';
	public function __construct( $headers = [], $params = [], $body = '' ) {
		$this->headers = array_change_key_case( $headers, CASE_LOWER );
		$this->params  = $params;
		$this->body    = $body;
	}
	public function get_header( $k ) { return $this->headers[ strtolower( $k ) ] ?? ''; }
	public function get_param( $k ) { return $this->params[ $k ] ?? null; }
	public function get_body() { return $this->body; }
	public function get_json_params() { return json_decode( $this->body, true ); }
}
class WP_User {
	public $ID = 42;
	public $user_email = 'test@ballx.store';
	public $user_login = 'testuser';
	public $display_name = 'Test User';
}
class WC_Order_Item_Product {
	public $product_id;
	public $qty;
	public $total;
	public function __construct( $pid, $qty = 1, $total = 149.0 ) {
		$this->product_id = $pid;
		$this->qty        = $qty;
		$this->total      = $total;
	}
	public function get_product_id() { return $this->product_id; }
	public function get_quantity() { return $this->qty; }
	public function get_total() { return $this->total; }
}
class Mock_WC_Order {
	public $id;
	public $user_id;
	public $items = [];
	public $meta  = [];
	public $notes = [];
	public $saved = false;
	public function __construct( $id, $user_id, $items = [] ) {
		$this->id      = $id;
		$this->user_id = $user_id;
		$this->items   = $items;
	}
	public function get_meta( $k, $single = true ) { return $this->meta[ $k ] ?? ''; }
	public function update_meta_data( $k, $v ) { $this->meta[ $k ] = $v; }
	public function save() { $this->saved = true; }
	public function get_user_id() { return $this->user_id; }
	public function get_items() { return $this->items; }
	public function add_order_note( $n ) { $this->notes[] = $n; }
}
class Mock_WPDB {
	public $prefix   = 'wp_';
	public $inserted = [];
	public $updated  = [];
	public function prepare( $query, ...$args ) { return $query; }
	public function get_var( $q ) { return null; }
	public function get_row( $q, $output = null ) { return $GLOBALS['_bxw_mock_row']; }
	public function get_results( $q, $output = null ) { return []; }
	public function insert( $t, $data ) { $this->inserted[] = [ 'table' => $t, 'data' => $data ]; return 1; }
	public function update( $t, $data, $where ) { $this->updated[] = [ 'table' => $t, 'data' => $data, 'where' => $where ]; return 1; }
}
$wpdb = new Mock_WPDB();

function add_action( $hook, $cb, $prio = 10, $args = 1 ) { $GLOBALS['_bxw_actions'][ $hook ][] = [ $cb, $prio ]; }
function add_filter( $hook, $cb, $prio = 10, $args = 1 ) { $GLOBALS['_bxw_filters'][ $hook ][] = [ $cb, $prio ]; }
function do_action( $hook, ...$args ) {}
function apply_filters( $hook, $value, ...$args ) {
	if ( empty( $GLOBALS['_bxw_filters'][ $hook ] ) ) return $value;
	foreach ( $GLOBALS['_bxw_filters'][ $hook ] as $entry ) {
		$value = call_user_func( $entry[0], $value, ...$args );
	}
	return $value;
}
function add_shortcode( $tag, $cb ) {}
function add_rewrite_endpoint( $name, $places ) {}
function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $k ) ); }
function sanitize_title( $k ) { return sanitize_key( $k ); }
function sanitize_file_name( $n ) { return preg_replace( '/[^a-zA-Z0-9._\-]/', '_', basename( (string) $n ) ); }
function sanitize_text_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function sanitize_textarea_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function sanitize_email( $s ) { return filter_var( trim( (string) $s ), FILTER_SANITIZE_EMAIL ); }
function sanitize_user( $s, $strict = false ) { return preg_replace( '/[^a-zA-Z0-9_\-\.]/', '', (string) $s ); }
function esc_url_raw( $u ) { return trim( (string) $u ); }
function esc_url( $u ) { return htmlspecialchars( (string) $u, ENT_QUOTES ); }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function esc_html( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function esc_attr__( $s, $d = '' ) { return $s; }
function esc_html__( $s, $d = '' ) { return $s; }
function __( $s, $d = '' ) { return $s; }
function wp_unslash( $v ) { return $v; }
function wp_json_encode( $v ) { return json_encode( $v ); }
function wp_cache_get( $k, $g = '' ) { return $GLOBALS['_bxw_cache'][ "$g:$k" ] ?? false; }
function wp_cache_set( $k, $v, $g = '', $e = 0 ) { $GLOBALS['_bxw_cache'][ "$g:$k" ] = $v; return true; }
function wp_cache_delete( $k, $g = '' ) { unset( $GLOBALS['_bxw_cache'][ "$g:$k" ] ); return true; }
function get_transient( $k ) { return $GLOBALS['_bxw_transients'][ $k ] ?? false; }
function set_transient( $k, $v, $e = 0 ) { $GLOBALS['_bxw_transients'][ $k ] = $v; return true; }
function delete_transient( $k ) { unset( $GLOBALS['_bxw_transients'][ $k ] ); return true; }
function get_option( $k, $d = false ) { return array_key_exists( $k, $GLOBALS['_bxw_options'] ) ? $GLOBALS['_bxw_options'][ $k ] : $d; }
function update_option( $k, $v ) { $GLOBALS['_bxw_options'][ $k ] = $v; return true; }
function is_admin() { return false; }
function is_user_logged_in() { return $GLOBALS['_bxw_user_id'] > 0; }
function get_current_user_id() { return $GLOBALS['_bxw_user_id']; }
function current_user_can( $cap ) { return ! empty( $GLOBALS['_bxw_caps'][ $cap ] ); }
function is_wp_error( $v ) { return $v instanceof WP_Error; }
function current_time( $type ) { return gmdate( 'Y-m-d H:i:s' ); }
function home_url( $p = '/' ) { return 'https://teste.ballx.store' . $p; }
function rest_url( $p = '' ) { return 'https://teste.ballx.store/wp-json/' . ltrim( $p, '/' ); }
function admin_url( $p = '' ) { return 'https://teste.ballx.store/wp-admin/' . ltrim( $p, '/' ); }
function dokan_is_user_seller( $uid ) { return (bool) $GLOBALS['_bxw_is_seller']; }
function dokan_get_navigation_url( $ep ) { return 'https://teste.ballx.store/dashboard/' . $ep . '/'; }
function wc_get_account_endpoint_url( $ep ) { return 'https://teste.ballx.store/minha-conta/' . $ep . '/'; }
function get_user_meta( $uid, $k, $single = true ) { return ''; }
function get_post_meta( $pid, $k, $single = true ) { return $GLOBALS['_bxw_post_meta'][ "$pid:$k" ] ?? ''; }
function get_userdata( $uid ) { return $GLOBALS['_bxw_users'][ $uid ] ?? false; }
function wc_get_order( $oid ) { return $GLOBALS['_bxw_orders'][ $oid ] ?? false; }
function check_ajax_referer( $action, $query_arg = false, $die = true ) { return true; }
function wp_send_json_error( $data = null, $status_code = null ) {
	$GLOBALS['_bxw_last_json'] = [ 'success' => false, 'status' => $status_code, 'data' => $data ];
	throw new BXW_Test_Exit( 'json_error' );
}
function wp_send_json_success( $data = null, $status_code = 200 ) {
	$GLOBALS['_bxw_last_json'] = [ 'success' => true, 'status' => $status_code, 'data' => $data ];
	throw new BXW_Test_Exit( 'json_success' );
}

require_once BXW_PATH . 'includes/class-bxw-activator.php';
require_once BXW_PATH . 'includes/class-bxw-utils.php';
require_once BXW_PATH . 'includes/class-bxw-settings.php';
require_once BXW_PATH . 'includes/class-bxw-logger.php';
require_once BXW_PATH . 'includes/class-bxw-api-client.php';
require_once BXW_PATH . 'includes/class-bxw-webhook-receiver.php';
require_once BXW_PATH . 'includes/class-bxw-bot-data-api.php';
require_once BXW_PATH . 'includes/class-bxw-assistant-widget.php';
require_once BXW_PATH . 'includes/class-bxw-subscription.php';
require_once BXW_PATH . 'includes/class-bxw-portal.php';
require_once BXW_PATH . 'includes/class-bxw-dokan-panel.php';
require_once BXW_PATH . 'includes/class-bxw-admin.php';

$pass = 0;
function assert_ok( $cond, $label ) {
	global $pass;
	if ( ! $cond ) {
		fwrite( STDERR, "FAIL: $label\n" );
		exit( 1 );
	}
	$pass++;
	echo "PASS: $label\n";
}

// 1. Assistant Widget priority & translate="no"
BXW_Assistant_Widget::init();
$footer_hooks = $GLOBALS['_bxw_actions']['wp_footer'] ?? [];
$render_prio  = null;
foreach ( $footer_hooks as $entry ) {
	if ( $entry[0] === [ 'BXW_Assistant_Widget', 'render_widget' ] ) {
		$render_prio = $entry[1];
	}
}
assert_ok( 10 === $render_prio, 'Widget renders at wp_footer priority 10' );
ob_start();
BXW_Assistant_Widget::render_widget();
$widget_html = ob_get_clean();
assert_ok( false !== strpos( $widget_html, 'translate="no"' ), 'Widget AI badge has translate="no"' );
assert_ok( false !== strpos( $widget_html, 'id="bxw-assistant-launcher"' ), 'Widget renders launcher ID' );

// 2. Mercado Pago Subscription Gate — Unpaid user blocked, active user allowed
$GLOBALS['_bxw_mock_row'] = null;
wp_cache_delete( 'bxw_merchant_user_42', 'bxw' );
assert_ok( false === BXW_Subscription::has_active_subscription( 42 ), 'Unpaid user has NO active subscription' );

// Expired active row must be blocked
$GLOBALS['_bxw_mock_row'] = [
	'wp_user_id'              => 42,
	'external_merchant_id'    => 'wp-42',
	'subscription_status'     => 'active',
	'subscription_expires_at' => gmdate( 'Y-m-d H:i:s', time() - 3600 ),
];
wp_cache_delete( 'bxw_merchant_user_42', 'bxw' );
assert_ok( false === BXW_Subscription::has_active_subscription( 42 ), 'Expired subscription is blocked' );

// Valid active row unlocks portal
$GLOBALS['_bxw_mock_row'] = [
	'wp_user_id'              => 42,
	'external_merchant_id'    => 'wp-42',
	'subscription_status'     => 'active',
	'subscription_expires_at' => gmdate( 'Y-m-d H:i:s', time() + 86400 ),
];
wp_cache_delete( 'bxw_merchant_user_42', 'bxw' );
assert_ok( true === BXW_Subscription::has_active_subscription( 42 ), 'Active non-expired subscription unlocks portal' );

// 3. Addendum No. 1 Section 1.5 — Staging fulfillment tags non_commercial with R$ 0.00
BXW_Settings::save( [ 'environment' => 'staging', 'wc_product_id_plan' => '101', 'partner_api_key' => '', 'watbot_api_url' => '' ] );
$GLOBALS['_bxw_users'][42]          = new WP_User();
$GLOBALS['_bxw_post_meta']['101:_bxw_item_type'] = 'plan';
$order = new Mock_WC_Order( 9001, 42, [ new WC_Order_Item_Product( 101, 1, 149.00 ) ] );
$GLOBALS['_bxw_orders'][9001]       = $order;
$wpdb->inserted = [];

BXW_Subscription::handle_order_paid( 9001 );
assert_ok( 'yes' === $order->meta['_bxw_order_processed'], 'Order marked idempotently processed' );
$ledger_rows = array_values( array_filter( $wpdb->inserted, fn( $r ) => 'wp_bxw_payout_ledger' === $r['table'] ) );
assert_ok( 1 === count( $ledger_rows ), 'Staging order creates 1 ledger row' );
assert_ok( 'staging_test' === $ledger_rows[0]['data']['entry_type'], 'Staging ledger row tagged staging_test' );
assert_ok( 'non_commercial' === $ledger_rows[0]['data']['status'], 'Staging ledger row status is non_commercial' );
assert_ok( 0.0 === (float) $ledger_rows[0]['data']['gross_brl'], 'Staging gross_brl is R$ 0.00 (Section 1.5)' );
assert_ok( 0.0 === (float) $ledger_rows[0]['data']['sell_tech_share_brl'], 'Staging Sell Tech share is R$ 0.00' );

// Calling handle_order_paid again must be a strict NO-OP (idempotency)
$before = count( $wpdb->inserted );
BXW_Subscription::handle_order_paid( 9001 );
assert_ok( $before === count( $wpdb->inserted ), 'Duplicate order webhook is idempotent (no duplicate row)' );

// 4. Production order records 35% / 65% commercial split
BXW_Settings::save( [ 'environment' => 'production' ] );
$order2 = new Mock_WC_Order( 9002, 42, [ new WC_Order_Item_Product( 101, 1, 200.00 ) ] );
$GLOBALS['_bxw_orders'][9002] = $order2;
$wpdb->inserted = [];
BXW_Subscription::handle_order_paid( 9002 );
$prod_rows = array_values( array_filter( $wpdb->inserted, fn( $r ) => 'wp_bxw_payout_ledger' === $r['table'] ) );
assert_ok( 1 === count( $prod_rows ) && 'subscription' === $prod_rows[0]['data']['entry_type'], 'Production order records commercial subscription entry' );
assert_ok( 70.0 === (float) $prod_rows[0]['data']['sell_tech_share_brl'], 'Production 35% share of R$ 200 is R$ 70' );
assert_ok( 130.0 === (float) $prod_rows[0]['data']['ballx_share_brl'], 'Production 65% share of R$ 200 is R$ 130' );

// 5. Document upload rejects .php shell extension
$_FILES['file'] = [ 'name' => 'shell.php', 'error' => 0, 'size' => 128, 'tmp_name' => '/tmp/fake' ];
try {
	BXW_Portal::handle_document_upload_for_merchant( 'wp-42' );
	assert_ok( false, 'PHP upload must be rejected' );
} catch ( BXW_Test_Exit $e ) {
	assert_ok( false === $GLOBALS['_bxw_last_json']['success'] && 400 === $GLOBALS['_bxw_last_json']['status'], 'Document upload rejects .php with HTTP 400' );
}

// Document upload rejects >10 MB file
$_FILES['file'] = [ 'name' => 'huge.pdf', 'error' => 0, 'size' => ( 11 * 1024 * 1024 ), 'tmp_name' => '/tmp/fake' ];
try {
	BXW_Portal::handle_document_upload_for_merchant( 'wp-42' );
	assert_ok( false, 'Oversized upload must be rejected' );
} catch ( BXW_Test_Exit $e ) {
	assert_ok( false === $GLOBALS['_bxw_last_json']['success'] && 400 === $GLOBALS['_bxw_last_json']['status'], 'Document upload rejects >10MB file with HTTP 400' );
}

// 6. Mouth & Ear hooks (Non-Dokan vs Dual-Role)
$GLOBALS['_bxw_is_seller'] = false;
$dest_non = BXW_Portal::get_user_destinations( 42 );
assert_ok( 1 === count( $dest_non ) && 'my_account' === $dest_non[0]['context'], 'Non-Dokan gets Minha Conta destination' );
$GLOBALS['_bxw_is_seller'] = true;
$dest_dual = BXW_Portal::get_user_destinations( 42 );
assert_ok( 2 === count( $dest_dual ), 'Dual-role gets Dokan + Minha Conta destinations' );

$items = [ 'dashboard' => 'Painel', 'customer-logout' => 'Sair' ];
$with_bxw = BXW_Portal::maybe_add_account_menu_item( $items );
assert_ok( isset( $with_bxw['whatsapp-pro'] ) && 'customer-logout' === array_key_last( $with_bxw ), 'Menu adds whatsapp-pro above Sair' );
add_filter( 'ballx_watbot_register_account_menu', function () { return false; } );
assert_ok( ! isset( BXW_Portal::maybe_add_account_menu_item( $items )['whatsapp-pro'] ), 'EAR filter suppresses auto menu item' );

// 7. SQL allowlist, HMAC, Webhook dedup, Bot Data API auth
assert_ok( 'wp_bxw_merchants' === BXW_Utils::allowed_table( 'wp_bxw_merchants' ), 'Allowlisted table accepted' );
assert_ok( '' === BXW_Utils::allowed_table( 'wp_users; DROP TABLE wp_users;' ), 'Malicious table rejected' );

$secret = 'whsec_v3_test';
$body   = '{"event":"merchant.whatsapp_connected"}';
$ts     = time();
$sig    = 't=' . $ts . ',v1=' . hash_hmac( 'sha256', $ts . '.' . $body, $secret );
assert_ok( true === BXW_Utils::verify_watbot_hmac( $body, $sig, $secret, 300 ), 'Valid HMAC passes' );
assert_ok( false === BXW_Utils::verify_watbot_hmac( $body . 'x', $sig, $secret, 300 ), 'Tampered HMAC rejected' );
BXW_Settings::save( [ 'webhook_secret' => $secret ] );
$bad_req = new WP_REST_Request( [ 'x-watbot-signature' => 't=1,v1=bad' ], [], $body );
assert_ok( 401 === BXW_Webhook_Receiver::handle_webhook( $bad_req )->status, 'Webhook rejects invalid HMAC with 401' );
$ok_req = new WP_REST_Request( [ 'x-watbot-signature' => $sig, 'x-watbot-delivery-id' => 'del_v3_1' ], [], $body );
assert_ok( 200 === BXW_Webhook_Receiver::handle_webhook( $ok_req )->status, 'Webhook accepts valid HMAC with 200' );

$GLOBALS['_bxw_caps'] = [];
BXW_Settings::save( [ 'bot_api_key' => 'bot-v3-xyz' ] );
assert_ok( is_wp_error( BXW_Bot_Data_Api::authorize_request( new WP_REST_Request( [ 'x-ballx-bot-key' => 'wrong' ] ) ) ), 'Bot API rejects invalid key' );
assert_ok( true === BXW_Bot_Data_Api::authorize_request( new WP_REST_Request( [ 'x-ballx-bot-key' => 'bot-v3-xyz' ] ) ), 'Bot API accepts valid key' );

echo "\nALL {$pass} v3.0.0 PHP CONTRACT TESTS PASSED!\n";
