<!--
	指令の画面のダイヤの切り替えのダイアログ。使用中のダイヤと、切り替えのできるダイヤ（dias.csv）の一覧。
	切り替えは確認（2 回の押下）の後、ルートがアダプタ経由で実施（server/index.ts の /dia）。
	運転台には次の行路の選択から反映（運転中の列車は継続）
-->
<script lang="ts">
	import type { DiaEntry } from '../adapters/master-source.ts';

	let {
		open,
		dias,
		active,
		onswitch,
		onclose
	}: {
		open: boolean;
		/** 切り替えのできるダイヤ（dias.csv） */
		dias: DiaEntry[];
		/** 使用中のダイヤの ID */
		active: string | null;
		/** 切り替え。失敗時は例外（文言を表示） */
		onswitch: (id: string) => Promise<void>;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;
	let chosen = $state<string | null>(null);
	let confirming = $state(false);
	let sending = $state(false);
	let error = $state('');
	$effect(() => {
		if (open && !dialog.open) {
			chosen = active;
			confirming = false;
			error = '';
			dialog.showModal();
		}
		if (!open && dialog.open) dialog.close();
	});

	const activeName = $derived(dias.find((d) => d.id === active)?.name ?? '未設定');
	const changed = $derived(chosen !== null && chosen !== active);

	function choose(id: string) {
		chosen = id;
		confirming = false;
		error = '';
	}

	async function submit() {
		if (!chosen || !changed) return;
		if (!confirming) {
			confirming = true;
			return;
		}
		sending = true;
		try {
			error = '';
			await onswitch(chosen);
			dialog.close();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		}
		sending = false;
		confirming = false;
	}
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="dia-title">
	<h2 id="dia-title">ダイヤの切り替え</h2>
	<dl>
		<div><dt>使用中</dt><dd>{activeName}</dd></div>
	</dl>
	<div class="choices" role="radiogroup" aria-label="ダイヤ">
		{#each dias as d (d.id)}
			<button type="button" role="radio" aria-checked={chosen === d.id} class:on={chosen === d.id} onclick={() => choose(d.id)}>
				<span>{d.name}</span>
			</button>
		{/each}
	</div>
	<p class="info">運転台には次の行路の選択から反映。運転中の列車は継続</p>
	{#if confirming}<p class="warn" role="alert">もう一度押すと切り替え</p>{/if}
	{#if error}<p class="warn" role="alert">{error}</p>{/if}
	<div class="buttons">
		<button type="button" class="primary" onclick={submit} disabled={!changed || sending}>{confirming ? '切り替えの確定' : '切り替え'}</button>
		<button type="button" class="secondary" onclick={() => dialog.close()}>閉じる</button>
	</div>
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
	button span,
	.buttons button {
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	h2 {
		font-size: 24px;
		font-weight: 700;
	}
	dl {
		display: grid;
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
	.choices {
		display: grid;
		gap: 10px;
		margin-top: 24px;
	}
	.choices button {
		height: 60px;
		padding: 0 20px;
		border: none;
		border-radius: 10px;
		background: var(--color-dispatch-row);
		color: var(--color-bg);
		font: inherit;
		font-size: 19px;
		font-weight: 700;
		text-align: left;
	}
	.choices button span {
		display: block;
	}
	.choices button.on {
		background: var(--color-blue);
		color: var(--color-text);
	}
	.info,
	.warn {
		margin-top: 24px;
		font-size: 15px;
		font-weight: 600;
	}
	.info {
		color: var(--color-ink-secondary);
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
