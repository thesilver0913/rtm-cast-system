<!--
	本番の入口。起動時にマスタを取得し（MasterSource）、行路と列車の選択後に運転の画面へ移行（spec 3.1）。
	ヘッダーの列車番号の押下で再選択。
	WebCTC（LiveSource）から自車を特定し、位置と編成両数を送出。名前が行路の次の列車番号に変われば次の列車へ切り替え。
	検索パラメータ live=off、または設定のダイアログで WebCTC を不使用（開発用の操作で位置を動かす場合）。
-->
<script lang="ts">
	import { httpMasterSource, tripStateOf, type RouteMaster, type WorkSummary } from '#lib/adapters/master-source.ts';
	import { anchorsFrom, decideLive, webctcLiveSource, type FormationSummary, type LiveStatus } from '#lib/adapters/webctc.ts';
	import { kilopostFromPos, type KilopostAnchor } from '#lib/core/derive.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import FormationDialog from '#lib/ui/FormationDialog.svelte';
	import TripScreen from '#lib/ui/TripScreen.svelte';
	import WorkPicker from '#lib/ui/WorkPicker.svelte';

	let route = $state.raw<RouteMaster | null>(null);
	let failure = $state('');
	let store = $state.raw<TripStore | null>(null);
	let current = $state<{ work: string; train: string } | null>(null);
	let picking = $state(true);

	let liveOn = $state(new URLSearchParams(globalThis.location?.search).get('live') !== 'off');
	const live = webctcLiveSource();
	let anchors: KilopostAnchor[] = [];
	let lock: string | null = null;
	let liveStatus = $state.raw<LiveStatus | null>(null);
	let choosing = $state(false);

	$effect(() => {
		httpMasterSource()
			.load()
			.then((r) => {
				route = r;
			}, (e) => (failure = e instanceof Error ? e.message : String(e)));
	});

	// WayPoint（キロ程の基準点）は WebCTC の使用時に一度だけ取得
	$effect(() => {
		const r = route;
		if (!liveOn || !r || anchors.length) return;
		live.waypoints().then(
			(w) => (anchors = anchorsFrom(r.master.stations, w)),
			(e) => (liveStatus = { kind: 'error', message: String(e) })
		);
	});

	// 運転の画面の表示中のみ WebCTC を監視
	$effect(() => {
		if (!liveOn || !store || picking) return;
		return live.watch(onList, (message) => {
			liveStatus = { kind: 'error', message };
			lost();
		});
	});

	const lost = () => store?.updatePosition({ ...store.state.position, valid: false, updatedAtMs: Date.now() });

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
	<WorkPicker works={route.works} {current} onpick={pick} oncancel={store ? () => (picking = false) : undefined} />
{:else}
	<TripScreen {store} ontrain={() => (picking = true)} {liveMessage} {onlive} {liveText} {liveOn} onlivetoggle={toggleLive} />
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
