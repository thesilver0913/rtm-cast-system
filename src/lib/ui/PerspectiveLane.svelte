<script lang="ts">
	import { displayedTrack, upcomingSpeedLimit } from '../core/derive.ts';
	import type { TripState } from '../core/types.ts';
	import StationCard from './StationCard.svelte';

	let { trip, focus }: { trip: TripState; focus: number } = $props();

	/** フォーカス駅の先に並べる駅の数 */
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
		{/each}
		{#if focus >= 0}
			{@const stop = stops[focus]}
			<StationCard {stop} focused track={displayedTrack(stop, trip.notices, trip.selectedNoticeId)} />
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
		background: var(--color-surface-1);
		clip-path: polygon(26% 0, 74% 0, 92% 100%, 8% 100%);
	}
	.cards {
		position: relative;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 50px;
		height: 100%;
		padding: 0 4% 0;
		box-sizing: border-box;
	}
	.limit-row {
		height: 76px;
		margin-top: -50px;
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
