<!-- 参考画面に合わせたサンプル（data/sample/trip.json）。参考画面との見比べ用の開発ページ -->
<script lang="ts">
	import { sampleTripState } from '#lib/sample.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import TripScreen from '#lib/ui/TripScreen.svelte';

	const initial = sampleTripState();
	const store = new TripStore(initial);
	store.updatePosition(initial.position); // 接近と浸水域を初期位置から決定
</script>

<TripScreen {store} />
