<!--
	指令の画面の通告の詳細のダイアログ。内容・宛先・通告者・作成と受領の時刻（区間の通告は受領した列車ごと）、
	取り消し（確認の後、ルートが実施）。
	訂正は取り消しと新規作成で代替
-->
<script lang="ts">
	import { formatDateTimeJst } from '../core/derive.ts';
	import { noticeText, targetText } from '../core/notice-hub.ts';
	import type { ServerNotice } from '../core/types.ts';

	let {
		notice,
		oncancel,
		onclose
	}: {
		notice: ServerNotice | null;
		/** 取り消し。失敗時は例外（文言を表示） */
		oncancel: (id: string) => Promise<void>;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;
	let confirming = $state(false);
	let error = $state('');
	$effect(() => {
		if (notice && !dialog.open) {
			confirming = false;
			error = '';
			dialog.showModal();
		}
		if (!notice && dialog.open) dialog.close();
	});

	const time = formatDateTimeJst;

	async function cancel() {
		if (!notice) return;
		if (!confirming) {
			confirming = true;
			return;
		}
		try {
			await oncancel(notice.id);
			dialog.close();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
	}
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="notice-detail-title">
	{#if notice}
		<h2 id="notice-detail-title">第{notice.number}号</h2>
		<dl>
			<div><dt>宛先</dt><dd>{notice.target.type === 'section' ? `区間 ${targetText(notice.target)}` : notice.target.trainNo}</dd></div>
			{#if notice.kind.type === 'trackChange'}
				<div><dt>通告種別</dt><dd>着発線変更</dd></div>
				<div><dt>駅・着線</dt><dd>{notice.kind.station}　{notice.kind.track}</dd></div>
			{:else}
				{@const t = noticeText(notice.kind)}
				<div><dt>件名</dt><dd>{t.title}</dd></div>
				<div><dt>本文</dt><dd class="body">{t.body}</dd></div>
			{/if}
			<div><dt>通告者</dt><dd>{notice.issuer}</dd></div>
			<div><dt>作成</dt><dd>{time(notice.issuedAt)}</dd></div>
			{#if notice.target.type === 'train'}
				{@const at = notice.acks[notice.target.trainNo]}
				<div><dt>受領</dt><dd>{at ? time(at) : '未受領'}</dd></div>
			{:else}
				<div>
					<dt>受領</dt>
					<dd>
						{#each Object.entries(notice.acks) as [t, at] (t)}<span class="ack">{t}　{time(at)}</span>{:else}受領の列車なし{/each}
					</dd>
				</div>
			{/if}
		</dl>
		{#if confirming}<p class="warn" role="alert">運転台の表示からも消去。もう一度の押下で取り消し</p>{/if}
		{#if error}<p class="warn" role="alert">{error}</p>{/if}
		<div class="buttons">
			<button type="button" class="danger" onclick={cancel}>{confirming ? '取り消しの確定' : '取り消し'}</button>
			<button type="button" class="secondary" onclick={() => dialog.close()}>閉じる</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: 520px;
		box-sizing: border-box;
		padding: 32px;
		border: none;
		border-radius: 14px;
		background: var(--color-text);
		color: var(--color-bg);
	}
	dialog::backdrop {
		background: color-mix(in srgb, var(--color-bg) 50%, transparent);
	}
	h2,
	dt,
	dd,
	.warn,
	button {
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	h2 {
		font-size: 24px;
		font-weight: 700;
	}
	dl {
		display: grid;
		gap: 20px;
		margin: 28px 0 0;
	}
	dl div {
		display: grid;
		grid-template-columns: 96px 1fr;
		gap: 12px;
	}
	dt {
		font-size: 15px;
		font-weight: 600;
		color: var(--color-ink-secondary);
	}
	dd {
		font-size: 18px;
	}
	.ack {
		display: block;
		text-box: trim-both cap alphabetic;
	}
	.ack + .ack {
		margin-top: 12px;
	}
	.body {
		white-space: pre-wrap;
		line-height: 1.5;
	}
	.warn {
		margin-top: 24px;
		font-size: 15px;
		font-weight: 600;
		color: var(--color-red);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
		margin-top: 28px;
	}
	.buttons button {
		min-width: 120px;
		height: 52px;
		padding: 0 18px;
		border: none;
		border-radius: 10px;
		font: inherit;
		font-size: 18px;
		font-weight: 700;
	}
	.danger {
		background: var(--color-red);
		color: var(--color-text);
	}
	.secondary {
		background: var(--color-dispatch-row);
		color: var(--color-bg);
	}
</style>
