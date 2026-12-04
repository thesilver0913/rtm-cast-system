<!-- 運転支援の画面全体。TripStore を受理し、部品を配置。データの入口（サンプル・実マスタ）はルート側で決定 -->
<script lang="ts">
	import { correctedNowMs, departureChimeStopId, effectiveTrip, focusIndex, secondsOfDayAt, sectionSpeedRows } from '../core/derive.ts';
	import type { Notice } from '../core/types.ts';
	import type { TripStore } from '../state/trip.svelte.ts';
	import AckDialog from './AckDialog.svelte';
	import ActionBar from './ActionBar.svelte';
	import ContextBar from './ContextBar.svelte';
	import DevPanel from './DevPanel.svelte';
	import HeaderBar from './HeaderBar.svelte';
	import MenuDialog, { CHIMES, type MenuKind } from './MenuDialog.svelte';
	import NoticeStrip from './NoticeStrip.svelte';
	import PerspectiveLane from './PerspectiveLane.svelte';
	import RouteDiagram from './RouteDiagram.svelte';
	import TimetableStrip from './TimetableStrip.svelte';
	import { checkTextInsets } from './text-inset.ts';

	// ontrain: ヘッダーの列車番号のタップ（行路・列車の再選択）
	// liveMessage: WebCTC との照合の問題（列車なし・食い違いなど）。押下で onlive
	// liveText・liveOn・onlivetoggle: 状態と設定のダイアログでの WebCTC の表示と切り替え
	// autoOn・onautotoggle: 設定のダイアログでの自動送り（発車の自動記録）の切り替え
	// chime・onchimetoggle: 設定のダイアログでの発車予告のチャイムの切り替え（CHIMES の番号）
	// onstaff: 行先の左のボタンの押下（スタフの表示）
	let {
		store,
		ontrain,
		liveMessage = null,
		onlive,
		liveText = '不使用',
		liveOn = false,
		onlivetoggle,
		autoOn = false,
		onautotoggle,
		chime = 0,
		onchimetoggle,
		onstaff
	}: {
		store: TripStore;
		ontrain?: () => void;
		liveMessage?: string | null;
		onlive?: () => void;
		liveText?: string;
		liveOn?: boolean;
		onlivetoggle?: () => void;
		autoOn?: boolean;
		onautotoggle?: () => void;
		chime?: number;
		onchimetoggle?: () => void;
		onstaff?: () => void;
	} = $props();

	// 開発時とデモ版のみ、コンソールから位置や時計を送出して再描画を確認可能に
	// __checkTextInsets() は文字の余白の検査（src/lib/ui/text-inset.ts）
	$effect(() => {
		if (import.meta.env.DEV || import.meta.env.MODE === 'demo') Object.assign(globalThis, { __trip: store, __checkTextInsets: checkTextInsets });
	});

	const trip = $derived(store.state);
	// 通告を反映した表示（受領済みと選択中の通告。marks は駅の変更の印）
	const view = $derived(effectiveTrip(trip, trip.selectedNoticeId));
	const focus = $derived(focusIndex(view.trip.timetable, trip.position.kilopost, trip.actuals));
	// 補正後の現在時刻（停車中の発車の秒読み）。端末の時刻は画面側で計時（コアは時刻を引数で受理）
	let now = $state(Date.now());
	$effect(() => {
		const id = setInterval(() => (now = Date.now()), 250);
		return () => clearInterval(id);
	});
	const nowSec = $derived(secondsOfDayAt(correctedNowMs(trip.clock, now)));

	// 発車予告のチャイム（発時刻の 20 秒前、1 駅 1 回。鳴動の回数は音源に収録済み）。
	// 要素は 1 つで、設定の切り替えは src の差し替え（解錠済みの要素を維持）
	const audio = typeof Audio === 'undefined' ? null : new Audio(CHIMES[0].src);
	$effect(() => {
		const src = (CHIMES[chime] ?? CHIMES[0]).src;
		if (audio && !audio.src.endsWith(src)) audio.src = src;
	});
	const chimeStop = $derived(departureChimeStopId(view.trip.timetable, trip.phase, focus, nowSec));
	let chimedStop: string | null = null;
	$effect(() => {
		if (!audio || !chimeStop || chimeStop === chimedStop) return;
		chimedStop = chimeStop;
		audio.currentTime = 0;
		audio.play().catch((e) => console.debug('チャイムの再生不可', e));
	});
	// iPad の Safari は操作なしの再生を拒否するため、最初の操作で無音の再生により解錠
	$effect(() => {
		if (!audio) return;
		const unlock = () => {
			audio.muted = true;
			audio.play().then(
				() => {
					audio.pause();
					audio.currentTime = 0;
					audio.muted = false;
				},
				() => (audio.muted = false)
			);
		};
		window.addEventListener('pointerdown', unlock, { once: true });
		return () => window.removeEventListener('pointerdown', unlock);
	});
	const speeds = $derived(
		sectionSpeedRows(trip.timetable, trip.master.speedLimits, trip.master.stations, trip.position.kilopost)
	);

	// 確認ダイアログを表示中の通告（画面だけの一時状態）。閉じても選択は維持（spec.md 1 章）
	let askingId = $state<string | null>(null);
	// 開いているヘッダーのダイアログ（画面だけの一時状態）
	let menu = $state<MenuKind | null>(null);

	const asking = $derived(trip.notices.find((n) => n.id === askingId && n.status === 'unacked') ?? null);

	// タップで選択し、未受領なら確認ダイアログも表示。選択中のカードの再タップで選択解除
	function tapNotice(notice: Notice) {
		if (trip.selectedNoticeId === notice.id) {
			store.dispatch({ type: 'selectNotice', id: null });
			return;
		}
		store.dispatch({ type: 'selectNotice', id: notice.id });
		if (notice.status === 'unacked') askingId = notice.id;
	}
