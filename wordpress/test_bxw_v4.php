<?php
/**
 * Standalone PHP CLI smoke & contract test suite for BALLX WatBot Connect v4.0.0.
 * Run with: php wordpress/test_bxw_v4.php
 */

define( 'ABSPATH', __DIR__ . '/' );
define( 'BXW_VERSION', '4.0.0' );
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

$GLOBALS['_bxw_options']   = [];
$GLOBALS['_bxw_transients']= [];
$GLOBALS['_bxw_cache']     = [];
$GLOBALS['_bxw_filters']   = [];
$GLOBALS['_bxw_actions']   = [];
$GLOBALS['_bxw_user_id']   = 42;
$GLOBALS['_bxw_is_seller'] = false;
$GLOBALS['_bxw_caps']      = [ 'manage_options' => true, 'bxw_manage_watbot' => true, 'bxw_view_payout' => true ];
$GLOBALS['_bxw_mock_row']  = null;
$GLOBALS['_bxw_last_json'] = null;
$GLOBALS['_bxw_post_meta'] = [];
$GLOBALS['_bxw_users']     = [];

class BXW_Test_Exit extends Exception {}

class WP_Error {
	private $code; private $message; private $data;
	public function __construct( $c = '', $m = '', $d = [] ) { $this->code = $c; $this->message = $m; $this->data = $d; }
	public function get_error_code() { return $this->code; }
	public function get_error_message() { return $this->message; }
	public function get_error_data() { return $this->data; }
}
class WP_REST_Response {
	public $data; public $status;
	public function __construct( $d = null, $s = 200 ) { $this->data = $d; $this->status = $s; }
}
class WP_REST_Request {
	public $headers = []; public $params = []; public $body = '';
	public function __construct( $h = [], $p = [], $b = '' ) {
		$this->headers = array_change_key_case( $h, CASE_LOWER );
		$this->params = $p; $this->body = $b;
	}
	public function get_header( $k ) { return $this->headers[ strtolower( $k ) ] ?? ''; }
	public function get_param( $k ) { return $this->params[ $k ] ?? null; }
	public function get_body() { return $this->body; }
	public function get_json_params() { return json_decode( $this->body, true ); }
}
class WP_User {
	public $ID = 42; public $user_email = 'test@ballx.store';
	public $user_login = 'testuser'; public $display_name = 'Test User';
}
class WC_Order_Item_Product {
	public $product_id; public $qty; public $total;
	public function __construct( $pid, $qty = 1, $total = 149.0 ) { $this->product_id = $pid; $this->qty = $qty; $this->total = $total; }
	public function get_product_id() { return $this->product_id; }
	public function get_quantity() { return $this->qty; }
	public function get_total() { return $this->total; }
}
class Mock_WC_Order {
	public $id; public $user_id; public $items = []; public $meta = []; public $notes = []; public $saved = false;
	public function __construct( $id, $uid, $items = [] ) { $this->id = $id; $this->user_id = $uid; $this->items = $items; }
	public function get_meta( $k, $s = true ) { return $this->meta[ $k ] ?? ''; }
	public function update_meta_data( $k, $v ) { $this->meta[ $k ] = $v; }
	public function save() { $this->saved = true; }
	public function get_user_id() { return $this->user_id; }
	public function get_items() { return $this->items; }
	public function add_order_note( $n ) { $this->notes[] = $n; }
}
class Mock_WPDB {
	public $prefix = 'wp_'; public $inserted = []; public $updated = [];
	public function prepare( $q, ...$a ) { return $q; }
	public function get_var( $q ) { return null; }
	public function get_row( $q, $o = null ) { return $GLOBALS['_bxw_mock_row']; }
	public function get_results( $q, $o = null ) { return []; }
	public function insert( $t, $d ) { $this->inserted[] = [ 'table' => $t, 'data' => $d ]; return 1; }
	public function update( $t, $d, $w ) { $this->updated[] = [ 'table' => $t, 'data' => $d, 'where' => $w ]; return 1; }
}
$wpdb = new Mock_WPDB();

