import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { withPwa } from '@vite-pwa/sveltekit';

// WebCTC の URL は .env.local の WEBCTC_URL に記入（公開リポジトリには不掲載。例は .env.example）。
// 開発サーバーとプレビューは /api をそこへ中継し、画面と同一オリジン化（WebCTC は CORS 非対応）。
// /notices（通告の受け渡し）は手元の Worker（npx wrangler dev、ポート 8787）へ中継。docs/demo.md
export default defineConfig(({ mode }) => {
	const webctc = loadEnv(mode, process.cwd(), '').WEBCTC_URL;
	const proxy = {
		'/notices': 'http://localhost:8787',
		...(webctc ? { '/api': { target: webctc, changeOrigin: true } } : {})
	};
	return {
		server: { proxy },
		preview: { proxy },
		plugins: [
			withPwa(
				{
					compilerOptions: {
						// Svelte 6 までは明示が必要（node_modules 以外を runes モードに）
						runes: ({ filename }) =>
							filename.split(/[/\\]/).includes('node_modules') ? undefined : true
					},
					// ponytail: 配信先の決定後に adapter を差し替え（M7）
					adapter: adapter()
				},
				{
					// manifest と Service Worker を絶対パスで出力（相対では /dev/sample などの下の階層で解決を誤るため）
					base: '/',
					registerType: 'autoUpdate',
					// SvelteKit は HTML を Vite で変換しないため、登録スクリプトは +layout.svelte で出力
					injectRegister: 'script-defer',
					manifest: {
						name: '運転支援タブレット',
						short_name: '運転支援',
						lang: 'ja',
						display: 'standalone',
						orientation: 'portrait',
						background_color: '#000000',
						theme_color: '#000000',
						icons: []
					}
				}
			)
		],
		test: {
			expect: { requireAssertions: true },
			projects: [
				{
					extends: './vite.config.ts',
					test: {
						name: 'server',
						environment: 'node',
						// node 環境では Svelte がサーバー向けにコンパイルされ、$effect は動作しない。購読は画面で確認
						include: ['src/**/*.{test,spec}.{js,ts}']
					}
				}
			]
		}
	};
});
