<script lang="ts">
	import { displayedTrack, stopTargetLabel, upcomingSpeedLimit } from '../core/derive.ts';
	import type { TripState } from '../core/types.ts';
	import StationCard from './StationCard.svelte';

	let { trip, focus }: { trip: TripState; focus: number } = $props();

	/** フォーカス駅の先に配列する駅の数 */
	const AHEAD = 2;

	const stops = $derived(trip.timetable.stops);
	// 遠い駅が上
	const ahead = $derived(focus < 0 ? [] : stops.slice(focus + 1, focus + 1 + AHEAD).reverse());
	const limit = $derived(
		upcomingSpeedLimit(trip.timetable, trip.master.speedLimits, trip.position.kilopost, trip.actuals)
	);
</script>

<div class="lane">
	<div class="road" aria-hidden="true"></div>
	<div class="cards">
		{#each ahead as stop (stop.id)}
			<StationCard {stop} focused={false} />
			<!-- 道の切れ目（参考画面の、カードの間の黒い帯） -->
			<div class="gap" aria-hidden="true"></div>
		{/each}
		{#if focus >= 0}
			{@const stop = stops[focus]}
			{@const track = displayedTrack(stop, trip.notices, trip.selectedNoticeId)}
			<StationCard
				{stop}
				focused
				stopped={trip.phase === 'stopped'}
				{track}
				target={stopTargetLabel(stop, track.track, trip.train.formation.carCount, trip.master.stopTargets)}
			/>
		{/if}
		<div class="limit-row">
			{#if limit}
				<span class="limit" aria-label="速度制限 {limit.kmh} キロ">{limit.kmh}</span>
			{/if}
		</div>
	</div>
</div>

<style>
	.lane {
		position: relative;
		height: 100%;
		overflow: hidden;
	}
	.road {
		position: absolute;
		inset: 0;
		background: var(--color-surface-2);
		clip-path: polygon(26% 0, 74% 0, 90% 100%, 10% 100%);
	}
	.cards {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		height: 100%;
		padding: 0 4% 0;
		box-sizing: border-box;
	}
	.gap {
		flex: none;
		height: 50px;
		margin: 0 -10%;
		box-sizing: border-box;
		border-block: 14px solid transparent;
		background: var(--color-bg);
		background-clip: padding-box;
	}
	.limit-row {
		height: 76px;
		padding-left: 4%;
	}
	.limit {
		display: inline-block;
		padding: 10px 14px;
		text-box: trim-both cap alphabetic;
		background: var(--color-text);
		color: var(--color-bg);
		font-size: 30px;
		font-weight: 700;
	}
</style>
