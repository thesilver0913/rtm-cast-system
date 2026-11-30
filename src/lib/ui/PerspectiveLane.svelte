<script lang="ts">
	import { fly } from 'svelte/transition';
	import {
		NEAR_GLOW_DISTANCE_M,
		departureStatus,
		displayedTrack,
		isApproaching,
		slowLimitStartingBetween,
		stopTargetLabel,
		upcomingSpeedLimit
	} from '../core/derive.ts';
	import type { StopMark } from '../core/derive.ts';
	import type { SecondsOfDay, TripState } from '../core/types.ts';
	import StationCard from './StationCard.svelte';

	// trip: 通告を反映した状態（effectiveTrip）。marks: 通告による駅の変更の印
	// nowSec: 補正後の現在時刻（0 時からの秒）。停車中の発車の秒読みに使用
	let {
		trip,
		marks,
		focus,
		nowSec
	}: { trip: TripState; marks: Record<string, StopMark>; focus: number; nowSec: SecondsOfDay } = $props();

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
			{@const i = stops.indexOf(stop)}
			{@const slow = slowLimitStartingBetween(trip.timetable, trip.master.speedLimits, stops[i - 1].kilopost, stop.kilopost)}
			<StationCard {stop} mark={marks[stop.id]} focused={false} />
			<!-- 道の切れ目（参考画面の、カードの間の黒い帯）。徐行の始まる駅の間は黄と黒の帯と速度（実機の観察） -->
			<div class="gap">
				{#if slow}
					<div class="slow" role="img" aria-label="徐行 {slow.kmh} キロ"><span>{slow.kmh}</span></div>
				{/if}
			</div>
		{/each}
		{#if focus >= 0}
			{@const stop = stops[focus]}
			{@const track = stop.kind === 'stop' ? displayedTrack(stop, marks) : undefined}
			{@const stopped = trip.phase === 'stopped'}
			<StationCard
				{stop}
				mark={marks[stop.id]}
				focused
				{stopped}
				near={isApproaching(trip.timetable, trip.position.kilopost, trip.actuals, NEAR_GLOW_DISTANCE_M)}
				{track}
				target={track && stopTargetLabel(stop, track.track, trip.train.formation.carCount, trip.master.stopTargets, trip.timetable.kilopostDirection)}
				status={stopped && stop.departure !== null ? (departureStatus(stop.departure, nowSec) ?? undefined) : undefined}
			/>
		{/if}
		<div class="limit-row">
			{#if limit?.temporary}
				<div class="slow" role="img" aria-label="徐行 {limit.kmh} キロ"><span>{limit.kmh}</span></div>
			{:else if limit}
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
		position: relative;
		flex: none;
		height: 50px;
		margin: 0 -10%;
		box-sizing: border-box;
		border-block: 14px solid transparent;
		background: var(--color-bg);
		background-clip: padding-box;
	}
	.limit-row {
		position: relative;
		height: 76px;
		padding-left: 4%;
	}
	/* 徐行の帯（黄と黒の斜めの縞）と、中央の黄色の円に速度 */
	.slow {
		position: absolute;
		left: 4%;
		right: 4%;
		top: 50%;
		height: 18px;
		translate: 0 -50%;
		background: repeating-linear-gradient(-55deg, var(--color-yellow) 0 12px, var(--color-bg) 12px 24px);
	}
	.limit-row .slow {
		top: 22px;
	}
	/* 円は帯の上下・左右の中央。数字は字の高さで上下を均等に（枠を含めて 48px） */
	.slow span {
		position: absolute;
		left: 50%;
		top: 50%;
		translate: -50% -50%;
		display: block;
		width: 48px;
		padding: calc((42px - 1cap) / 2) 0;
		text-box: trim-both cap alphabetic;
		text-align: center;
		box-sizing: border-box;
		border: 3px solid var(--color-bg);
		border-radius: 50%;
		background: var(--color-yellow);
		color: var(--color-bg);
		font-size: 20px;
		font-weight: 700;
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
