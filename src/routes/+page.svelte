<!--
	本番の入口。起動時にマスタを取得し（MasterSource）、行路と列車の選択後に運転の画面へ移行（spec 3.1）。
	ヘッダーの列車番号の押下で再選択。
	WebCTC（LiveSource）から自車を特定し、位置と編成両数を送出。名前が行路の次の列車番号に変われば次の列車へ切り替え。
	検索パラメータ live=off、または設定のダイアログで WebCTC を不使用（開発用の操作で位置を動かす場合）。
	停車は WebCTC の速度の変化から常に自動で記録。発車は自動送り（既定）なら自動、手動送りなら「次へ」で記録（autoRunCommand）。
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { activeDiaId } from '#lib/adapters/dia-source.ts';
	import { driverNoticeSource } from '#lib/adapters/notice-source.ts';
	import { httpMasterSource, tripStateOf, type RouteMaster, type WorkSummary } from '#lib/adapters/master-source.ts';
	import {
		anchorsFrom,
		decideLive,
		signalsFrom,
		webctcLiveSource,
		type FormationSummary,
		type LiveStatus
	} from '#lib/adapters/webctc.ts';
	import type { Signal } from '#lib/core/types.ts';
	import { autoRunCommand, correctedNowMs, kilopostFromPos, secondsOfDayAt, type KilopostAnchor } from '#lib/core/derive.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import FormationDialog from '#lib/ui/FormationDialog.svelte';
	import { CHIMES } from '#lib/ui/MenuDialog.svelte';
	import StaffScreen from '#lib/ui/StaffScreen.svelte';
	import TripScreen from '#lib/ui/TripScreen.svelte';
	import WorkPicker from '#lib/ui/WorkPicker.svelte';

	let route = $state.raw<RouteMaster | null>(null);
	let failure = $state('');
	let store = $state.raw<TripStore | null>(null);
	let current = $state<{ work: string; train: string } | null>(null);
	let picking = $state(true);
	// 行路の選択の「いまから」の基準の時刻。選択の画面の表示中のみ 15 秒ごとに更新。
	// 同時に使用中のダイヤ（指令が切り替え）を確認し、変われば読み直し（運転中の列車は継続、次の選択から反映）
	let nowMs = $state(Date.now());
	$effect(() => {
		if (!picking) return;
		const tick = () => {
			nowMs = Date.now();
			untrack(syncDia);
		};
		tick();
		const t = setInterval(tick, 15000);
		return () => clearInterval(t);
	});

	async function syncDia() {
		const id = await activeDiaId();
		if (!route?.dia || id === null || id === route.dia.id) return;
		const r = await httpMasterSource().load().catch(() => null);
		if (!r || r.dia?.id === route?.dia?.id) return;
		// 列車・WayPoint の基準点・信号は新しいダイヤの駅で作り直し
		anchors = [];
		liveSignals = [];
		store = null;
		current = null;
		route = r;
	}

	let liveOn = $state(new URLSearchParams(globalThis.location?.search).get('live') !== 'off');
	const live = webctcLiveSource();
	let anchors: KilopostAnchor[] = [];
	/** WebCTC の信号機（種別なし）。自前マスタの信号に追加して表示 */
	let liveSignals = $state.raw<Signal[]>([]);
	let lock: string | null = null;
	let liveStatus = $state.raw<LiveStatus | null>(null);
	let choosing = $state(false);
	let autoOn = $state(true);
	// 発車予告のチャイム（MenuDialog の CHIMES の番号）。端末に保存
	const CHIME_KEY = 'departureChime';
	let chime = $state(Number(globalThis.localStorage?.getItem(CHIME_KEY)) || 0);
	const toggleChime = () => {
		chime = (chime + 1) % CHIMES.length;
		localStorage.setItem(CHIME_KEY, String(chime));
	};
	// スタフの表示（行先の左のボタンで開き、× で閉じる。運転の画面の上に重ねて表示）
	let staff = $state(false);
	/** 前回の速度(km/h)。停止・動き出しの瞬間の判定用。自車の不明時と列車の切り替え時は null */
	let prevKmh: number | null = null;

	$effect(() => {
		httpMasterSource()
			.load()
			.then((r) => {
				route = r;
			}, (e) => (failure = e instanceof Error ? e.message : String(e)));
	});

	// WayPoint（キロ程の基準点）と信号機は WebCTC の使用時に一度だけ取得
	$effect(() => {
		const r = route;
		if (!liveOn || !r || anchors.length) return;
		live.waypoints().then(
			(w) => {
				anchors = anchorsFrom(r.master.stations, w);
				// 信号機の取得の失敗は表示しないだけ（位置の取得は継続）
				live.signals().then((s) => (liveSignals = signalsFrom(s, anchors)), (e) => console.warn('信号機の取得不可', e));
			},
			(e) => (liveStatus = { kind: 'error', message: String(e) })
		);
	});

	// 信号機の取得時と列車の切り替え時に、自前マスタの信号へ追加。WebCTC の不使用時は自前マスタのみ
	// （更新は状態の読み書きを伴うため untrack。依存は route・store・liveOn・liveSignals のみ）
	$effect(() => {
		const signals = route ? [...route.master.signals, ...(liveOn ? liveSignals : [])] : null;
		const s = store;
		if (signals && s) untrack(() => s.updateSignals(signals));
	});

	// 運転の画面の表示中のみ WebCTC を監視
	$effect(() => {
		if (!liveOn || !store || picking) return;
		return live.watch(onList, (message) => {
			liveStatus = { kind: 'error', message };
			lost();
		});
	});

	// 通告: 運転の画面の表示中、自車の列車番号あてをバックエンドから購読（取得の失敗は表示せず継続）
	const notices = driverNoticeSource();
	const trainNo = $derived(store?.state.timetable.trainNo);
	$effect(() => {
		const s = store;
		const no = trainNo;
		if (!s || !no || picking) return;
		return notices.watch(no, s.updateNotices, (m) => console.debug('通告の取得不可', m));
	});
	// 確認ダイアログで受領した通告（送信中）を送信
	const acking = $derived(store?.state.notices.filter((n) => n.status === 'acking').map((n) => n.id) ?? []);
	$effect(() => {
		const no = untrack(() => trainNo);
		for (const id of acking) if (no) notices.ack(id, no);
	});

	function lost() {
		prevKmh = null;
		store?.updatePosition({ ...store.state.position, valid: false, updatedAtMs: Date.now() });
	}

	function onList(list: FormationSummary[]) {
		if (!route || !store || !current) return;
		const work = route.works.find((w) => w.name === current!.work)!;
		const next = work.trains[work.trains.findIndex((t) => t.key === current!.train) + 1] ?? null;
		const d = decideLive(list, { lock, trainNo: store.state.train.trainNo, nextTrainNo: next?.trainNo ?? null });
		lock = d.lock;
		// 同一番号の複数化の時点で一度だけ、自車の選択ダイアログを表示（閉じた後は帯から再表示）
		if (d.status.kind === 'ambiguous' && liveStatus?.kind !== 'ambiguous') choosing = true;
		liveStatus = d.status;
		if (d.switchToNext && next) {
			pick(work, next.key, true);
			return;
		}
		if (!d.formation) return lost();
		const k = kilopostFromPos(anchors, d.formation.pos.x, d.formation.pos.z);
		if (!k) return lost();
		store.updatePosition({ kilopost: k.kilopost, accuracy: Math.round(k.offset), updatedAtMs: Date.now(), valid: true });
		store.updateCarCount(d.formation.carCount);
		const auto = autoRunCommand(store.state, prevKmh, d.formation.speedKmh, autoOn);
		if (auto) store.dispatch({ type: auto, atSec: secondsOfDayAt(correctedNowMs(store.state.clock, Date.now())) });
		prevKmh = d.formation.speedKmh;
	}

	/** keepLock: 折り返しで同じ編成のまま次の列車へ移行する場合 */
	function pick(work: WorkSummary, key: string, keepLock = false) {
		const t = route?.train(key);
		if (!route || !t) return;
		// 検証の警告は画面の外（コンソール）に出力
		if (t.issues.length) console.warn(`時刻表の警告（${key}）`, t.issues);
		const next = new TripStore(
			tripStateOf({
				trainNo: t.timetable.trainNo,
				destination: t.destination,
				formation: t.cars ? { model: '', carCount: t.cars } : undefined,
				timetable: t.timetable,
				master: route.master
			})
		);
		next.updatePosition(next.state.position); // 接近と浸水域を初期位置から決定
		if (!keepLock) lock = null;
		prevKmh = null;
		store = next;
		current = { work: work.name, train: key };
		picking = false;
	}

	const liveMessage = $derived.by(() => {
		const no = store?.state.train.trainNo;
		switch (liveStatus?.kind) {
			case 'notFound':
				return `WebCTC に ${no} の列車なし`;
			case 'mismatch':
				return `WebCTC: ${liveStatus.webctc || '名前なし'} / 行路: ${no}`;
			case 'ambiguous':
				return `WebCTC に ${no} の列車が ${liveStatus.candidates.length} 本。押下で自車の選択`;
			case 'error':
				return `WebCTC 接続不可（${liveStatus.message}）`;
			default:
				return null;
		}
	});

	// 状態のダイアログの WebCTC の行
	const liveText = $derived(
		!liveOn ? '不使用' : (liveMessage ?? (liveStatus?.kind === 'ok' ? '自車を追跡中' : '確認中'))
	);

	function toggleLive() {
		liveOn = !liveOn;
		liveStatus = null;
		lock = null;
	}

	// スタフの行路番号（「行路 - 順番」）
	const staffWork = $derived.by(() => {
		const w = route?.works.find((x) => x.name === current?.work);
		const i = w ? w.trains.findIndex((t) => t.key === current?.train) : -1;
		return w && i >= 0 ? `${w.name} - ${i + 1}` : '';
	});

	function onlive() {
		if (liveStatus?.kind === 'ambiguous') choosing = true;
		else if (liveStatus?.kind === 'notFound' || liveStatus?.kind === 'mismatch') picking = true;
	}
