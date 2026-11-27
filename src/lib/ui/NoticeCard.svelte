<script lang="ts">
	import type { Notice } from '../core/types.ts';

	let { notice, large, selected }: { notice: Notice; large: boolean; selected: boolean } = $props();

	const STATUS = { unacked: '未受領', acking: '送信中', acked: '受領済' } as const;
</script>

<article class="card" class:large class:selected>
	<span class="status {notice.status}">{STATUS[notice.status]}</span>
	<p class="number">第{notice.number}号</p>
	{#if notice.kind.type === 'trackChange'}
		<p class="kind">着発線変更</p>
		<p class="body">{notice.kind.station}<br />{notice.kind.track}</p>
	{:else}
		<p class="kind">{notice.kind.title}</p>
		<p class="body">{notice.kind.body}</p>
	{/if}
</article>

<style>
	.card {
		flex: none;
		width: 120px;
		height: 160px;
		box-sizing: border-box;
		padding: 12px 14px;
		border: 3px solid transparent;
		border-radius: 12px;
		background: var(--color-surface-2);
		overflow: hidden;
	}
	.card.large {
		width: 150px;
		height: 196px;
	}
	.card.selected {
		border-color: var(--color-blue);
	}
	p {
		margin: 0;
	}
	.status {
		display: inline-block;
		padding: 5px 6px;
		border-radius: 4px;
		text-box: trim-both cap alphabetic;
		font-size: 12px;
		color: var(--color-text-secondary);
	}
	.status.unacked {
		background: var(--color-red);
		color: var(--color-text);
	}
	.number,
	.kind {
		margin-top: 10px;
		font-size: 14px;
		color: var(--color-text-secondary);
	}
	.body {
		margin-top: 10px;
		font-size: 17px;
		line-height: 1.5;
	}
</style>
