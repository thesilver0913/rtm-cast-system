<script lang="ts">
	import { fly } from 'svelte/transition';
	import { departureStatus, displayedTrack, stopTargetLabel, upcomingSpeedLimit } from '../core/derive.ts';
	import type { SecondsOfDay, TripState } from '../core/types.ts';
	import StationCard from './StationCard.svelte';

	// nowSec: 補正後の現在時刻（0 時からの秒）。停車中の発車の秒読みに使用
	let { trip, focus, nowSec }: { trip: TripState; focus: number; nowSec: SecondsOfDay } = $props();

	// 駅の送りの遷移（上から 1 枚分の移動）。動きを減らす設定では無効
	const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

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
	{#key focus}
	<div class="cards" in:fly={{ y: -134, duration: reduced ? 0 : 400 }}>
		{#each ahead as stop (stop.id)}
			<StationCard {stop} focused={false} />
			<!-- 道の切れ目（参考画面の、カードの間の黒い帯） -->
			<div class="gap" aria-hidden="true"></div>
		{/each}
		{#if focus >= 0}
			{@const stop = stops[focus]}
			{@const track = stop.kind === 'stop' ? displayedTrack(stop, trip.notices, trip.selectedNoticeId) : undefined}
			{@const stopped = trip.phase === 'stopped'}
			<StationCard
				{stop}
				focused
				{stopped}
				{track}
				target={track && stopTargetLabel(stop, track.track, trip.train.formation.carCount, trip.master.stopTargets)}
				status={stopped && stop.departure !== null ? (departureStatus(stop.departure, nowSec) ?? undefined) : undefined}
			/>
		{/if}
		<div class="limit-row">
			{#if limit}
				<span class="limit" aria-label="速度制限 {limit.kmh} キロ">{limit.kmh}</span>
			{/if}
		</div>
	</div>
	{/key}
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