</script>

<main class="screen">
	<HeaderBar train={trip.train} {speeds} {ontrain} onmenu={(k) => (menu = k)} />
	<NoticeStrip notices={trip.notices} selectedNoticeId={trip.selectedNoticeId} ontap={tapNotice} />
	<ContextBar destination={view.trip.train.destination} hazard={trip.hazard} position={trip.position} {onstaff} />
	<div class="area">
		<div class="strip"><TimetableStrip timetable={view.trip.timetable} marks={view.marks} {focus} /></div>
		<div class="lane">
			<PerspectiveLane trip={view.trip} marks={view.marks} {focus} {nowSec} />
			{#if liveMessage}
				<button type="button" class="live" onclick={onlive}>{liveMessage}</button>
			{/if}
		</div>
		<div class="diagram"><RouteDiagram trip={view.trip} /></div>
		<div class="actions">
			<ActionBar
				clock={trip.clock}
				phase={trip.phase}
				canUndo={store.can({ type: 'undo' })}
				canAct={store.can({ type: trip.phase === 'stopped' ? 'depart' : 'arrive', atSec: 0 })}
				dispatch={store.dispatch}
			/>
		</div>
	</div>
</main>

<AckDialog
	notice={asking}
	onack={() => asking && store.dispatch({ type: 'ackNotice', id: asking.id })}
	onclose={() => (askingId = null)}
/>
<MenuDialog
	kind={menu}
	{trip}
	{liveText}
	{liveOn}
	ontapnotice={tapNotice}
	{ontrain}
	{onlivetoggle}
	{autoOn}
	{onautotoggle}
	{chime}
	{onchimetoggle}
	onclose={() => (menu = null)}
/>
{#if import.meta.env.DEV || import.meta.env.MODE === 'demo'}<DevPanel {store} />{/if}

<style>
	.screen {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
	}
	.area {
		flex: 1;
		min-height: 0;
		display: grid;
		/* 中央の列は中身で広げない（長い駅名で画面幅を超えないため） */
		grid-template-columns: 205px minmax(0, 1fr) 78px;
		grid-template-rows: 1fr 92px;
	}
	.strip {
		grid-row: 1 / 3;
		min-height: 0;
	}
	.lane,
	.diagram {
		min-height: 0;
	}
	.lane {
		position: relative;
	}
	.live {
		position: absolute;
		top: 12px;
		left: 12px;
		max-width: calc(100% - 24px);
		padding: 14px 16px;
		text-box: trim-both cap alphabetic;
		border: none;
		border-radius: 10px;
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		font-size: 16px;
		font-weight: 600;
		text-align: left;
	}
	.actions {
		grid-column: 2 / 4;
	}
</style>
