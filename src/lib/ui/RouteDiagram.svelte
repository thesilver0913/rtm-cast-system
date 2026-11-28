<script lang="ts">
	import type { Meters, TripState } from '../core/types.ts';

	let { trip }: { trip: TripState } = $props();

	/** 略図に描画する前方の距離。下端が現在位置 */
	const RANGE_M: Meters = 1000;
	const BOTTOM = 70; // 現在位置の記号の中心（下端からの px）
	const TOP = 20;

	let height = $state(600);
	const pos = $derived(trip.position.kilopost);
	const dir = $derived(trip.timetable.kilopostDirection);
	const y = (k: Meters) => height - BOTTOM - (((k - pos) * dir) / RANGE_M) * (height - BOTTOM - TOP);
	const visible = (k: Meters) => {
		const d = (k - pos) * dir;
		return d >= 0 && d <= RANGE_M;
	};

	// ponytail: 分岐のマスタがないため、停車駅のキロ程に分岐記号を描画
	const branches = $derived(trip.timetable.stops.filter((s) => s.kind === 'stop' && visible(s.kilopost)));
	const homes = $derived(trip.master.signals.filter((s) => s.kind === 'home' && visible(s.kilopost)));
</script>

<div class="diagram" bind:clientHeight={height}>
	<svg width="100%" height={height} aria-label="線路の略図">
		<line class="rail" x1="50%" y1="0" x2="50%" y2={height} />
		<line class="rail-ties" x1="50%" y1="0" x2="50%" y2={height} />
		{#each branches as b (b.id)}
			<g transform="translate(39 {y(b.kilopost)})" aria-label="{b.station}の分岐">
				<path class="branch" d="M-20-11Q-8 0-20 11M-8 0H8M20-11Q8 0 20 11" />
			</g>
		{/each}
		{#each homes as s (s.stationId + s.kilopost)}
			<g transform="translate(28 {y(s.kilopost)})" aria-label="場内信号機">
				<circle class="signal" cx="0" cy="-14" r="8" />
				<line class="signal" x1="0" y1="-6" x2="0" y2="6" />
				<text class="signal-label" x="0" y="26">場</text>
			</g>
		{/each}
		<g transform="translate(39 {height - BOTTOM})" aria-label={trip.position.valid ? '現在位置' : '測位不可'}>
			<circle class="here" r="18" />
			<path class="arrow" class:invalid={!trip.position.valid} d="M0-11 8 9 0 4-8 9Z" />
			{#if !trip.position.valid}
				<text class="invalid-label" x="0" y="38">測位不可</text>
			{/if}
		</g>
	</svg>
</div>

<style>
	.diagram {
		height: 100%;
		overflow: hidden;
	}
	svg {
		display: block;
	}
	.rail {
		stroke: var(--color-gray);
		stroke-width: 7;
	}
	.rail-ties {
		stroke: var(--color-bg);
		stroke-width: 2.5;
		stroke-dasharray: 11 20;
	}
	.branch,
	.signal {
		fill: none;
		stroke: var(--color-text);
		stroke-width: 3;
		stroke-linecap: round;
	}
	.signal-label {
		fill: var(--color-text);
		font-size: 17px;
		font-weight: 700;
		text-anchor: middle;
	}
	.here {
		fill: var(--color-text);
	}
	.arrow {
		fill: var(--color-blue);
	}
	.arrow.invalid {
		fill: var(--color-gray);
	}
	.invalid-label {
		fill: var(--color-text-secondary);
		font-size: 11px;
		text-anchor: middle;
	}
</style>