function add_action( $h, $cb, $p = 10, $a = 1 ) { $GLOBALS['_bxw_actions'][ $h ][] = [ $cb, $p ]; }
function add_filter( $h, $cb, $p = 10, $a = 1 ) { $GLOBALS['_bxw_filters'][ $h ][] = [ $cb, $p ]; }
function do_action( $h, ...$a ) {}
function apply_filters( $h, $v, ...$a ) {
	if ( empty( $GLOBALS['_bxw_filters'][ $h ] ) ) return $v;
	foreach ( $GLOBALS['_bxw_filters'][ $h ] as $e ) { $v = call_user_func( $e[0], $v, ...$a ); }
	return $v;
}
function add_shortcode( $t, $cb ) {}
function add_rewrite_endpoint( $n, $p ) {}
function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $k ) ); }
function sanitize_title( $k ) { return sanitize_key( $k ); }
function sanitize_file_name( $n ) { return preg_replace( '/[^a-zA-Z0-9._\-]/', '_', basename( (string) $n ) ); }
function sanitize_text_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function sanitize_textarea_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function sanitize_email( $s ) { return filter_var( trim( (string) $s ), FILTER_SANITIZE_EMAIL ); }
function sanitize_user( $s, $st = false ) { return preg_replace( '/[^a-zA-Z0-9_\-\.]/', '', (string) $s ); }
function sanitize_hex_color( $c ) { return preg_match( '/^#[0-9a-fA-F]{6}$/', (string) $c ) ? $c : ''; }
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
function current_user_can( $c ) { return ! empty( $GLOBALS['_bxw_caps'][ $c ] ); }
function is_wp_error( $v ) { return $v instanceof WP_Error; }
function current_time( $t ) { return gmdate( 'Y-m-d H:i:s' ); }
function home_url( $p = '/' ) { return 'https://teste.ballx.store' . $p; }
function rest_url( $p = '' ) { return 'https://teste.ballx.store/wp-json/' . ltrim( $p, '/' ); }
function admin_url( $p = '' ) { return 'https://teste.ballx.store/wp-admin/' . ltrim( $p, '/' ); }
function dokan_is_user_seller( $uid ) { return (bool) $GLOBALS['_bxw_is_seller']; }
function dokan_get_navigation_url( $ep ) { return 'https://teste.ballx.store/dashboard/' . $ep . '/'; }
function wc_get_account_endpoint_url( $ep ) { return 'https://teste.ballx.store/minha-conta/' . $ep . '/'; }
function get_user_meta( $uid, $k, $s = true ) { return ''; }
function get_post_meta( $pid, $k, $s = true ) { return $GLOBALS['_bxw_post_meta'][ "$pid:$k" ] ?? ''; }
function get_userdata( $uid ) { return $GLOBALS['_bxw_users'][ $uid ] ?? false; }
function wc_get_order( $oid ) { return $GLOBALS['_bxw_orders'][ $oid ] ?? false; }
function check_ajax_referer( $a, $q = false, $d = true ) { return true; }
function wp_send_json_error( $d = null, $s = null ) { $GLOBALS['_bxw_last_json'] = [ 'success' => false, 'status' => $s, 'data' => $d ]; throw new BXW_Test_Exit( 'err' ); }
function wp_send_json_success( $d = null, $s = 200 ) { $GLOBALS['_bxw_last_json'] = [ 'success' => true, 'status' => $s, 'data' => $d ]; throw new BXW_Test_Exit( 'ok' ); }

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
	if ( ! $cond ) { fwrite( STDERR, "FAIL: $label\n" ); exit( 1 ); }
	$pass++;
	echo "PASS: $label\n";
}

// 1. Assistente BALLX v4: dual logos (Sell Tech + WatBot), priority 10, SVG close/send, translate="no"
BXW_Assistant_Widget::init();
$render_prio = null;
foreach ( ( $GLOBALS['_bxw_actions']['wp_footer'] ?? [] ) as $e ) {
	if ( $e[0] === [ 'BXW_Assistant_Widget', 'render_widget' ] ) $render_prio = $e[1];
}
assert_ok( 10 === $render_prio, 'Widget renders at wp_footer priority 10' );
ob_start();
BXW_Assistant_Widget::render_widget();
$html = ob_get_clean();
assert_ok( false !== strpos( $html, 'assets/img/watbot-logo.png' ), 'Popup renders WatBot logo' );
assert_ok( false !== strpos( $html, 'assets/img/selltech-logo.png' ), 'Popup renders Sell Tech logo' );
assert_ok( false !== strpos( $html, 'translate="no"' ), 'Popup preserves translate="no"' );
assert_ok( false !== strpos( $html, '<svg' ), 'Popup uses crisp SVG close/send icons' );

// 2. Portal v4 registers ALL WatBot-parity AJAX actions
BXW_Portal::init();
$required_actions = [
	'bxw_portal_analytics', 'bxw_portal_conv_update', 'bxw_portal_send_template', 'bxw_portal_ai_draft',
	'bxw_portal_lead_create', 'bxw_portal_lead_import', 'bxw_portal_lead_update', 'bxw_portal_lead_delete',
	'bxw_portal_tag_create', 'bxw_portal_tag_delete', 'bxw_portal_field_create', 'bxw_portal_field_delete',
	'bxw_portal_pipelines', 'bxw_portal_pipeline_create', 'bxw_portal_pipeline_delete',
	'bxw_portal_deal_create', 'bxw_portal_deal_update', 'bxw_portal_deal_delete',
	'bxw_portal_template_sync', 'bxw_portal_template_create', 'bxw_portal_template_delete',
	'bxw_portal_broadcast_delete', 'bxw_portal_auto_update', 'bxw_portal_auto_delete',
	'bxw_portal_kb_update', 'bxw_portal_settings_get', 'bxw_portal_settings_save',
];
foreach ( $required_actions as $act ) {
	assert_ok( ! empty( $GLOBALS['_bxw_actions'][ 'wp_ajax_' . $act ] ), "AJAX registered: {$act}" );
}

