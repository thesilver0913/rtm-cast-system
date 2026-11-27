<script lang="ts">
	import { formatKilopost } from '../core/derive.ts';
	import type { HazardState, Position } from '../core/types.ts';

	let { destination, hazard, position }: { destination: string; hazard: HazardState; position: Position } =
		$props();
</script>

<div class="bar">
	<span class="icon">
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<rect x="5" y="3" width="14" height="18" rx="2.5" />
			<path d="M5 8h14M5 13h14M10 8v13" />
		</svg>
	</span>
	<span class="destination">{destination}<small>行き</small></span>
	<span class="hazard" class:inside={hazard === 'inside'}>浸水域</span>
	<span class="kilopost" class:invalid={!position.valid}>{formatKilopost(position.kilopost)}</span>
</div>

<style>
	.bar {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 14px;
		height: 52px;
		padding: 0 16px;
		background: var(--color-surface-1);
	}
	.icon {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: 8px;
		background: var(--color-surface-2);
	}
	svg {
		width: 22px;
		height: 22px;
		fill: none;
		stroke: var(--color-blue);
		stroke-width: 1.8;
	}
	.destination,
	.hazard,
	.kilopost {
		text-box: trim-both cap alphabetic;
	}
	.destination {
		margin-left: 6px;
		font-size: 22px;
		font-weight: 700;
	}
	small {
		margin-left: 4px;
		font-size: 13px;
	}
	.hazard {
		margin-left: auto;
		padding: 6px 10px;
		border-radius: 6px;
		background: var(--color-surface-2);
		font-size: 13px;
		color: var(--color-text-secondary);
	}
	.hazard.inside {
		background: var(--color-orange);
		color: var(--color-bg);
		font-weight: 700;
	}
	.kilopost {
		font-size: 18px;
	}
	.kilopost.invalid {
		color: var(--color-text-secondary);
	}
</style>
