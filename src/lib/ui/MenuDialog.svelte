<!-- ヘッダーのアイコン（通知・設定・状態）から開くダイアログ（docs/spec.md 6 章） -->
<script lang="ts" module>
	export type MenuKind = 'notices' | 'settings' | 'status';
	/** 発車予告のチャイムの選択肢（設定で切り替え。音源は static/） */
	export const CHIMES = [
		{ label: 'チャイム 1', note: 'マリンバ、3 回', src: '/departure-chime.mp3' },
		{ label: 'チャイム 2', note: '1 回', src: '/departure-chime-2.mp3' }
	] as const;
</script>

<script lang="ts">
	import { noticeText } from '../core/notice-hub.ts';
	import { clockSourceAt, sortNotices } from '../core/derive.ts';
	import type { Notice, TripState } from '../core/types.ts';

	let {
		kind,
		trip,
		liveText,
		liveOn,
		ontapnotice,
		ontrain,
		onlivetoggle,
		autoOn = false,
		onautotoggle,
		chime = 0,
		onchimetoggle,
		onclose
	}: {
		kind: MenuKind | null;
		trip: TripState;
		/** WebCTC の状態の文言（ルートが決定） */
		liveText: string;
		liveOn: boolean;
		ontapnotice: (notice: Notice) => void;
		/** 行路・列車の再選択。なければ非表示 */
		ontrain?: () => void;
		/** WebCTC の使用の切り替え。なければ非表示 */
		onlivetoggle?: () => void;
		autoOn?: boolean;
		/** 自動送り（発車の自動記録）の切り替え。なければ非表示 */
		onautotoggle?: () => void;
		/** 発車予告のチャイム（CHIMES の番号） */
		chime?: number;
		/** チャイムの切り替え（次の選択肢へ）。なければ非表示 */
		onchimetoggle?: () => void;
		onclose: () => void;
	} = $props();

	const TITLE = { notices: '通告の一覧', settings: '設定', status: '状態' } as const;
	const STATUS = { unacked: '未受領', acking: '送信中', acked: '受領済' } as const;

	let dialog: HTMLDialogElement;
	$effect(() => {
		if (kind && !dialog.open) dialog.showModal();
		if (!kind && dialog.open) dialog.close();
	});

	const text = (n: Notice) => `${noticeText(n.kind).title} ${noticeText(n.kind).body}`;
	// 時計の取得元は開いた時点の値（状態のダイアログは短時間の確認用）
	const clockText = $derived(
		clockSourceAt(trip.clock, Date.now()) === 'server' ? 'サーバーと同期' : '端末時計（サーバーと未同期）'
	);
	const act = (f: () => void) => () => {
		dialog.close();
		f();
	};
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="menu-title">
	{#if kind}
		<h2 id="menu-title">{TITLE[kind]}</h2>
		{#if kind === 'notices'}
			{#if trip.notices.length === 0}
				<p class="empty">通告なし</p>
			{:else}
				<ul class="rows">
					{#each sortNotices(trip.notices) as n (n.id)}
						<li>
							<button type="button" class="row" class:selected={n.id === trip.selectedNoticeId} onclick={act(() => ontapnotice(n))}>
								<span class="main">第{n.number}号　{STATUS[n.status]}</span>
								<span class="sub">{text(n)}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		{:else if kind === 'settings'}
			<ul class="rows">
				{#if ontrain}
					<li><button type="button" class="row" onclick={act(ontrain)}><span class="main">行路・列車の再選択</span></button></li>
				{/if}
				{#if onlivetoggle}
					<li>
						<button type="button" class="row" onclick={act(onlivetoggle)}>
							<span class="main">WebCTC の使用　{liveOn ? '使用中' : '不使用'}</span>
							<span class="sub">{liveOn ? '押下で不使用に切り替え（開発用の操作で位置を動かす場合）' : '押下で使用に切り替え'}</span>
						</button>
					</li>
				{/if}
				{#if onautotoggle}
					<li>
						<button type="button" class="row" onclick={act(onautotoggle)}>
							<span class="main">自動送り　{autoOn ? '使用中' : '不使用'}</span>
							<span class="sub">{autoOn
									? '停車・発車とも自動で記録（駅の近傍での停止と、動き出し）'
									: '停車は自動、発車は「次へ」で記録'}。WebCTC の使用中のみ動作。誤記録は「戻る」で取り消し</span>
						</button>
					</li>
				{/if}
				{#if onchimetoggle}
					{@const next = CHIMES[(chime + 1) % CHIMES.length]}
					<li>
						<button type="button" class="row" onclick={act(onchimetoggle)}>
							<span class="main">発車予告のチャイム　{CHIMES[chime].label}（{CHIMES[chime].note}）</span>
							<span class="sub">押下で{next.label}（{next.note}）に切り替え。発時刻の 20 秒前に鳴動</span>
						</button>
					</li>
				{/if}
			</ul>
		{:else}
			<dl class="rows">
				<div class="row"><dt class="main">WebCTC</dt><dd class="sub">{liveText}</dd></div>
				<div class="row">
					<dt class="main">測位</dt>
					<dd class="sub">{trip.position.valid ? `可（折れ線からの離隔 ${trip.position.accuracy} m）` : '不可'}</dd>
				</div>
				<div class="row"><dt class="main">時計</dt><dd class="sub">{clockText}</dd></div>
			</dl>
		{/if}
		<div class="buttons">
			<button type="button" class="close" onclick={() => dialog.close()}>閉じる</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: 520px;
		max-height: 80dvh;
		overflow-y: auto;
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
	.empty {
		margin: 24px 0 0;
		text-box: trim-both cap alphabetic;
		font-size: 17px;
		color: var(--color-text-secondary);
	}
	.rows {
		display: grid;
		gap: 10px;
		margin: 24px 0 0;
		padding: 0;
		list-style: none;
	}
	.row {
		display: block;
		width: 100%;
		box-sizing: border-box;
		padding: 18px 20px;
		border: 3px solid transparent;
		border-radius: 12px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		text-align: left;
	}
	.row.selected {
		border-color: var(--color-blue);
	}
	.main,
	.sub {
		display: block;
		margin: 0;
		text-box: trim-both cap alphabetic;
	}
	.main {
		font-size: 18px;
		font-weight: 600;
	}
	.sub {
		margin-top: 12px;
		font-size: 15px;
		line-height: 1.5;
		color: var(--color-text-secondary);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		margin-top: 24px;
	}
	.close {
		width: 112px;
		height: 54px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 10px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: 18px;
		font-weight: 600;
	}
</style>
