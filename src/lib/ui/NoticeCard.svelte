<script lang="ts">
	import type { Notice } from '../core/types.ts';

	let {
		notice,
		large,
		selected,
		ontap
	}: { notice: Notice; large: boolean; selected: boolean; ontap: () => void } = $props();

	const STATUS = { unacked: '未受領', acking: '送信中', acked: '受領済' } as const;
</script>

<button type="button" class="card" class:large class:selected aria-pressed={selected} onclick={ontap}>
	<span class="status {notice.status}">{STATUS[notice.status]}</span>
	<span class="number">第{notice.number}号</span>
	{#if notice.kind.type === 'trackChange'}
		<span class="kind">着発線変更</span>
		<span class="body">{notice.kind.station}<br />{notice.kind.track}</span>
	{:else}
		<span class="kind">{notice.kind.title}</span>
		<span class="body">{notice.kind.body}</span>
	{/if}
</button>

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
		font: inherit;
		color: var(--color-text);
		text-align: left;
		/* ボタンは中身を上下中央に配置するため、上から積む */
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.card.large {
		width: 150px;
		height: 100%;
	}
	.card.selected {
		border-color: var(--color-blue);
	}
	.number,
	.kind,
	.body {
		display: block;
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
