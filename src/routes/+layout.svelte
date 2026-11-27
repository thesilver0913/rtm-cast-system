<script lang="ts">
	import '#lib/ui/colors.css';
	import { pwaInfo } from 'virtual:pwa-info';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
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
		font-family: -apple-system, 'SF Pro Text', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', system-ui, sans-serif;
		font-variant-numeric: tabular-nums;
		-webkit-font-smoothing: antialiased;
	}
</style>
