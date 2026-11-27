<script lang="ts">
	import { focusIndex, sectionSpeedRows } from '#lib/core/derive.ts';
	import { sampleTripState } from '#lib/sample.ts';
	import { TripStore } from '#lib/state/trip.svelte.ts';
	import ActionBar from '#lib/ui/ActionBar.svelte';
	import ContextBar from '#lib/ui/ContextBar.svelte';
	import HeaderBar from '#lib/ui/HeaderBar.svelte';
	import NoticeStrip from '#lib/ui/NoticeStrip.svelte';
	import PerspectiveLane from '#lib/ui/PerspectiveLane.svelte';
	import RouteDiagram from '#lib/ui/RouteDiagram.svelte';
	import TimetableStrip from '#lib/ui/TimetableStrip.svelte';
	import { checkTextInsets } from '#lib/ui/text-inset.ts';

	const initial = sampleTripState();
	const store = new TripStore(initial);
	store.updatePosition(initial.position); // 接近と浸水域を初期位置から決める
	// 開発時だけ、コンソールから位置や時計を流して再描画を確かめられるようにする
	// __checkTextInsets() は文字の余白の検査（src/lib/ui/text-inset.ts）
	if (import.meta.env.DEV) Object.assign(globalThis, { __trip: store, __checkTextInsets: checkTextInsets });

	const trip = $derived(store.state);
	const focus = $derived(focusIndex(trip.timetable, trip.position.kilopost, trip.actuals));
	const speeds = $derived(
		sectionSpeedRows(trip.timetable, trip.master.speedLimits, trip.master.stations, trip.position.kilopost)
	);
</script>

<main class="screen">
	<HeaderBar train={trip.train} {speeds} />
	<NoticeStrip notices={trip.notices} selectedNoticeId={trip.selectedNoticeId} />
	<ContextBar destination={trip.train.destination} hazard={trip.hazard} position={trip.position} />
	<div class="area">
		<div class="strip"><TimetableStrip timetable={trip.timetable} {focus} /></div>
		<div class="lane"><PerspectiveLane {trip} {focus} /></div>
		<div class="diagram"><RouteDiagram {trip} /></div>
		<div class="actions">
			<ActionBar
				clock={trip.clock}
				phase={trip.phase}
				canUndo={store.can({ type: 'undo' })}
				canAct={store.can({ type: trip.phase === 'stopped' ? 'depart' : 'arrive', atSec: 0 })}
			/>
		</div>
	</div>
</main>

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
		grid-template-columns: 205px 1fr 78px;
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
	.actions {
		grid-column: 2 / 4;
	}
</style>