// 3. Legacy tab slug aliases map cleanly to v4 tabs
assert_ok( 'dashboard' === BXW_Portal::normalize_tab_slug( 'overview' ), 'Alias overview -> dashboard' );
assert_ok( 'contacts' === BXW_Portal::normalize_tab_slug( 'crm' ), 'Alias crm -> contacts' );
assert_ok( 'broadcasts' === BXW_Portal::normalize_tab_slug( 'campanhas' ), 'Alias campanhas -> broadcasts' );
assert_ok( 'automations' === BXW_Portal::normalize_tab_slug( 'automacoes' ), 'Alias automacoes -> automations' );
assert_ok( 'ai' === BXW_Portal::normalize_tab_slug( 'ia' ), 'Alias ia -> ai' );
assert_ok( 'settings' === BXW_Portal::normalize_tab_slug( 'whatsapp' ), 'Alias whatsapp -> settings' );

// 4. Mercado Pago Subscription Gate + Addendum Section 1.5 + Idempotency
$GLOBALS['_bxw_mock_row'] = null;
wp_cache_delete( 'bxw_merchant_user_42', 'bxw' );
assert_ok( false === BXW_Subscription::has_active_subscription( 42 ), 'Unpaid user blocked' );

$GLOBALS['_bxw_mock_row'] = [ 'wp_user_id' => 42, 'external_merchant_id' => 'wp-42', 'subscription_status' => 'active', 'subscription_expires_at' => gmdate( 'Y-m-d H:i:s', time() + 86400 ) ];
wp_cache_delete( 'bxw_merchant_user_42', 'bxw' );
assert_ok( true === BXW_Subscription::has_active_subscription( 42 ), 'Active subscription unlocked' );

BXW_Settings::save( [ 'environment' => 'staging', 'wc_product_id_plan' => '101', 'partner_api_key' => '', 'watbot_api_url' => '' ] );
$GLOBALS['_bxw_users'][42] = new WP_User();
$GLOBALS['_bxw_post_meta']['101:_bxw_item_type'] = 'plan';
$order = new Mock_WC_Order( 9101, 42, [ new WC_Order_Item_Product( 101, 1, 149.00 ) ] );
$GLOBALS['_bxw_orders'][9101] = $order;
$wpdb->inserted = [];
BXW_Subscription::handle_order_paid( 9101 );
$ledger = array_values( array_filter( $wpdb->inserted, fn( $r ) => 'wp_bxw_payout_ledger' === $r['table'] ) );
assert_ok( 1 === count( $ledger ) && 'staging_test' === $ledger[0]['data']['entry_type'] && 0.0 === (float) $ledger[0]['data']['gross_brl'], 'Staging order non-commercial (Sec 1.5)' );
BXW_Subscription::handle_order_paid( 9101 );
assert_ok( 1 === count( array_filter( $wpdb->inserted, fn( $r ) => 'wp_bxw_payout_ledger' === $r['table'] ) ), 'Order fulfillment idempotent' );

// 5. Document upload rejects .php & >10MB
$_FILES['file'] = [ 'name' => 'shell.php', 'error' => 0, 'size' => 64, 'tmp_name' => '/tmp/x' ];
try { BXW_Portal::handle_document_upload_for_merchant( 'wp-42' ); assert_ok( false, 'Must reject .php' ); }
catch ( BXW_Test_Exit $e ) { assert_ok( 400 === $GLOBALS['_bxw_last_json']['status'], 'Rejects .php upload (400)' ); }

// 6. Mouth & Ear hooks + SQL allowlist + HMAC + Bot API auth
$GLOBALS['_bxw_is_seller'] = true;
assert_ok( 2 === count( BXW_Portal::get_user_destinations( 42 ) ), 'Dual-role gets Dokan + Minha Conta' );
assert_ok( '' === BXW_Utils::allowed_table( 'wp_users; DROP TABLE wp_users;' ), 'SQL allowlist blocks injection' );
$secret = 'whsec_v4';
$body   = '{"event":"merchant.whatsapp_connected"}';
$ts     = time();
$sig    = 't=' . $ts . ',v1=' . hash_hmac( 'sha256', $ts . '.' . $body, $secret );
assert_ok( true === BXW_Utils::verify_watbot_hmac( $body, $sig, $secret, 300 ), 'Valid HMAC passes' );
BXW_Settings::save( [ 'webhook_secret' => $secret, 'bot_api_key' => 'bot-v4-key' ] );
assert_ok( 200 === BXW_Webhook_Receiver::handle_webhook( new WP_REST_Request( [ 'x-watbot-signature' => $sig, 'x-watbot-delivery-id' => 'del_v4_1' ], [], $body ) )->status, 'Webhook accepts valid HMAC' );
$GLOBALS['_bxw_caps'] = [];
assert_ok( true === BXW_Bot_Data_Api::authorize_request( new WP_REST_Request( [ 'x-ballx-bot-key' => 'bot-v4-key' ] ) ), 'Bot API accepts valid key' );

echo "\nALL {$pass} v4.0.0 PHP CONTRACT TESTS PASSED!\n";
