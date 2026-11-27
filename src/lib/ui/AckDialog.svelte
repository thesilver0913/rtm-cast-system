<!-- 通告の受領の確認ダイアログ。「受領」を押したときだけ受領する（docs/spec.md 1 章） -->
<script lang="ts">
	import type { Notice } from '../core/types.ts';

	let { notice, onack, onclose }: { notice: Notice | null; onack: () => void; onclose: () => void } = $props();

	let dialog: HTMLDialogElement;
	$effect(() => {
		if (notice && !dialog.open) dialog.showModal();
		if (!notice && dialog.open) dialog.close();
	});
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="ack-title">
	{#if notice}
		<h2 id="ack-title">第{notice.number}号を受領しますか</h2>
		{#if notice.kind.type === 'trackChange'}
			<p class="body">着発線変更 {notice.kind.station} {notice.kind.track}</p>
		{:else}
			<p class="body">{notice.kind.title} {notice.kind.body}</p>
		{/if}
		<div class="buttons">
			<button type="button" class="close" onclick={() => dialog.close()}>閉じる</button>
			<button type="button" class="ack" onclick={onack}>受領</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: 440px;
		box-sizing: border-box;
		padding: 28px;
		border: none;
		border-radius: 16px;
		background: var(--color-surface-1);
		color: var(--color-text);
	}
	dialog::backdrop {
		background: color-mix(in srgb, var(--color-bg) 70%, transparent);
	}
	h2 {
		margin: 0;
		text-box: trim-both cap alphabetic;
		font-size: 22px;
		font-weight: 700;
	}
	.body {
		margin: 20px 0 0;
		text-box: trim-both cap alphabetic;
		font-size: 17px;
		line-height: 1.5;
		color: var(--color-text-secondary);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
		margin-top: 28px;
	}
	button {
		height: 54px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 10px;
		font: inherit;
		font-size: 18px;
		font-weight: 600;
		color: var(--color-text);
	}
	.close {
		width: 112px;
		background: var(--color-surface-2);
	}
	.ack {
		width: 160px;
		background: var(--color-blue);
	}
</style>
