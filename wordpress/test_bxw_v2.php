<?php
/**
 * Standalone PHP CLI smoke & contract test suite for BALLX WatBot Connect v2.0.0.
 * Run with: php wordpress/test_bxw_v2.php
 */

define( 'ABSPATH', __DIR__ . '/' );
define( 'BXW_VERSION', '2.0.0' );
define( 'BXW_FILE', __DIR__ . '/ballx-watbot-connect/ballx-watbot-connect.php' );
define( 'BXW_PATH', __DIR__ . '/ballx-watbot-connect/' );
define( 'BXW_URL', 'https://teste.ballx.store/wp-content/plugins/ballx-watbot-connect/' );
define( 'BXW_REST_NS', 'ballx-watbot/v1' );
define( 'ARRAY_A', 'ARRAY_A' );
define( 'EP_ROOT', 1 );
define( 'EP_PAGES', 2 );
define( 'HOUR_IN_SECONDS', 3600 );

// Minimal WordPress test harness shims
$GLOBALS['_bxw_options']    = [];
$GLOBALS['_bxw_transients'] = [];
$GLOBALS['_bxw_cache']      = [];
$GLOBALS['_bxw_filters']    = [];
$GLOBALS['_bxw_actions']    = [];
$GLOBALS['_bxw_user_id']    = 42;
$GLOBALS['_bxw_is_seller']  = false;
$GLOBALS['_bxw_caps']       = [ 'manage_options' => true, 'bxw_manage_watbot' => true, 'bxw_view_payout' => true ];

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
class Mock_WPDB {
	public $prefix = 'wp_';
	public $inserted = [];
	public function prepare( $query, ...$args ) { return $query; }
	public function get_var( $q ) { return null; }
	public function get_row( $q, $output = null ) { return null; }
	public function get_results( $q, $output = null ) { return []; }
	public function insert( $t, $data ) { $this->inserted[] = [ $t, $data ]; return 1; }
	public function update( $t, $data, $where ) { return 1; }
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

require_once BXW_PATH . 'includes/class-bxw-activator.php';
require_once BXW_PATH . 'includes/class-bxw-utils.php';
require_once BXW_PATH . 'includes/class-bxw-settings.php';
require_once BXW_PATH . 'includes/class-bxw-logger.php';
require_once BXW_PATH . 'includes/class-bxw-api-client.php';
require_once BXW_PATH . 'includes/class-bxw-webhook-receiver.php';
require_once BXW_PATH . 'includes/class-bxw-bot-data-api.php';
require_once BXW_PATH . 'includes/class-bxw-assistant-widget.php';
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
assert_ok( 10 === $render_prio, 'Widget renders at wp_footer priority 10 (before footer JS prio 20)' );
ob_start();
BXW_Assistant_Widget::render_widget();
$widget_html = ob_get_clean();
assert_ok( false !== strpos( $widget_html, 'translate="no"' ), 'Widget AI badge has translate="no"' );
assert_ok( false !== strpos( $widget_html, 'id="bxw-assistant-launcher"' ), 'Widget renders launcher ID' );

// 2. Filter hides widget cleanly
add_filter( 'ballx_watbot_show_assistant_widget', function () { return false; } );
assert_ok( false === BXW_Assistant_Widget::is_enabled(), 'ballx_watbot_show_assistant_widget filter hides widget' );

// 3. Settings secret preservation + menu toggle persistence
BXW_Settings::save( [ 'partner_api_key' => 'real-secret-999', 'auto_register_account_menu' => '0' ] );
BXW_Settings::save( [ 'partner_api_key' => '***masked***' ] );
assert_ok( 'real-secret-999' === BXW_Settings::get( 'partner_api_key' ), 'Masked secret does not overwrite real key' );
assert_ok( '0' === BXW_Settings::get( 'auto_register_account_menu' ), 'Menu toggle persists cleanly' );
BXW_Settings::save( [ 'auto_register_account_menu' => '1' ] );

// 4. SQL table allowlist
assert_ok( 'wp_bxw_merchants' === BXW_Utils::allowed_table( 'wp_bxw_merchants' ), 'Allowlisted table accepted' );
assert_ok( '' === BXW_Utils::allowed_table( 'wp_users; DROP TABLE wp_users;' ), 'Malicious table rejected' );

// 5. Client IP sanitization
$_SERVER['HTTP_X_FORWARDED_FOR'] = '203.0.113.10, 10.0.0.1';
assert_ok( '203.0.113.10' === BXW_Utils::client_ip(), 'Valid IP extracted from forwarded header' );
$_SERVER['HTTP_X_FORWARDED_FOR'] = '<script>alert(1)</script>';
$_SERVER['REMOTE_ADDR']          = '198.51.100.7';
assert_ok( '198.51.100.7' === BXW_Utils::client_ip(), 'Invalid forwarded header ignored safely' );

// 6. HMAC verification (valid + tampered + expired)
$secret = 'whsec_test_abc';
$body   = '{"event":"merchant.whatsapp_connected"}';
$ts     = time();
$sig    = 't=' . $ts . ',v1=' . hash_hmac( 'sha256', $ts . '.' . $body, $secret );
assert_ok( true === BXW_Utils::verify_watbot_hmac( $body, $sig, $secret, 300 ), 'Valid HMAC passes' );
assert_ok( false === BXW_Utils::verify_watbot_hmac( $body . 'x', $sig, $secret, 300 ), 'Tampered HMAC rejected' );
$old_ts  = time() - 600;
$old_sig = 't=' . $old_ts . ',v1=' . hash_hmac( 'sha256', $old_ts . '.' . $body, $secret );
assert_ok( false === BXW_Utils::verify_watbot_hmac( $body, $old_sig, $secret, 300 ), 'Expired HMAC rejected' );

// 7. Webhook receiver rejects bad signature & accepts valid signature
BXW_Settings::save( [ 'webhook_secret' => $secret ] );
$bad_req = new WP_REST_Request( [ 'x-watbot-signature' => 't=1,v1=bad' ], [], $body );
assert_ok( 401 === BXW_Webhook_Receiver::handle_webhook( $bad_req )->status, 'Webhook rejects invalid HMAC with 401' );
$ok_req = new WP_REST_Request( [ 'x-watbot-signature' => $sig, 'x-watbot-delivery-id' => 'del_1' ], [], $body );
assert_ok( 200 === BXW_Webhook_Receiver::handle_webhook( $ok_req )->status, 'Webhook accepts valid HMAC with 200' );

// 8. Multi-role Portal ("Mouth & Ear") — Non-Dokan vs Dual-Role
$GLOBALS['_bxw_is_seller'] = false;
$dest_non_seller = BXW_Portal::get_user_destinations( 42 );
assert_ok( 1 === count( $dest_non_seller ) && 'my_account' === $dest_non_seller[0]['context'], 'Non-Dokan user gets Minha Conta destination' );

$GLOBALS['_bxw_is_seller'] = true;
$dest_dual = BXW_Portal::get_user_destinations( 42 );
assert_ok( 2 === count( $dest_dual ), 'Dual-role user gets BOTH Dokan and Minha Conta destinations' );

// 9. Minha Conta menu item insertion & EAR filter hiding
$items = [ 'dashboard' => 'Painel', 'customer-logout' => 'Sair' ];
$with_bxw = BXW_Portal::maybe_add_account_menu_item( $items );
assert_ok( isset( $with_bxw['whatsapp-pro'] ), 'Minha Conta menu adds whatsapp-pro item by default' );
assert_ok( 'customer-logout' === array_key_last( $with_bxw ), 'whatsapp-pro inserted above Sair (logout)' );

add_filter( 'ballx_watbot_register_account_menu', function () { return false; } );
$hidden = BXW_Portal::maybe_add_account_menu_item( $items );
assert_ok( ! isset( $hidden['whatsapp-pro'] ), 'BALLX Menu da Conta filter cleanly suppresses auto menu item' );

// 10. Bot Data API auth (admin cap + bot key)
$GLOBALS['_bxw_caps'] = [];
BXW_Settings::save( [ 'bot_api_key' => 'bot-secret-xyz' ] );
$unauth = new WP_REST_Request( [ 'x-ballx-bot-key' => 'wrong' ] );
assert_ok( is_wp_error( BXW_Bot_Data_Api::authorize_request( $unauth ) ), 'Bot API rejects invalid key' );
$auth_ok = new WP_REST_Request( [ 'x-ballx-bot-key' => 'bot-secret-xyz' ] );
assert_ok( true === BXW_Bot_Data_Api::authorize_request( $auth_ok ), 'Bot API accepts valid key' );
$GLOBALS['_bxw_caps'] = [ 'bxw_manage_watbot' => true ];
assert_ok( true === BXW_Bot_Data_Api::authorize_request( $unauth ), 'Bot API accepts bxw_manage_watbot cap for diagnostics' );

echo "\nALL {$pass} v2.0.0 PHP CONTRACT TESTS PASSED!\n";
