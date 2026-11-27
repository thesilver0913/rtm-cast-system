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

<section class="strip" aria-label="通告">
	{#each sorted as notice, i (notice.id)}
		<NoticeCard {notice} large={i === 0} selected={notice.id === selectedNoticeId} ontap={() => ontap(notice)} />
	{/each}
</section>

<style>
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
