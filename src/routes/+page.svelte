<!--
	本番の入口。起動時にマスタを取り（MasterSource）、行路と列車を選んで運転の画面に入る（spec 3.1）。
	ヘッダーの列車番号を押すと選び直せる。
	WebCTC（LiveSource）から自車を探し、位置と編成両数を流す。名前が行路の次の列車番号に変わったら次の列車へ切り替える。
	検索パラメータ live=off で WebCTC を使わない（開発用の操作で位置を動かすとき）。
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

	const liveOn = new URLSearchParams(globalThis.location?.search).get('live') !== 'off';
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
				if (!liveOn) return;
				live.waypoints().then(
					(w) => (anchors = anchorsFrom(r.master.stations, w)),
					(e) => (liveStatus = { kind: 'error', message: String(e) })
				);
			}, (e) => (failure = e instanceof Error ? e.message : String(e)));
	});

	// 運転の画面にいる間だけ WebCTC を見る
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
		// 同じ番号が複数になったときに一度だけ、自車を選ぶダイアログを出す（閉じたら帯から開き直す）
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

	/** keepLock: 折り返しで同じ編成のまま次の列車へ移るとき */
	function pick(work: WorkSummary, key: string, keepLock = false) {
		const t = route?.train(key);
		if (!route || !t) return;
		// 検証の警告は画面の外（コンソール）に出す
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
		next.updatePosition(next.state.position); // 接近と浸水域を初期位置から決める
		if (!keepLock) lock = null;
		store = next;
		current = { work: work.name, train: key };
		picking = false;
	}

	const liveMessage = $derived.by(() => {
		const no = store?.state.train.trainNo;
		switch (liveStatus?.kind) {
			case 'notFound':
				return `WebCTC に ${no} の列車が見つからない`;
			case 'mismatch':
				return `WebCTC: ${liveStatus.webctc || '名前なし'} / 行路: ${no}`;
			case 'ambiguous':
				return `WebCTC に ${no} の列車が ${liveStatus.candidates.length} 本ある。押して自車を選ぶ`;
			case 'error':
				return `WebCTC につながらない（${liveStatus.message}）`;
			default:
				return null;
		}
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
	<WorkPicker works={route.works} {current} onpick={pick} oncancel={store ? () => (picking = false) : undefined} />
{:else}
	<TripScreen {store} ontrain={() => (picking = true)} {liveMessage} {onlive} />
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
