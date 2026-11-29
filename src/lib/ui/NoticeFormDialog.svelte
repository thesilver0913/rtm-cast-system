<!--
	指令の画面の新規通告作成のダイアログ。宛先の列車番号（候補は WebCTC の走行中の列車とダイヤの列車）、
	種別（着変 = 着線変更 / その他 = 件名と本文）。着変の駅の候補は宛先の列車の停車駅。送信はルートが実施（onsubmit）
-->
<script lang="ts">
	import type { NoticeInput } from '../core/notice-hub.ts';

	let {
		open,
		trains,
		stationsOf,
		onsubmit,
		onclose
	}: {
		open: boolean;
		/** 宛先の候補（走行中を先頭） */
		trains: string[];
		/** 列車番号から停車駅の一覧（ダイヤにない列車は空） */
		stationsOf: (trainNo: string) => string[];
		/** 送信。失敗時は例外（文言を表示） */
		onsubmit: (input: NoticeInput) => Promise<void>;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;
	let trainNo = $state('');
	let type = $state<'trackChange' | 'other'>('trackChange');
	let station = $state('');
	let track = $state('');
	let title = $state('');
	let body = $state('');
	let sending = $state(false);
	let error = $state('');

	$effect(() => {
		if (open && !dialog.open) {
			trainNo = station = track = title = body = error = '';
			type = 'trackChange';
			dialog.showModal();
		}
		if (!open && dialog.open) dialog.close();
	});

	const stations = $derived(stationsOf(trainNo.trim()));
	const valid = $derived(
		trainNo.trim() !== '' && (type === 'trackChange' ? station.trim() !== '' && track.trim() !== '' : title.trim() !== '' && body.trim() !== '')
	);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		sending = true;
		error = '';
		try {
			await onsubmit({
				trainNo,
				kind: type === 'trackChange' ? { type, stationId: station, station, track } : { type, title, body }
			});
			dialog.close();
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			sending = false;
		}
	}
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="notice-form-title">
	<form onsubmit={submit}>
		<h2 id="notice-form-title">新規通告作成</h2>
		<label class="field">
			<span class="name">宛先の列車番号</span>
			<input bind:value={trainNo} list="notice-trains" autocomplete="off" required />
		</label>
		<datalist id="notice-trains">
			{#each trains as t (t)}<option value={t}></option>{/each}
		</datalist>
		<div class="field" role="radiogroup" aria-label="通告種別">
			<span class="name">通告種別</span>
			<div class="types">
				<button type="button" class:on={type === 'trackChange'} aria-pressed={type === 'trackChange'} onclick={() => (type = 'trackChange')}>着変</button>
				<button type="button" class:on={type === 'other'} aria-pressed={type === 'other'} onclick={() => (type = 'other')}>その他</button>
			</div>
		</div>
		{#if type === 'trackChange'}
			<label class="field">
				<span class="name">駅</span>
				<input bind:value={station} list="notice-stations" autocomplete="off" required />
			</label>
			<datalist id="notice-stations">
				{#each stations as s (s)}<option value={s}></option>{/each}
			</datalist>
			<label class="field">
				<span class="name">着線</span>
				<input bind:value={track} autocomplete="off" placeholder="例 下1" required />
			</label>
		{:else}
			<label class="field">
				<span class="name">件名</span>
				<input bind:value={title} autocomplete="off" maxlength="40" placeholder="例 運転規制" required />
			</label>
			<label class="field">
				<span class="name">本文</span>
				<textarea bind:value={body} rows="4" maxlength="400" required></textarea>
			</label>
		{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<div class="buttons">
			<button type="button" class="secondary" onclick={() => dialog.close()}>閉じる</button>
			<button type="submit" class="primary" disabled={!valid || sending}>{sending ? '送信中' : '送信'}</button>
		</div>
	</form>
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
	form {
		display: grid;
		gap: 22px;
	}
	h2,
	.name,
	.error,
	button {
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	h2 {
		font-size: 24px;
		font-weight: 700;
	}
	.field {
		display: grid;
		gap: 12px;
	}
	.name {
		display: block;
		font-size: 15px;
		font-weight: 600;
		color: var(--color-ink-secondary);
	}
	input,
	textarea {
		box-sizing: border-box;
		width: 100%;
		padding: 12px 14px;
		border: 1px solid var(--color-ink-secondary);
		border-radius: 8px;
		background: var(--color-text);
		color: var(--color-bg);
		font: inherit;
		font-size: 18px;
	}
	.types {
		display: flex;
		gap: 10px;
	}
	.types button {
		padding: 14px 22px;
		border: 2px solid var(--color-ink-secondary);
		border-radius: 8px;
		background: var(--color-text);
		color: var(--color-bg);
		font: inherit;
		font-size: 17px;
		font-weight: 600;
	}
	.types button.on {
		border-color: var(--color-blue);
		background: var(--color-blue);
		color: var(--color-text);
	}
	.error {
		font-size: 15px;
		font-weight: 600;
		color: var(--color-red);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
	}
	.buttons button {
		width: 120px;
		height: 52px;
		border: none;
		border-radius: 10px;
		font: inherit;
		font-size: 18px;
		font-weight: 700;
	}
	.secondary {
		background: var(--color-dispatch-row);
		color: var(--color-bg);
	}
	.primary {
		background: var(--color-blue);
		color: var(--color-text);
	}
	.primary:disabled {
		background: var(--color-dispatch-row);
		color: var(--color-ink-secondary);
	}
</style>