</script>

{#if failure}
	<p class="message">{failure}</p>
{:else if !route}
	<p class="message">マスタを読み込み中</p>
{:else if picking || !store}
	<WorkPicker works={route.works} dia={route.dia?.name} nowSec={secondsOfDayAt(store ? correctedNowMs(store.state.clock, nowMs) : nowMs)} {current} onpick={pick} oncancel={store ? () => (picking = false) : undefined} />
{:else}
	<TripScreen {store} ontrain={() => (picking = true)} {liveMessage} {onlive} {liveText} {liveOn} onlivetoggle={toggleLive} {autoOn} onautotoggle={() => (autoOn = !autoOn)} {chime} onchimetoggle={toggleChime} onstaff={() => (staff = true)} />
	{#if staff}
		<StaffScreen trip={store.state} work={staffWork} onclose={() => (staff = false)} />
	{/if}
	<FormationDialog
		trainNo={store.state.train.trainNo}
		candidates={choosing && liveStatus?.kind === 'ambiguous' ? liveStatus.candidates : []}
		onchoose={(id) => {
			lock = id;
			choosing = false;
		}}
		onclose={() => (choosing = false)}
	/>
{/if}

<style>
	.message {
		margin: 0;
		padding: 40vh 24px 0;
		text-align: center;
		font-size: 20px;
	}
</style>
