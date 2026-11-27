import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-auto';
import { withPwa } from '@vite-pwa/sveltekit';

// WebCTC の URL は .env.local の WEBCTC_URL に書く（公開リポジトリに載せない。例は .env.example）。
// 開発サーバーとプレビューは /api をそこへ中継し、画面と同じオリジンにする（WebCTC は CORS を返さない）
export default defineConfig(({ mode }) => {
	const webctc = loadEnv(mode, process.cwd(), '').WEBCTC_URL;
	const proxy = webctc ? { '/api': { target: webctc, changeOrigin: true } } : undefined;
	return {
		server: { proxy },
		preview: { proxy },
		plugins: [
			withPwa(
				{
					compilerOptions: {
						// Svelte 6 までは明示が必要（node_modules 以外を runes モードにする）
						runes: ({ filename }) =>
							filename.split(/[/\\]/).includes('node_modules') ? undefined : true
					},
					// ponytail: 配信先が決まったら adapter を差し替える（M7）
					adapter: adapter()
				},
				{
					// manifest と Service Worker を絶対パスで出す（相対だと /dev/sample などの下の階層で解決を誤る）
					base: '/',
					registerType: 'autoUpdate',
					// SvelteKit は HTML を Vite で変換しないので、登録スクリプトは +layout.svelte で出す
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
						// node 環境では Svelte がサーバー向けにコンパイルされ、$effect は動かない。購読は画面で確かめる
						include: ['src/**/*.{test,spec}.{js,ts}']
					}
				}
			]
		}
	};
});
