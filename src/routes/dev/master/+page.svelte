<!--
	実マスタ（data/master/）で画面を描く開発用のページ。
	検索パラメータ: train=列車番号（既定 7007）、km=現在のキロ程(m)、cars=編成両数（既定 2）、dia=ダイヤの添字（既定 0）
-->
<script lang="ts">
	import oud2Text from '../../../../data/master/nanboku_202604_E3.oud2?raw';
	import csvText from '../../../../data/master/kiloposts.csv?raw';
	import { tripFromOud2 } from '#lib/adapters/oud2/trip.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import TripScreen from '#lib/ui/TripScreen.svelte';

	const q = new URLSearchParams(location.search);
	const num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
	const trip = tripFromOud2(oud2Text, csvText, {
		diaIndex: num('dia'),
		trainNo: q.get('train') ?? '7007',
		kilopost: num('km'),
		formation: { model: '', carCount: num('cars') ?? 2 }
	});
	// 検証の警告は画面の外（コンソール）に出す
	console.info('列車', trip.summary, 'キロ程を補った駅', trip.estimated, '時刻表から外した点', trip.hidden);
	if (trip.issues.length) console.warn('時刻表の警告', trip.issues);

	const store = new TripStore(trip.state);
	store.updatePosition(trip.state.position);
</script>

<TripScreen {store} />
