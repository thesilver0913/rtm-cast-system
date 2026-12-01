<!--
	指令の画面のアップデートのダイアログ。稼働中のバージョンと最新のリリース、リリースノート（原文）、アップデートの可否、進行状況。
	アップデートは確認の後、ルートがアダプタ経由で開始（server/update.ts）
-->
<script lang="ts">
	import { formatDateJst } from '../core/derive.ts';
	import type { VersionInfo } from '../core/release.ts';

	let {
		open,
		version,
		onstart,
		onclose
	}: {
		open: boolean;
		version: VersionInfo | null;
		/** アップデートの開始。失敗時は例外（文言を表示） */
		onstart: (tag: string) => Promise<void>;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;
	let confirming = $state(false);
	let error = $state('');
	$effect(() => {
		if (open && !dialog.open) {
			confirming = false;
			error = '';
			dialog.showModal();
		}
		if (!open && dialog.open) dialog.close();
	});

	const latest = $derived(version?.latest ?? null);
	const phase = $derived(version?.update.state ?? 'idle');
	const busy = $derived(phase === 'running' || phase === 'restarting');

	async function start() {
		if (!latest) return;
		if (!confirming) {
			confirming = true;
			return;
		}
		try {
			error = '';
			await onstart(latest.tag);
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
		confirming = false;
	}
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="update-title">
	{#if version}
		<h2 id="update-title">アップデート</h2>
		<dl>
			<div><dt>稼働中</dt><dd>v{version.current}</dd></div>
			<div><dt>最新</dt><dd>{latest ? `${latest.tag}（${formatDateJst(latest.publishedAt)}）` : 'リリースなし'}</dd></div>
		</dl>
		{#if latest && version.newer}
			<!-- 左寄せの複数行のため、面と文字の箱を分離（左右の均衡の検査の対象外） -->
			<div class="notes"><pre>{latest.body || 'リリースノートなし'}</pre></div>
		{/if}
		{#if phase === 'running'}
			<p class="info" role="status">アップデート中（{version.update.message}）。完了まで 1〜2 分、その間は画面の取得不可</p>
		{:else if phase === 'restarting'}
			<p class="info" role="status">再起動中。完了後に自動で再読み込み</p>
		{:else if phase === 'failed'}
			<p class="warn" role="alert">{version.update.message}</p>
		{/if}
		{#if version.newer && !version.updatable}<p class="warn">{version.reason}</p>{/if}
		{#if confirming}<p class="warn" role="alert">アップデート中は運転台の画面も取得不可。もう一度押すと開始</p>{/if}
		{#if error}<p class="warn" role="alert">{error}</p>{/if}
		<div class="buttons">
			{#if version.newer && version.updatable}
				<button type="button" class="primary" onclick={start} disabled={busy}>{confirming ? '開始の確定' : 'アップデート'}</button>
			{/if}
			<button type="button" class="secondary" onclick={() => dialog.close()}>閉じる</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: 560px;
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
	.info,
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
	.notes {
		max-height: 320px;
		overflow-y: auto;
		margin-top: 24px;
		padding: 16px;
		border-radius: 8px;
		background: var(--color-dispatch-row);
	}
	.notes pre {
		margin: 0;
		font: inherit;
		font-size: 16px;
		line-height: 1.6;
		white-space: pre-wrap;
		text-box: trim-both cap alphabetic;
	}
	.info,
	.warn {
		margin-top: 24px;
		font-size: 15px;
		font-weight: 600;
	}
	.warn {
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
	.primary {
		background: var(--color-blue);
		color: var(--color-text);
	}
	.primary:disabled {
		background: var(--color-dispatch-row);
		color: var(--color-ink-secondary);
	}
	.secondary {
		background: var(--color-dispatch-row);
		color: var(--color-bg);
	}
</style>
