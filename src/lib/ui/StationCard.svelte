<script lang="ts">
	import { formatClockParts, type DisplayedTrack } from '../core/derive.ts';
	import type { StopPosition, StopTime } from '../core/types.ts';

	let {
		stop,
		focused,
		track,
		target,
		stopped = false
	}: {
		stop: StopTime;
		focused: boolean;
		track?: DisplayedTrack;
		target?: string;
		/** 停車中。発時刻があれば着時刻に代えて表示 */
		stopped?: boolean;
	} = $props();

	const POSITION: Record<StopPosition, string> = { all: '全車', front: '前寄', rear: '後寄' };
	// フォーカス駅の駅名の文字の大きさ。駅名以外（停チップ・着線・菱形・間隔）の幅を除いた残りに、
	// 駅名を最大 2 行で収める大きさ（上限 44 px）。1 行に収まる駅名は 1 行のまま
	// ponytail: 字幅は全角 1em・半角 0.6em の概算
	const em = (t: string) => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 0x80 ? 0.6 : 1), 0);
	const others = $derived(56 + 14 + (track ? em(track.track) * 40 + 12 + 14 : 0) + (target ? 96 + 14 : 0));
	const nameFit = $derived(`calc((100cqw - ${others}px) / ${Math.max(Math.ceil(em(stop.station) / 2), 1)})`);
	const time = $derived(
		stopped && stop.departure !== null
			? { ...formatClockParts(stop.departure), label: '発' }
			: stop.arrival === null
				? null
				: { ...formatClockParts(stop.arrival), label: '着' }
	);
</script>

<article class="card" class:focused aria-current={focused ? 'location' : undefined}>
	<span class="name" style:--fit={nameFit}>{stop.station}</span>
	{#if stop.kind === 'stop'}
		<span class="chip">停</span>
	{/if}
	{#if focused && track}
		<span class="track" class:highlighted={track.highlighted}>{track.track}</span>
		{#if target}
			<!-- 編成両数ごとの停止位置目標（番線ではない） -->
			<svg class="target" viewBox="0 0 100 100" role="img" aria-label="停止位置目標 {target}">
				<path d="M50 5 95 50 50 95 5 50Z" />
				<text x="50" y="52">{target}</text>
			</svg>
		{/if}
		{#if time}
			<span class="arrival">{time.hm}<small>{time.sec}</small><small>{time.label}</small></span>
		{/if}
		{#if stop.stopPosition}
			<span class="stop-position" aria-label="停止位置 {POSITION[stop.stopPosition]}">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<circle cx="12" cy="12" r="11" />
					<path d="M5 17 17 5M8 19 19 8" />
				</svg>
				<span class="label">{POSITION[stop.stopPosition]}</span>
			</span>
		{/if}
	{/if}
</article>

<style>
	.card {
		display: grid;
		grid-template-columns: 1fr auto 1.3fr;
		align-items: center;
		height: 84px;
		margin: 0 4%;
		padding: 0 24px;
		box-sizing: border-box;
		border-radius: 14px;
		background: var(--color-surface-1);
	}
	.name,
	.chip,
	.track,
	.arrival {
		text-box: trim-both cap alphabetic;
	}
	.name {
		white-space: nowrap;
		font-size: 26px;
		font-weight: 600;
		color: var(--color-text-secondary);
	}
	.chip {
		width: 36px;
		padding: 10px 0;
		text-align: center;
		border-radius: 5px;
		background: var(--color-blue);
		font-size: 28px;
		font-weight: 700;
	}
	.card.focused {
		container-type: inline-size;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		grid-template-rows: auto auto;
		column-gap: 14px;
		height: 200px;
		margin: 0;
		padding: 18px 24px;
		border: 4px solid var(--color-blue);
		background: var(--color-surface-1);
	}
	.focused .name {
		font-size: min(44px, var(--fit));
		white-space: normal;
		text-wrap: balance;
		line-height: 1.1;
		font-weight: 700;
		color: var(--color-text);
	}
	.focused .chip {
		width: 56px;
		padding: 14px 0;
		font-size: 44px;
	}
	.track {
		padding: 10px 6px;
		white-space: nowrap;
		border-radius: 6px;
		font-size: 40px;
		font-weight: 700;
	}
	.track.highlighted {
		background: var(--color-blue);
	}
	.target {
		width: 96px;
		height: 96px;
	}
	.target path {
		fill: var(--color-text);
		stroke: var(--color-red);
		stroke-width: 5;
		stroke-linejoin: round;
	}
	.target text {
		fill: var(--color-bg);
		font-size: 44px;
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: middle;
	}
	.arrival {
		grid-column: 1 / 3;
		font-size: 36px;
		font-weight: 700;
	}
	.arrival small {
		margin-left: 8px;
		font-size: 22px;
	}
	.stop-position {
		grid-column: 3 / 5;
		justify-self: end;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 6px 12px 6px 18px;
		border-radius: 4px;
		background: var(--color-orange);
		color: var(--color-bg);
	}
	.stop-position svg {
		width: 38px;
		height: 38px;
	}
	.stop-position circle {
		fill: var(--color-bg);
	}
	.stop-position path {
		stroke: var(--color-orange);
		stroke-width: 1.5;
	}
	.label {
		writing-mode: vertical-rl;
		font-size: 18px;
		font-weight: 700;
		line-height: 1;
	}
</style>
