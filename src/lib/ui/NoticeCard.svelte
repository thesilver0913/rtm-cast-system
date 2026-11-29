<script lang="ts">
	import { noticeText } from '../core/notice-hub.ts';
	import type { Notice } from '../core/types.ts';

	let {
		notice,
		large,
		selected,
		ontap
	}: { notice: Notice; large: boolean; selected: boolean; ontap: () => void } = $props();

	const STATUS = { unacked: '未受領', acking: '送信中', acked: '受領済' } as const;
</script>

<button type="button" class="card" class:large class:selected class:slow={notice.kind.type === 'slow'} aria-pressed={selected} onclick={ontap}>
	<span class="status {notice.status}">{STATUS[notice.status]}</span>
	<span class="number">第{notice.number}号</span>
	{#if notice.kind.type === 'trackChange'}
		<span class="kind">着発線変更</span>
		<span class="body">{notice.kind.station}<br />{notice.kind.track}</span>
	{:else}
		{@const t = noticeText(notice.kind)}
		<span class="kind">{t.title}</span>
		<span class="body">{t.body}</span>
		{#if notice.kind.type === 'slow'}
			<span class="speed" aria-label="徐行 {notice.kind.kmh} キロ">{notice.kind.kmh}</span>
		{/if}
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
	/* 徐行は黄色の枠（実機の観察）。選択中は青を優先 */
	.card.slow {
		border-color: var(--color-yellow);
	}
	.card.selected {
		border-color: var(--color-blue);
	}
	/* 円の中の数字は字の高さで上下を均等に（高さは字の高さ + 上下の余白 = 40px） */
	.speed {
		display: block;
		flex: none;
		width: 40px;
		padding: calc((40px - 1cap) / 2) 0;
		text-box: trim-both cap alphabetic;
		text-align: center;
		margin-top: auto;
		border-radius: 50%;
		background: var(--color-yellow);
		color: var(--color-bg);
		font-size: 17px;
		font-weight: 700;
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
