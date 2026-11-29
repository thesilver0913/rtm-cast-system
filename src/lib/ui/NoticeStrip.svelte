<script lang="ts">
	import { sortNotices } from '../core/derive.ts';
	import type { Notice } from '../core/types.ts';
	import NoticeCard from './NoticeCard.svelte';

	let {
		notices,
		selectedNoticeId,
		ontap
	}: { notices: Notice[]; selectedNoticeId: string | null; ontap: (notice: Notice) => void } = $props();

	const sorted = $derived(sortNotices(notices));
</script>

<!-- 通告なしの時は欄を畳み、文言と下向きの矢印のみ（実機の観察）。空いた高さはレーンへ -->
{#if sorted.length === 0}
	<section class="empty" aria-label="通告">
		<span>受信している通告はありません</span>
		<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 6 8 10.5 12.5 6" /></svg>
	</section>
{:else}
	<section class="strip" aria-label="通告">
		{#each sorted as notice, i (notice.id)}
			<NoticeCard {notice} large={i === 0} selected={notice.id === selectedNoticeId} ontap={() => ontap(notice)} />
		{/each}
	</section>
{/if}

<style>
	.empty {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 6px;
		padding: 18px 14px;
		color: var(--color-text-secondary);
	}
	.empty span {
		display: block;
		text-box: trim-both cap alphabetic;
		font-size: 16px;
		font-weight: 600;
	}
	.empty svg {
		width: 16px;
		height: 16px;
	}
	.empty path {
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.strip {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		height: 270px;
		box-sizing: border-box;
		padding: 18px 14px;
		overflow-x: auto;
		background: var(--color-surface-1);
	}
</style>
