<?php
/**
 * BALLX 7.3.0 — FOTOS DOS PRODUTOS DO BOT (planos e pacotes de IA)
 *
 * Peça separada (ramificação): o BXW_Subscription continua criando os produtos
 * (planos Pro/Business e pacotes +1.000 … +10.000 respostas). Aqui fica só a FOTO.
 *
 * As imagens vêm dentro do plugin (assets/img/produtos). Na primeira vez, cada uma
 * entra na Biblioteca de Mídia e vira a foto do produto. Não passa pelo formulário
 * do Dokan (que pede marca), então nada é publicado na vitrine: os produtos
 * continuam escondidos do catálogo como sempre.
 *
 * Só coloca a foto quando o produto está SEM foto (ou com uma foto antiga deste
 * plugin). Se o admin trocar a foto à mão, a dele fica.
 *
 * Ouvidos: admin_init (confere de 5 em 5 minutos) e added_post_meta (produto novo
 *          do bot acabou de ser marcado → confere no próximo admin).
 * Boca:    'bxw_foto_produto_aplicada' ( $product_id, $chave ).
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class BXW_Produto_Fotos {

	const PASTA   = 'assets/img/produtos/';
	const META    = '_bxw_foto_chave';      // fica na imagem: qual foto do bot ela é
	const TRAVA   = 'bxw_fotos_conferidas'; // transient: não conferir a cada página

	/* ===== INÍCIO BLOCO 1 — LIGAR ===== */
	public static function init() {
		add_action( 'admin_init', [ __CLASS__, 'conferir' ], 30 );
		add_action( 'added_post_meta', [ __CLASS__, 'produto_novo' ], 10, 3 );
	}

	public static function produto_novo( $meta_id, $post_id, $meta_key ) {
		if ( BXW_Subscription::META_ITEM_TYPE === $meta_key ) {
			delete_transient( self::TRAVA );
		}
	}
	/* ===== FIM BLOCO 1 — LIGAR ===== */


	/* ===== INÍCIO BLOCO 2 — QUAL FOTO PARA QUAL PRODUTO ===== */
	private static function arquivos() {
		return [
			'pack-1000'      => 'bxw-pack-1000.jpg',
			'pack-2000'      => 'bxw-pack-2000.jpg',
			'pack-3000'      => 'bxw-pack-3000.jpg',
			'pack-10000'     => 'bxw-pack-10000.jpg',
			'plano-pro'      => 'bxw-plano-pro.jpg',
			'plano-business' => 'bxw-plano-business.jpg',
		];
	}

	private static function chave_do_produto( $product_id ) {
		$tipo = (string) get_post_meta( $product_id, BXW_Subscription::META_ITEM_TYPE, true );
		if ( 'ai_pack' === $tipo ) {
			return 'pack-' . (int) get_post_meta( $product_id, BXW_Subscription::META_CREDITS, true );
		}
		if ( 'plan' === $tipo ) {
			return 'business' === get_post_meta( $product_id, BXW_Subscription::META_PLAN_TIER, true ) ? 'plano-business' : 'plano-pro';
		}
		return '';
	}
	/* ===== FIM BLOCO 2 — QUAL FOTO PARA QUAL PRODUTO ===== */


	/* ===== INÍCIO BLOCO 3 — CONFERIR E COLOCAR AS FOTOS ===== */
	public static function conferir() {
		if ( ! current_user_can( 'manage_options' ) || get_transient( self::TRAVA ) ) {
			return;
		}
		set_transient( self::TRAVA, 1, 5 * MINUTE_IN_SECONDS );

		$ids = get_posts(
			[
				'post_type'      => 'product',
				'post_status'    => 'any',
				'fields'         => 'ids',
				'posts_per_page' => 50,
				'meta_key'       => BXW_Subscription::META_ITEM_TYPE, // phpcs:ignore
			]
		);

		foreach ( $ids as $product_id ) {
			$chave = self::chave_do_produto( $product_id );
			if ( '' === $chave || ! isset( self::arquivos()[ $chave ] ) ) {
				continue;
			}

			// Já tem foto? Só troca se for uma foto antiga deste plugin com outra chave.
			$atual = (int) get_post_thumbnail_id( $product_id );
			if ( $atual ) {
				$chave_atual = (string) get_post_meta( $atual, self::META, true );
				if ( '' === $chave_atual || $chave_atual === $chave ) {
					continue;
				}
			}

			$foto = self::imagem( $chave );
			if ( $foto ) {
				set_post_thumbnail( $product_id, $foto );
				do_action( 'bxw_foto_produto_aplicada', (int) $product_id, $chave );
			}
		}
	}

	/**
	 * Devolve o ID da imagem na Biblioteca de Mídia.
	 * Se ainda não foi enviada, envia agora (uma vez só).
	 */
	private static function imagem( $chave ) {
		$ja = get_posts(
			[
				'post_type'   => 'attachment',
				'post_status' => 'inherit',
				'fields'      => 'ids',
				'numberposts' => 1,
				'meta_key'    => self::META,   // phpcs:ignore
				'meta_value'  => $chave,       // phpcs:ignore
			]
		);
		if ( $ja ) {
			return (int) $ja[0];
		}

		$nome    = self::arquivos()[ $chave ];
		$caminho = BXW_PATH . self::PASTA . $nome;
		if ( ! file_exists( $caminho ) ) {
			return 0;
		}

		$envio = wp_upload_bits( $nome, null, file_get_contents( $caminho ) ); // phpcs:ignore
		if ( ! empty( $envio['error'] ) ) {
			return 0;
		}

		$id = wp_insert_attachment(
			[
				'post_mime_type' => 'image/jpeg',
				'post_title'     => 'BALLX I.A. Sports — ' . $chave,
				'post_status'    => 'inherit',
			],
			$envio['file']
		);
		if ( ! $id || is_wp_error( $id ) ) {
			return 0;
		}

		require_once ABSPATH . 'wp-admin/includes/image.php';
		wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $envio['file'] ) );
		update_post_meta( $id, self::META, $chave );
		update_post_meta( $id, '_wp_attachment_image_alt', 'BALLX I.A. Sports' );

		return (int) $id;
	}
	/* ===== FIM BLOCO 3 — CONFERIR E COLOCAR AS FOTOS ===== */
}