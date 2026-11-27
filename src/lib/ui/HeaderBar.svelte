<script lang="ts">
	import type { SectionSpeedRow } from '../core/derive.ts';
	import type { Train } from '../core/types.ts';

	// ontrain: 列車番号のタップ（行路・列車の選び直し）。なければ押せない
	let { train, speeds, ontrain }: { train: Train; speeds: SectionSpeedRow[]; ontrain?: () => void } = $props();
</script>

<header class="header">
	<div class="identity">
		<button type="button" class="train-no" disabled={!ontrain} onclick={ontrain} aria-label="列車{train.trainNo}（押すと列車を選び直す）"
			>{train.trainNo}</button
		>
		{#if train.formation.model}
			<span class="model" aria-label="形式{train.formation.model}">{train.formation.model}</span>
		{/if}
		<span class="cars" aria-label="編成{train.formation.carCount}両">{train.formation.carCount}</span>
		<dl class="speeds">
			{#each speeds as s (s.from + s.to)}
				<div class="speed">
					<dt>{s.from}〜{s.to}</dt>
					<dd><span class="kmh">{s.kmh}</span><span class="unit">km/h</span></dd>
				</div>
			{/each}
		</dl>
	</div>

	<!-- 通知・設定・状態。操作は後の段階で付ける -->
	<div class="icons">
		<svg viewBox="0 0 28 28" role="img" aria-label="通知">
			<path d="M8 19V12.5a6 6 0 0 1 12 0V19l2 2.5H6Z" />
			<path d="M11.5 24a2.5 2.5 0 0 0 5 0" />
		</svg>
		<svg viewBox="0 0 28 28" role="img" aria-label="設定">
			<circle cx="14" cy="14" r="10.5" stroke-width="3" stroke-dasharray="3.2 5.05" />
			<circle cx="14" cy="14" r="8" />
			<circle cx="14" cy="14" r="3" />
		</svg>
		<svg viewBox="0 0 28 28" role="img" aria-label="状態">
			<rect x="5" y="3" width="15" height="17" rx="4" />
			<path d="M5 11h15M9 20l-2 4M16 20l1.5 3" />
			<path d="M20.5 15.5l5 8.5h-10Z" />
			<path d="M20.5 18.5v2.5M20.5 22.6v.1" />
		</svg>
	</div>
</header>

<style>
	.header {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		height: 110px;
		padding-top: env(safe-area-inset-top);
	}
	.identity {
		display: flex;
		align-items: center;
		gap: 20px;
		margin-right: 90px;
	}
	.train-no {
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		font: inherit;
		text-box: trim-both cap alphabetic;
		font-size: 24px;
		font-weight: 600;
	}
	.model {
		padding: 9px 30px;
		text-box: trim-both cap alphabetic;
		border-radius: 8px;
		background: var(--color-surface-2);
		font-size: 22px;
		font-weight: 600;
	}
	.cars {
		width: 82px;
		padding: 16px 0 14px;
		text-align: center;
		text-box: trim-both cap alphabetic;
		border-radius: 10px;
		background: var(--color-surface-2);
		font-size: 92px;
		font-weight: 700;
		line-height: 1;
	}
	.speeds {
		margin: 0;
		display: grid;
		gap: 6px;
	}
	.speed {
		display: flex;
		align-items: baseline;
		gap: 10px;
	}
	dt {
		white-space: nowrap;
		font-size: 15px;
	}
	dd {
		margin: 0;
	}
	.kmh {
		display: inline-block;
		min-width: 2.2em;
		text-align: right;
		font-size: 30px;
		font-weight: 600;
	}
	.unit {
		margin-left: 6px;
		font-size: 14px;
	}
	.icons {
		position: absolute;
		right: 20px;
		display: flex;
		gap: 26px;
	}
	svg {
		width: 30px;
		height: 30px;
		fill: none;
		stroke: var(--color-blue);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
