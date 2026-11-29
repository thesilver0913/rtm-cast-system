<!--
	指令の画面の新規通告作成のダイアログ。宛先は列車（複数可。候補は WebCTC の走行中の列車とダイヤの列車）か区間（起点と終点の駅）。
	種別は着変（駅と着線）・徐行（区間と速度）・抑止・臨時停車・臨時通過・行先変更（駅）・その他（件名と本文）。
	区間の宛先は徐行（範囲は宛先の区間）とその他のみ。駅の候補は宛先の列車の駅。
	通告者は左の帯で選択中の名前（issuer）。送信はルートが実施（onsubmit）。複数の列車は列車ごとに 1 件ずつ作成
-->
<script lang="ts">
	import type { NoticeInput } from '../core/notice-hub.ts';
	import type { NoticeKind } from '../core/types.ts';

	let {
		open,
		trains,
		stationsOf,
		allStations,
		issuer,
		onsubmit,
		onclose
	}: {
		open: boolean;
		/** 宛先の候補（走行中を先頭） */
		trains: string[];
		/** 列車番号から駅の一覧（ダイヤにない列車は空） */
		stationsOf: (trainNo: string) => string[];
		/** 区間の両端の候補（駅マスタの全駅） */
		allStations: string[];
		/** 通告者（左の帯で選択中） */
		issuer: string;
		/** 送信（宛先の列車ごとに 1 件）。失敗時は例外（文言を表示） */
		onsubmit: (inputs: NoticeInput[]) => Promise<void>;
		onclose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;
	/** 追加済みの宛先と、入力中の列車番号 */
	let targets = $state<string[]>([]);
	let draft = $state('');
	let targetType = $state<'train' | 'section'>('train');
	let from = $state('');
	let to = $state('');
	type KindType = 'trackChange' | 'slow' | 'hold' | 'stop' | 'pass' | 'terminate' | 'other';
	const KINDS: [KindType, string][] = [
		['trackChange', '着変'],
		['slow', '徐行'],
		['hold', '抑止'],
		['stop', '臨時停車'],
		['pass', '臨時通過'],
		['terminate', '行先変更'],
		['other', 'その他']
	];
	let type = $state<KindType>('trackChange');
	let station = $state('');
	let track = $state('');
	let slowFrom = $state('');
	let slowTo = $state('');
	let kmh = $state<number | null>(null);
	let title = $state('');
	let body = $state('');
	let sending = $state(false);
	let error = $state('');

	$effect(() => {
		if (open && !dialog.open) {
			draft = station = track = title = body = error = from = to = slowFrom = slowTo = '';
			kmh = null;
			targets = [];
			type = 'trackChange';
			targetType = 'train';
			dialog.showModal();
		}
		if (!open && dialog.open) dialog.close();
	});

	/** 宛先の確定分。入力中の列車番号も含める（空白・読点の区切りで複数可） */
	const all = $derived([...new Set([...targets, ...draft.split(/[\s,、，]+/).filter(Boolean)])]);
	function add() {
		targets = all;
		draft = '';
	}
	// 駅の候補は宛先の列車の駅の和
	const stations = $derived([...new Set(all.flatMap(stationsOf))]);
	// 区間の宛先は徐行とその他のみ
	const kinds = $derived(targetType === 'section' ? KINDS.filter(([k]) => k === 'slow' || k === 'other') : KINDS);
	const kindType = $derived(kinds.some(([k]) => k === type) ? type : 'other');
	const hasStation = $derived(['trackChange', 'hold', 'stop', 'pass', 'terminate'].includes(kindType));
	const filled = (...v: string[]) => v.every((x) => x.trim() !== '');
	const targetValid = $derived(
		targetType === 'train' ? all.length > 0 : from.trim() !== '' && to.trim() !== '' && from.trim() !== to.trim()
	);
	const count = $derived(targetType === 'train' ? all.length : 1);
	const kmhValid = $derived(kmh !== null && Number.isInteger(kmh) && kmh >= 5 && kmh <= 160);
	const valid = $derived(
		targetValid &&
			(kindType === 'other'
				? filled(title, body)
				: kindType === 'slow'
					? kmhValid && (targetType === 'section' || (filled(slowFrom, slowTo) && slowFrom.trim() !== slowTo.trim()))
					: filled(station) && (kindType !== 'trackChange' || filled(track)))
	);

	function makeKind(): NoticeKind {
		switch (kindType) {
			case 'trackChange':
				return { type: 'trackChange', stationId: station, station, track };
			case 'slow':
				// 区間の宛先では範囲は宛先の区間（サーバーでも上書き）
				return targetType === 'section'
					? { type: 'slow', from, to, kmh: kmh ?? 0 }
					: { type: 'slow', from: slowFrom, to: slowTo, kmh: kmh ?? 0 };
			case 'hold':
			case 'terminate':
				return { type: kindType, stationId: station, station };
			case 'stop':
			case 'pass':
				return { type: 'stopChange', stationId: station, station, stop: kindType === 'stop' };
			case 'other':
				return { type: 'other', title, body };
		}
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		sending = true;
		error = '';
		try {
			const kind = makeKind();
			await onsubmit(
				targetType === 'train'
					? all.map((trainNo) => ({ target: { type: 'train', trainNo }, kind, issuer }))
					: [{ target: { type: 'section', from, to }, kind, issuer }]
			);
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
		<p class="by">通告者　{issuer}</p>
		<div class="field" role="radiogroup" aria-label="宛先">
			<span class="name">宛先</span>
			<div class="types">
				<button type="button" class:on={targetType === 'train'} aria-pressed={targetType === 'train'} onclick={() => (targetType = 'train')}>列車</button>
				<button type="button" class:on={targetType === 'section'} aria-pressed={targetType === 'section'} onclick={() => (targetType = 'section')}>区間</button>
			</div>
		</div>
		{#if targetType === 'section'}
			<div class="field">
				<span class="name">区間（区間を通る全列車に通告）</span>
				<div class="adder">
					<input bind:value={from} list="notice-all-stations" autocomplete="off" aria-label="起点の駅" placeholder="起点" />
					<span class="tilde" aria-hidden="true">〜</span>
					<input bind:value={to} list="notice-all-stations" autocomplete="off" aria-label="終点の駅" placeholder="終点" />
				</div>
			</div>
			<datalist id="notice-all-stations">
				{#each allStations as s (s)}<option value={s}></option>{/each}
			</datalist>
		{:else}
			<div class="field">
				<label class="name" for="notice-train">宛先の列車番号（複数可。列車ごとに 1 件ずつ作成）</label>
				{#if targets.length}
					<ul class="targets" aria-label="追加済みの宛先">
						{#each targets as t (t)}
							<li>
								<span>{t}</span>
								<button type="button" aria-label="{t} を宛先から除外" onclick={() => (targets = targets.filter((x) => x !== t))}>
									<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
				<div class="adder">
					<input
						id="notice-train"
						bind:value={draft}
						list="notice-trains"
						autocomplete="off"
						onkeydown={(e) => {
							if (e.key === 'Enter' && draft.trim()) {
								e.preventDefault();
								add();
							}
						}}
					/>
					<button type="button" class="add" disabled={!draft.trim()} onclick={add}>追加</button>
				</div>
			</div>
			<datalist id="notice-trains">
				{#each trains as t (t)}<option value={t}></option>{/each}
			</datalist>
		{/if}
		<div class="field" role="radiogroup" aria-label="通告種別">
			<span class="name">通告種別</span>
			<div class="types">
				{#each kinds as [k, label] (k)}
					<button type="button" class:on={kindType === k} aria-pressed={kindType === k} onclick={() => (type = k)}>{label}</button>
				{/each}
			</div>
		</div>
		{#if hasStation}
			<label class="field">
				<span class="name">{kindType === 'terminate' ? '新しい終着駅' : '駅'}</span>
				<input bind:value={station} list="notice-stations" autocomplete="off" required />
			</label>
			<datalist id="notice-stations">
				{#each stations as s (s)}<option value={s}></option>{/each}
			</datalist>
			{#if kindType === 'trackChange'}
				<label class="field">
					<span class="name">着線</span>
					<input bind:value={track} autocomplete="off" placeholder="例 下1" required />
				</label>
			{/if}
		{:else if kindType === 'slow'}
			{#if targetType === 'train'}
				<div class="field">
					<span class="name">徐行の区間</span>
					<div class="adder">
						<input bind:value={slowFrom} list="notice-slow-stations" autocomplete="off" aria-label="徐行の起点の駅" placeholder="起点" />
						<span class="tilde" aria-hidden="true">〜</span>
						<input bind:value={slowTo} list="notice-slow-stations" autocomplete="off" aria-label="徐行の終点の駅" placeholder="終点" />
					</div>
				</div>
				<datalist id="notice-slow-stations">
					{#each allStations as s (s)}<option value={s}></option>{/each}
				</datalist>
			{/if}
			<label class="field">
				<span class="name">速度（km/h 以下。5〜160）</span>
				<input type="number" bind:value={kmh} min="5" max="160" step="1" inputmode="numeric" placeholder="例 25" required />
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
			<button type="submit" class="primary" disabled={!valid || sending}>{sending ? '送信中' : count > 1 ? `${count} 件を送信` : '送信'}</button>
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
	.by {
		margin: 0;
		text-box: trim-both cap alphabetic;
		font-size: 15px;
		color: var(--color-ink-secondary);
	}
	.tilde {
		align-self: center;
		font-size: 18px;
	}
	.targets {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.targets li {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 4px 0 14px;
		border-radius: 8px;
		background: var(--color-dispatch-row);
	}
	.targets span {
		display: block;
		text-box: trim-both cap alphabetic;
		font-size: 18px;
		font-weight: 600;
	}
	.targets button {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: none;
		background: none;
	}
	.targets svg {
		width: 18px;
		height: 18px;
	}
	.targets path {
		stroke: var(--color-bg);
		stroke-width: 2;
		stroke-linecap: round;
	}
	.adder {
		display: flex;
		gap: 10px;
	}
	.add {
		flex: none;
		width: 88px;
		border: none;
		border-radius: 8px;
		background: var(--color-blue);
		color: var(--color-text);
		font: inherit;
		font-size: 17px;
		font-weight: 700;
	}
	.add:disabled {
		background: var(--color-dispatch-row);
		color: var(--color-ink-secondary);
	}
	.types {
		display: flex;
		flex-wrap: wrap;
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
		min-width: 120px;
		padding: 0 16px;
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
