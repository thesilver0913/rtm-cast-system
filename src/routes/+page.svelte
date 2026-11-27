<!--
	本番の入口。起動時にマスタを取り（MasterSource）、行路と列車を選んで運転の画面に入る（spec 3.1）。
	ヘッダーの列車番号を押すと選び直せる。WebCTC との突き合わせは M5。
-->
<script lang="ts">
	import { httpMasterSource, tripStateOf, type RouteMaster, type WorkSummary } from '#lib/adapters/master-source.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import TripScreen from '#lib/ui/TripScreen.svelte';
	import WorkPicker from '#lib/ui/WorkPicker.svelte';

	let route = $state.raw<RouteMaster | null>(null);
	let failure = $state('');
	let store = $state.raw<TripStore | null>(null);
	let current = $state<{ work: string; train: string } | null>(null);
	let picking = $state(true);

	$effect(() => {
		httpMasterSource()
			.load()
			.then(
				(r) => (route = r),
				(e) => (failure = e instanceof Error ? e.message : String(e))
			);
	});

	function pick(work: WorkSummary, key: string) {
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
		store = next;
		current = { work: work.name, train: key };
		picking = false;
	}
</script>

{#if failure}
	<p class="message">{failure}</p>
{:else if !route}
	<p class="message">マスタを読み込み中</p>
{:else if picking || !store}
	<WorkPicker works={route.works} {current} onpick={pick} oncancel={store ? () => (picking = false) : undefined} />
{:else}
	<TripScreen {store} ontrain={() => (picking = true)} />
{/if}

<style>
	.message {
		margin: 0;
		padding: 40vh 24px 0;
		text-align: center;
		font-size: 20px;
	}
</style>
