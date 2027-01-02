<?php
/**
 * BALLX 7.2.0 — ENVIO DO REPASSE DA SELL TECH (USDT na Polygon)
 *
 * Peça separada (ramificação): o extrato (35%/65%) continua no BXW_Admin;
 * aqui fica só o ENVIO do repasse, igual a um painel de carro:
 *   - "Gerado" = hodômetro: tudo o que a Sell Tech já ganhou (nunca zera);
 *   - "A repassar" = contador parcial: gerado − já enviado. Cada envio subtrai.
 *
 * Registrar um envio (só a BALLX): valor em R$ comprado, cotação do dólar do dia,
 * US$ calculado, hash da transação USDT (link no Polygonscan) e comprovante opcional.
 * A Sell Tech recebe um e-mail e, no painel restrito dela, aperta "Confirmar recebimento".
 *
 * Ouvidos: 'bxw_payout_topo' (topo da aba Repasse Sell Tech, para admin e para a Sell Tech).
 * Bocas:   'bxw_repasse_enviado' ( $id, $dados ), 'bxw_repasse_confirmado' ( $id, $user_id ).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Repasse_Envio {

	const DB_VERSAO  = '1';
	const OPT_DB     = 'bxw_repasse_db';
	const OPT_EMAIL  = 'bxw_repasse_email';   // e-mail da Sell Tech que recebe o aviso
	const SCAN_TX    = 'https://polygonscan.com/tx/';


	/* ===== INÍCIO BLOCO 1 — LIGAR E TABELA ===== */
	public static function init() {
		add_action( 'admin_init', [ __CLASS__, 'criar_tabela' ] );
		add_action( 'bxw_payout_topo', [ __CLASS__, 'tela' ] );
		add_action( 'admin_post_bxw_repasse_registrar', [ __CLASS__, 'handle_registrar' ] );
		add_action( 'admin_post_bxw_repasse_confirmar', [ __CLASS__, 'handle_confirmar' ] );
	}

	public static function tabela() {
		global $wpdb;
		return $wpdb->prefix . 'bxw_repasse_envios';
	}

	public static function criar_tabela() {
		if ( get_option( self::OPT_DB ) === self::DB_VERSAO ) {
			return;
		}
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$t   = self::tabela();
		$cc  = $wpdb->get_charset_collate();
		$sql = "CREATE TABLE {$t} (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			enviado_em DATETIME NOT NULL,
			valor_brl DECIMAL(12,2) NOT NULL DEFAULT 0.00,
			cotacao DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
			valor_usd DECIMAL(12,2) NOT NULL DEFAULT 0.00,
			tx_hash VARCHAR(80) NOT NULL DEFAULT '',
			comprovante_url VARCHAR(255) NOT NULL DEFAULT '',
			observacao VARCHAR(255) NOT NULL DEFAULT '',
			status VARCHAR(20) NOT NULL DEFAULT 'enviado',
			criado_por BIGINT UNSIGNED NOT NULL DEFAULT 0,
			confirmado_em DATETIME NULL DEFAULT NULL,
			confirmado_por BIGINT UNSIGNED NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			KEY enviado_em (enviado_em)
		) {$cc};";
		dbDelta( $sql );
		update_option( self::OPT_DB, self::DB_VERSAO, false );
	}
	/* ===== FIM BLOCO 1 ===== */


	/* ===== INÍCIO BLOCO 2 — CONTADORES (HODÔMETRO E PARCIAL) ===== */
	/**
	 * @return array [ gerado_total, enviado_total, a_repassar, receita_ano, gerado_ano, enviado_ano, usd_ano ]
	 */
	public static function contadores() {
		global $wpdb;
		$ledger = BXW_Utils::allowed_table( BXW_Activator::payout_ledger_table() );
		$envios = self::tabela();
		$ano    = wp_date( 'Y' );

		$gerado_total = 0.0;
		$gerado_ano   = 0.0;
		$receita_ano  = 0.0;
		if ( '' !== $ledger ) {
			// Só lançamentos comerciais (teste/staging não entra), igual aos totais do extrato.
			$base = "FROM %i WHERE status <> 'non_commercial' AND entry_type <> 'staging_test'";
			$gerado_total = (float) $wpdb->get_var( $wpdb->prepare( "SELECT COALESCE(SUM(sell_tech_share_brl),0) {$base}", $ledger ) ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$linha        = $wpdb->get_row( $wpdb->prepare( "SELECT COALESCE(SUM(sell_tech_share_brl),0) AS st, COALESCE(SUM(gross_brl),0) AS bruto {$base} AND period_month LIKE %s", $ledger, $ano . '-%' ), ARRAY_A ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$gerado_ano   = (float) ( $linha['st'] ?? 0 );
			$receita_ano  = (float) ( $linha['bruto'] ?? 0 );
		}

		$enviado_total = (float) $wpdb->get_var( $wpdb->prepare( 'SELECT COALESCE(SUM(valor_brl),0) FROM %i', $envios ) );
		$linha_ano     = $wpdb->get_row( $wpdb->prepare( 'SELECT COALESCE(SUM(valor_brl),0) AS brl, COALESCE(SUM(valor_usd),0) AS usd FROM %i WHERE YEAR(enviado_em) = %d', $envios, (int) $ano ), ARRAY_A );

		return [
			'gerado_total'  => $gerado_total,
			'enviado_total' => $enviado_total,
			'a_repassar'    => max( 0, round( $gerado_total - $enviado_total, 2 ) ),
			'receita_ano'   => $receita_ano,
			'gerado_ano'    => $gerado_ano,
			'enviado_ano'   => (float) ( $linha_ano['brl'] ?? 0 ),
			'usd_ano'       => (float) ( $linha_ano['usd'] ?? 0 ),
			'ano'           => $ano,
		];
	}

	private static function lista( $limite = 50 ) {
		global $wpdb;
		return (array) $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i ORDER BY enviado_em DESC, id DESC LIMIT %d', self::tabela(), (int) $limite ), ARRAY_A );
	}

	private static function usd( $v ) {
		return 'US$ ' . number_format( (float) $v, 2, ',', '.' );
	}

	private static function link_tx( $hash ) {
		$hash = (string) $hash;
		return preg_match( '/^0x[a-fA-F0-9]{64}$/', $hash ) ? self::SCAN_TX . $hash : '';
	}
	/* ===== FIM BLOCO 2 ===== */


	/* ===== INÍCIO BLOCO 3 — TELA (TOPO DA ABA REPASSE) ===== */
	public static function tela() {
		$admin = BXW_Admin::can_manage();
		$c     = self::contadores();
		$lista = self::lista();
		$msg   = isset( $_GET['bxw_repasse'] ) ? sanitize_key( wp_unslash( $_GET['bxw_repasse'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$err   = isset( $_GET['bxw_repasse_err'] ) ? sanitize_text_field( wp_unslash( $_GET['bxw_repasse_err'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		?>
		<div class="bxw-admin-card" style="border-left:4px solid #f5b400;">
			<h2><?php echo esc_html( $admin ? 'Envio do repasse Sell Tech (USDT · Polygon)' : 'Payouts sent by BALLX (USDT · Polygon)' ); ?></h2>

			<?php if ( 'ok' === $msg ) : ?>
				<div class="notice notice-success inline"><p><?php echo esc_html( 'Repasse registrado. A Sell Tech recebeu o e-mail com o hash.' ); ?></p></div>
			<?php elseif ( 'confirmado' === $msg ) : ?>
				<div class="notice notice-success inline"><p><?php echo esc_html( $admin ? 'Recebimento confirmado.' : 'Receipt confirmed. Thank you!' ); ?></p></div>
			<?php elseif ( '' !== $err ) : ?>
				<div class="notice notice-error inline"><p><?php echo esc_html( $err ); ?></p></div>
			<?php endif; ?>

			<div class="bxw-kpi-grid">
				<div class="bxw-kpi-card"><span><?php echo esc_html( $admin ? 'Receita ' . $c['ano'] : 'Revenue ' . $c['ano'] ); ?></span><strong><?php echo esc_html( BXW_Utils::format_brl( $c['receita_ano'] ) ); ?></strong></div>
				<div class="bxw-kpi-card"><span><?php echo esc_html( $admin ? 'Sell Tech gerado ' . $c['ano'] : 'Sell Tech earned ' . $c['ano'] ); ?></span><strong><?php echo esc_html( BXW_Utils::format_brl( $c['gerado_ano'] ) ); ?></strong></div>
				<div class="bxw-kpi-card"><span><?php echo esc_html( $admin ? 'Repassado ' . $c['ano'] : 'Paid ' . $c['ano'] ); ?></span><strong><?php echo esc_html( BXW_Utils::format_brl( $c['enviado_ano'] ) . ' • ' . self::usd( $c['usd_ano'] ) ); ?></strong></div>
				<div class="bxw-kpi-card"><span><?php echo esc_html( $admin ? 'Gerado total (nunca zera)' : 'Total earned (all time)' ); ?></span><strong><?php echo esc_html( BXW_Utils::format_brl( $c['gerado_total'] ) ); ?></strong></div>
				<div class="bxw-kpi-card" style="border-color:#f5b400;"><span><?php echo esc_html( $admin ? 'A repassar agora' : 'Pending payout' ); ?></span><strong><?php echo esc_html( BXW_Utils::format_brl( $c['a_repassar'] ) ); ?></strong></div>
			</div>

			<?php if ( $admin ) : ?>
				<h3 style="margin-top:18px;">Registrar um envio</h3>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" enctype="multipart/form-data">
					<input type="hidden" name="action" value="bxw_repasse_registrar" />
					<?php wp_nonce_field( 'bxw_repasse_registrar' ); ?>
					<table class="form-table">
						<tr>
							<th scope="row"><label for="bxw_rp_brl">Valor em R$ comprado</label></th>
							<td><input id="bxw_rp_brl" name="valor_brl" type="text" inputmode="decimal" value="<?php echo esc_attr( number_format( $c['a_repassar'], 2, ',', '' ) ); ?>" class="regular-text" required />
								<p class="description">Vem preenchido com o "A repassar". Pode enviar menos: o que faltar continua no contador.</p></td>
						</tr>
						<tr>
							<th scope="row"><label for="bxw_rp_cot">Cotação do dólar (R$ por US$)</label></th>
							<td><input id="bxw_rp_cot" name="cotacao" type="text" inputmode="decimal" placeholder="5,70" class="regular-text" required />
								<p class="description">Valor em dólar: <strong id="bxw_rp_usd">—</strong></p></td>
						</tr>
						<tr>
							<th scope="row"><label for="bxw_rp_hash">Hash da transação (USDT Polygon)</label></th>
							<td><input id="bxw_rp_hash" name="tx_hash" type="text" placeholder="0x…" class="large-text code" required pattern="0x[a-fA-F0-9]{64}" /></td>
						</tr>
						<tr>
							<th scope="row"><label for="bxw_rp_comp">Comprovante (opcional)</label></th>
							<td><input id="bxw_rp_comp" name="comprovante" type="file" accept=".pdf,.jpg,.jpeg,.png" />
								<p class="description">PDF ou imagem. Vai anexado no e-mail para a Sell Tech.</p></td>
						</tr>
						<tr>
							<th scope="row"><label for="bxw_rp_email">E-mail da Sell Tech</label></th>
							<td><input id="bxw_rp_email" name="email" type="email" value="<?php echo esc_attr( (string) get_option( self::OPT_EMAIL, '' ) ); ?>" class="regular-text" />
								<p class="description">Fica salvo para os próximos envios.</p></td>
						</tr>
						<tr>
							<th scope="row"><label for="bxw_rp_obs">Observação (opcional)</label></th>
							<td><input id="bxw_rp_obs" name="observacao" type="text" maxlength="200" placeholder="Ex.: repasse de dezembro" class="regular-text" /></td>
						</tr>
					</table>
					<?php submit_button( 'Registrar envio e avisar a Sell Tech', 'primary', 'submit', false, [ 'onclick' => "return confirm('Confirmar o registro deste repasse?');" ] ); ?>
				</form>
				<script>
				( function () {
					var b = document.getElementById( 'bxw_rp_brl' ), c = document.getElementById( 'bxw_rp_cot' ), o = document.getElementById( 'bxw_rp_usd' );
					function n( v ) { v = String( v || '' ).replace( /\./g, '' ).replace( ',', '.' ); return parseFloat( v ) || 0; }
					function calc() { var r = n( b.value ), t = n( c.value ); o.textContent = ( r > 0 && t > 0 ) ? 'US$ ' + ( r / t ).toFixed( 2 ).replace( '.', ',' ) : '—'; }
					b.addEventListener( 'input', calc ); c.addEventListener( 'input', calc ); calc();
				} )();
				</script>
			<?php endif; ?>

			<h3 style="margin-top:18px;"><?php echo esc_html( $admin ? 'Envios' : 'Payout history' ); ?></h3>
			<?php if ( empty( $lista ) ) : ?>
				<p class="description"><?php echo esc_html( $admin ? 'Nenhum envio registrado ainda.' : 'No payouts yet.' ); ?></p>
			<?php else : ?>
				<table class="widefat striped">
					<thead><tr>
						<th><?php echo esc_html( $admin ? 'Data' : 'Date' ); ?></th>
						<th>R$</th>
						<th><?php echo esc_html( $admin ? 'Cotação' : 'Rate' ); ?></th>
						<th>US$ (USDT)</th>
						<th><?php echo esc_html( $admin ? 'Transação' : 'Transaction' ); ?></th>
						<th><?php echo esc_html( $admin ? 'Comprovante' : 'Receipt' ); ?></th>
						<th><?php echo esc_html( $admin ? 'Situação' : 'Status' ); ?></th>
						<th></th>
					</tr></thead>
					<tbody>
					<?php foreach ( $lista as $r ) : ?>
						<?php $tx = self::link_tx( $r['tx_hash'] ); ?>
						<tr>
							<td><?php echo esc_html( wp_date( 'd/m/Y H:i', strtotime( $r['enviado_em'] . ' UTC' ) ) ); ?><?php if ( '' !== $r['observacao'] ) : ?><br /><small><?php echo esc_html( $r['observacao'] ); ?></small><?php endif; ?></td>
							<td><?php echo esc_html( BXW_Utils::format_brl( $r['valor_brl'] ) ); ?></td>
							<td><?php echo esc_html( number_format( (float) $r['cotacao'], 4, ',', '.' ) ); ?></td>
							<td><strong><?php echo esc_html( self::usd( $r['valor_usd'] ) ); ?></strong></td>
							<td><?php if ( $tx ) : ?><a href="<?php echo esc_url( $tx ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( substr( $r['tx_hash'], 0, 10 ) . '…' . substr( $r['tx_hash'], -6 ) ); ?></a><?php else : ?><code><?php echo esc_html( $r['tx_hash'] ); ?></code><?php endif; ?></td>
							<td><?php if ( '' !== $r['comprovante_url'] ) : ?><a href="<?php echo esc_url( $r['comprovante_url'] ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( $admin ? 'Ver' : 'View' ); ?></a><?php else : ?>—<?php endif; ?></td>
							<td>
								<?php if ( 'confirmado' === $r['status'] ) : ?>
									<span style="color:#0a7a2f;font-weight:700;"><?php echo esc_html( $admin ? 'Confirmado pela Sell Tech' : 'Confirmed' ); ?></span><br /><small><?php echo esc_html( $r['confirmado_em'] ? wp_date( 'd/m/Y H:i', strtotime( $r['confirmado_em'] . ' UTC' ) ) : '' ); ?></small>
								<?php else : ?>
									<span style="color:#b26a00;font-weight:700;"><?php echo esc_html( $admin ? 'Enviado' : 'Sent' ); ?></span>
								<?php endif; ?>
							</td>
							<td>
								<?php if ( 'confirmado' !== $r['status'] && current_user_can( 'bxw_view_payout' ) && ! $admin ) : ?>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" onsubmit="return confirm('Confirm you received this payout?');">
										<input type="hidden" name="action" value="bxw_repasse_confirmar" />
										<input type="hidden" name="id" value="<?php echo esc_attr( (string) $r['id'] ); ?>" />
										<?php wp_nonce_field( 'bxw_repasse_confirmar' ); ?>
										<button type="submit" class="button button-primary">Confirm receipt</button>
									</form>
								<?php endif; ?>
							</td>
						</tr>
					<?php endforeach; ?>
					</tbody>
				</table>
			<?php endif; ?>
		</div>
		<?php
	}
	/* ===== FIM BLOCO 3 ===== */


	/* ===== INÍCIO BLOCO 4 — REGISTRAR ENVIO (SÓ BALLX) ===== */
	private static function numero( $v ) {
		$v = trim( (string) $v );
		if ( false !== strpos( $v, ',' ) ) {
			$v = str_replace( '.', '', $v );
			$v = str_replace( ',', '.', $v );
		}
		return (float) preg_replace( '/[^0-9.]/', '', $v );
	}

	private static function volta( $args, $admin ) {
		$base = $admin
			? add_query_arg( [ 'page' => BXW_Admin::MENU_SLUG, 'tab' => 'payout' ], admin_url( 'admin.php' ) )
			: add_query_arg( [ 'page' => BXW_Admin::PAYOUT_SLUG ], admin_url( 'admin.php' ) );
		wp_safe_redirect( add_query_arg( $args, $base ) );
		exit;
	}

	public static function handle_registrar() {
		if ( ! BXW_Admin::can_manage() || ! check_admin_referer( 'bxw_repasse_registrar' ) ) {
			wp_die( esc_html__( 'Unauthorized', 'ballx-watbot-connect' ), 403 );
		}
		self::criar_tabela();

		$brl     = round( self::numero( wp_unslash( $_POST['valor_brl'] ?? '' ) ), 2 );
		$cotacao = round( self::numero( wp_unslash( $_POST['cotacao'] ?? '' ) ), 4 );
		$hash    = trim( sanitize_text_field( wp_unslash( $_POST['tx_hash'] ?? '' ) ) );
		$obs     = sanitize_text_field( wp_unslash( $_POST['observacao'] ?? '' ) );
		$email   = sanitize_email( wp_unslash( $_POST['email'] ?? '' ) );

		if ( $brl <= 0 || $cotacao <= 0 ) {
			self::volta( [ 'bxw_repasse_err' => rawurlencode( 'Preencha o valor em R$ e a cotação do dólar.' ) ], true );
		}
		if ( ! preg_match( '/^0x[a-fA-F0-9]{64}$/', $hash ) ) {
			self::volta( [ 'bxw_repasse_err' => rawurlencode( 'Hash inválido: tem que começar com 0x e ter 66 caracteres.' ) ], true );
		}

		global $wpdb;
		$existe = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM %i WHERE tx_hash = %s LIMIT 1', self::tabela(), $hash ) );
		if ( $existe ) {
			self::volta( [ 'bxw_repasse_err' => rawurlencode( 'Este hash já foi registrado.' ) ], true );
		}

		if ( is_email( $email ) ) {
			update_option( self::OPT_EMAIL, $email, false );
		}

		// Comprovante (opcional)
		$comp_url  = '';
		$comp_path = '';
		if ( ! empty( $_FILES['comprovante']['name'] ) ) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
			$up = wp_handle_upload(
				$_FILES['comprovante'], // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
				[
					'test_form' => false,
					'mimes'     => [ 'pdf' => 'application/pdf', 'jpg|jpeg' => 'image/jpeg', 'png' => 'image/png' ],
				]
			);
			if ( ! empty( $up['error'] ) ) {
				self::volta( [ 'bxw_repasse_err' => rawurlencode( 'Erro no comprovante: ' . $up['error'] ) ], true );
			}
			$comp_url  = (string) ( $up['url'] ?? '' );
			$comp_path = (string) ( $up['file'] ?? '' );
		}

		$usd   = round( $brl / $cotacao, 2 );
		$dados = [
			'enviado_em'      => gmdate( 'Y-m-d H:i:s' ),
			'valor_brl'       => $brl,
			'cotacao'         => $cotacao,
			'valor_usd'       => $usd,
			'tx_hash'         => $hash,
			'comprovante_url' => $comp_url,
			'observacao'      => $obs,
			'status'          => 'enviado',
			'criado_por'      => get_current_user_id(),
		];
		$wpdb->insert( self::tabela(), $dados );
		$id = (int) $wpdb->insert_id;

		BXW_Logger::write( 'repasse_enviado', 'Repasse Sell Tech registrado.', [ 'id' => $id, 'brl' => $brl, 'usd' => $usd ], 'info' );
		do_action( 'bxw_repasse_enviado', $id, $dados );

		self::email( $dados, $comp_path );

		self::volta( [ 'bxw_repasse' => 'ok' ], true );
	}

	/** E-mail para a Sell Tech (em inglês). */
	private static function email( $d, $anexo = '' ) {
		$para = (string) get_option( self::OPT_EMAIL, '' );
		if ( ! is_email( $para ) ) {
			return;
		}
		$c    = self::contadores();
		$tx   = self::link_tx( $d['tx_hash'] );
		$link = add_query_arg( [ 'page' => BXW_Admin::PAYOUT_SLUG ], admin_url( 'admin.php' ) );

		$texto = "Hello Sell Tech team,\n\n"
			. "BALLX has sent your WatBot revenue share payout.\n\n"
			. '- Amount: ' . self::usd( $d['valor_usd'] ) . " in USDT (Polygon)\n"
			. '- BRL amount: ' . BXW_Utils::format_brl( $d['valor_brl'] ) . "\n"
			. '- Exchange rate: R$ ' . number_format( (float) $d['cotacao'], 4, ',', '.' ) . " per US$\n"
			. '- Transaction: ' . ( $tx ? $tx : $d['tx_hash'] ) . "\n"
			. ( '' !== $d['observacao'] ? '- Note: ' . $d['observacao'] . "\n" : '' )
			. '- Pending after this payout: ' . BXW_Utils::format_brl( $c['a_repassar'] ) . "\n\n"
			. "Please confirm the receipt in your BALLX panel:\n" . $link . "\n\n"
			. "Thank you for the partnership.\nBALLX";

		wp_mail( $para, 'BALLX payout sent — ' . self::usd( $d['valor_usd'] ) . ' USDT', $texto, [], ( '' !== $anexo && file_exists( $anexo ) ) ? [ $anexo ] : [] );
	}
	/* ===== FIM BLOCO 4 ===== */


	/* ===== INÍCIO BLOCO 5 — SELL TECH CONFIRMA O RECEBIMENTO ===== */
	public static function handle_confirmar() {
		if ( ! current_user_can( 'bxw_view_payout' ) || ! check_admin_referer( 'bxw_repasse_confirmar' ) ) {
			wp_die( esc_html__( 'Unauthorized', 'ballx-watbot-connect' ), 403 );
		}
		$id = isset( $_POST['id'] ) ? absint( $_POST['id'] ) : 0;
		if ( $id > 0 ) {
			global $wpdb;
			$wpdb->update(
				self::tabela(),
				[ 'status' => 'confirmado', 'confirmado_em' => gmdate( 'Y-m-d H:i:s' ), 'confirmado_por' => get_current_user_id() ],
				[ 'id' => $id, 'status' => 'enviado' ]
			);
			BXW_Logger::write( 'repasse_confirmado', 'Sell Tech confirmou o recebimento do repasse.', [ 'id' => $id, 'user_id' => get_current_user_id() ], 'info' );
			do_action( 'bxw_repasse_confirmado', $id, get_current_user_id() );
		}
		self::volta( [ 'bxw_repasse' => 'confirmado' ], BXW_Admin::can_manage() );
	}
	/* ===== FIM BLOCO 5 ===== */
}