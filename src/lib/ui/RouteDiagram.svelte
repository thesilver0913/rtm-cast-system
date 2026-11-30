<script lang="ts">
	import { STATION_HALF_LENGTH_M } from '../core/derive.ts';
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

	// 駅の範囲の角丸長方形（実機の観察）。範囲のマスタがないため、キロ程の前後 STATION_HALF_LENGTH_M
	// 枠は切り詰めず、略図の上下の端で切る（駅上でも駅名の字の間隔を維持。現在位置の記号は枠の上に描画）
	// ponytail: 踏切の記号（従来、分岐・橋と推定していた記号）は踏切のマスタがないため非表示。マスタの用意時に追加
	// 駅名は 1 字ずつ縦に詰めて、枠の中央に配置（実機の観察）。
	// 枠に収まらない長い駅名は字を縮小して収容。最小の字の大きさでも収まらない場合（8 字の駅名など）は、
	// 枠を駅の中心から上下に延長（駅の範囲は仮の値のため、駅名の表示を優先）
	const NAME_FS = 17;
	const NAME_MIN_FS = 10;
	const NAME_PAD = 8;
	const NAME_GAP = 2;
	const stations = $derived(
		trip.timetable.stops
			.map((s) => {
				const a = y(s.kilopost + STATION_HALF_LENGTH_M * dir);
				const b = y(s.kilopost - STATION_HALF_LENGTH_M * dir);
				const half = Math.max(b - a, [...s.station].length * (NAME_MIN_FS + NAME_GAP) + NAME_PAD * 2) / 2;
				return { s, top: (a + b) / 2 - half, bottom: (a + b) / 2 + half };
			})
			.filter((r) => r.bottom > 0 && r.top < height)
	);
	const nameChars = (name: string, top: number, bottom: number) => {
		const chars = [...name];
		const fs = Math.min(NAME_FS, (bottom - top - NAME_PAD * 2) / chars.length - NAME_GAP);
		const step = fs + NAME_GAP;
		const first = (top + bottom) / 2 - (step * (chars.length - 1)) / 2;
		return chars.map((c, i) => ({ c, y: first + step * i, fs }));
	};
	// 臨時の速度制限（徐行）の区間。線路の上に黄色の帯（実機の観察）
	const slows = $derived(
		trip.master.speedLimits
			.filter((l) => l.kind === 'restriction' && l.temporary)
			.map((l) => ({ l, a: y(l.fromKilopost), b: y(l.toKilopost) }))
			.map(({ l, a, b }) => ({ l, top: Math.max(Math.min(a, b), 0), bottom: Math.min(Math.max(a, b), height) }))
			.filter((r) => r.bottom > r.top)
	);
	// 場内信号機（自前マスタ）は「場」付き。WebCTC の信号機（種別なし）は記号のみで、自車の進行方向を向くもの
	const homes = $derived(trip.master.signals.filter((s) => s.kind === 'home' && visible(s.kilopost)));
	const others = $derived(
		trip.master.signals.filter(
			(s) => s.kind === 'unknown' && (s.facing === undefined || s.facing === dir) && visible(s.kilopost)
		)
	);
</script>

<div class="diagram" bind:clientHeight={height}>
	<svg width="100%" height={height} aria-label="線路の略図">
		{#each slows as { l, top, bottom } (l.fromKilopost + '-' + l.toKilopost + '-' + l.kmh)}
			<rect class="slow" x="29" y={top} width="20" height={bottom - top} aria-label="徐行 {l.kmh} キロ" />
		{/each}
		<line class="rail" x1="50%" y1="0" x2="50%" y2={height} />
		<line class="rail-ties" x1="50%" y1="0" x2="50%" y2={height} />
		{#each stations as { s, top, bottom } (s.id)}
			<g aria-label="{s.station}駅">
				<!-- 時刻表の駅カードと同じ面と枠（停車駅は青、通過駅は灰） -->
				<rect class="station {s.kind}" x="26" y={top} width="26" height={bottom - top} rx="8" />
				{#each nameChars(s.station, top, bottom) as { c, y: cy, fs }, i (i)}
					<text class="station-name {s.kind}" x="39" y={cy} font-size={fs}>{c}</text>
				{/each}
			</g>
		{/each}
		{#each others as s (s.kilopost)}
			<g transform="translate(13 {y(s.kilopost)})" aria-label="信号機">
				<circle class="signal" cx="0" cy="-14" r="8" />
				<line class="signal" x1="0" y1="-6" x2="0" y2="6" />
			</g>
		{/each}
		{#each homes as s (s.stationId + s.kilopost)}
			<g transform="translate(13 {y(s.kilopost)})" aria-label="場内信号機">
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
	.slow {
		fill: var(--color-yellow);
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
	.station {
		fill: var(--color-surface-1);
		stroke: var(--color-blue);
		stroke-width: 2;
	}
	.station.pass {
		stroke: var(--color-gray);
	}
	.station-name.pass {
		fill: var(--color-text-secondary);
	}
	.station-name {
		fill: var(--color-text);
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: central;
	}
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
