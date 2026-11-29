<script lang="ts">
	import '@fontsource-variable/noto-sans-jp';
	import '#lib/ui/colors.css';
	import { pwaInfo } from 'virtual:pwa-info';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// 新しい Service Worker が制御を引き継いだら再読み込み（古いキャッシュの画面のまま残るのを防止）。
	// 初回の導入時（制御する SW がまだない）は再読み込みしない
	$effect(() => {
		const sw = navigator.serviceWorker;
		if (!sw?.controller) return;
		const reload = () => location.reload();
		sw.addEventListener('controllerchange', reload, { once: true });
		return () => sw.removeEventListener('controllerchange', reload);
	});
</script>

<svelte:head>
	{#if pwaInfo}
		{@html pwaInfo.webManifest.linkTag}
		{@html pwaInfo.registerSW?.scriptTag ?? ""}
	{/if}
</svelte:head>

{@render children()}

<style>
	:global(html, body) {
		margin: 0;
		background: var(--color-bg);
		color: var(--color-text);
		font-family: 'Noto Sans JP Variable', sans-serif;
		font-variant-numeric: tabular-nums;
		-webkit-font-smoothing: antialiased;
	}
</style>
