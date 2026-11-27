<!-- 参考画面に合わせたサンプル（data/sample/trip.json）。見た目を参考画面と見比べるための開発用のページ -->
<script lang="ts">
	import { sampleTripState } from '#lib/sample.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import TripScreen from '#lib/ui/TripScreen.svelte';

	const initial = sampleTripState();
	const store = new TripStore(initial);
	store.updatePosition(initial.position); // 接近と浸水域を初期位置から決める
</script>

<TripScreen {store} />
