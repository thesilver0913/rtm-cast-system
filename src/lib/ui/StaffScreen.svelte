<!--
	スタフ（行先の左のボタンで運転の画面に重ねて表示、× で閉じる。docs/spec.md 6 章）。
	実機のスタフ（docs/assets/reference-staff-and-trains.png の左）に準じた白基調の静的な時刻表。運転状態による変化なし。
	最上部に「時刻表」と ×、その下に行路番号、行先・列車番号・編成両数・車両形式・区間の制限速度の枠、
	表は運転時分・停車場名・着・発（通）・着発線。制限速度の列と記事の列はデータがないため省略。
-->
<script lang="ts">
	import { formatClockParts, formatSegment, sectionSpeedRows, segmentSeconds } from '../core/derive.ts';
	import type { SecondsOfDay, TripState } from '../core/types.ts';
	import { checkTextInsets } from './text-inset.ts';

	let {
		trip,
		work,
		onclose
	}: {
		trip: TripState;
		/** 行路名と、その行路での列車の順番（例「桜11 - 1」） */
		work: string;
		/** 右上の「×」の押下 */
		onclose: () => void;
	} = $props();

	// __checkTextInsets() は文字の余白の検査（src/lib/ui/text-inset.ts）
	$effect(() => {
		if (import.meta.env.DEV || import.meta.env.MODE === 'demo') Object.assign(globalThis, { __checkTextInsets: checkTextInsets });
	});

	const stops = $derived(trip.timetable.stops);
	// 区間の制限速度は始発からの 2 区間（ヘッダーと同じ導出）
	const speeds = $derived(
		sectionSpeedRows(trip.timetable, trip.master.speedLimits, trip.master.stations, stops[0]?.kilopost ?? 0)
	);

	// 時刻は表の最初の時刻と時の変わり目だけ「時.分」、それ以外は分のみ。秒は小さく
	type Cell = { main: string; sec: string } | null;
	const cells = $derived.by(() => {
		let lastHour: number | null = null;
		const cell = (t: SecondsOfDay | null): Cell => {
			if (t === null) return null;
			const { hm, sec } = formatClockParts(t);
			const hour = Math.floor(t / 3600);
			const main = hour === lastHour ? hm.slice(hm.indexOf('.') + 1) : hm;
			lastHour = hour;
			return { main, sec };
		};
		return stops.map((s, i) => ({
			// 発のみの停車（変換で着 = 発）は、紙のスタフに合わせて着を空欄に
			arr: s.kind === 'pass' || i === 0 || s.arrival === s.departure ? null : cell(s.arrival),
			dep: cell(s.departure)
		}));
	});
</script>

<div class="staff" role="dialog" aria-label="時刻表">
	<div class="title">
		<h2>時刻表</h2>
		<button type="button" class="close" aria-label="閉じる" onclick={onclose}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
		</button>
	</div>

	<div class="sheet">
		<p class="work">行路番号　{work}</p>
		<div class="head">
			<div class="ident">
				<span class="dest">{trip.train.destination}</span>
				<span class="no">{trip.timetable.trainNo}</span>
			</div>
			<div class="cars" aria-label="編成両数"><span>{trip.train.formation.carCount}</span></div>
			<div class="model" aria-label="車両形式"><span>{trip.train.formation.model}</span></div>
			<div class="speeds" aria-label="区間の制限速度">
				{#each speeds as r (r.from + r.to)}
					<span class="speed">{r.from}〜{r.to}<b>{r.kmh}</b></span>
				{/each}
			</div>
		</div>

		<div class="table" role="table" aria-label="時刻表">
			<div class="row labels" role="row">
				{#each ['運転時分', '停車場名', '着', '発（通）', '着発線'] as label (label)}
					<span class="label" role="columnheader">{label}</span>
				{/each}
			</div>
			<div class="body">
				<!-- 運転時分は駅と駅の間（行の境目）に配置 -->
				<div class="runs" aria-hidden="true">
					{#each stops as s, i (s.id)}
						{@const seg = i > 0 ? segmentSeconds(stops[i - 1], s) : null}
						<span class="run" class:first={i === 0}>
							{#if seg !== null}{formatSegment(seg).min}<small>{formatSegment(seg).sec}</small>{/if}
						</span>
					{/each}
					<span class="run last"></span>
				</div>
				<div class="stops">
					{#each stops as s, i (s.id)}
						{@const c = cells[i]}
						<div class="row" role="row">
							<span class="name" class:stop={s.kind === 'stop'} class:one={[...s.station].length === 1} role="cell">{s.station}</span>
							<span class="cell time" role="cell" aria-label={s.kind === 'pass' ? '通過' : '着'}>
								{#if s.kind === 'pass'}
									<svg class="pass" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M6 12l6 8 6-8Z" /></svg>
								{:else if c.arr}{c.arr.main}<small>{c.arr.sec}</small>{/if}
							</span>
							<span class="cell time" role="cell" aria-label={s.kind === 'pass' ? '通過' : '発'}>
								{#if c.dep}{c.dep.main}<small>{c.dep.sec}</small>{:else if i === stops.length - 1}={:else}||{/if}
							</span>
							<span class="cell track" role="cell">{s.kind === 'stop' ? s.plannedTrack : ''}</span>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.staff {
		position: fixed;
		inset: 0;
		z-index: 10;
		display: flex;
		flex-direction: column;
		background: var(--color-text);
		color: var(--color-bg);
	}
	.title {
		position: relative;
		padding: calc(env(safe-area-inset-top) + 16px) 0 16px;
		background: var(--color-bg);
		color: var(--color-text);
	}
	h2 {
		margin: 0;
		text-align: center;
		text-box: trim-both cap alphabetic;
		font-size: 18px;
		font-weight: 600;
	}
	.close {
		position: absolute;
		right: 6px;
		bottom: 0;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		padding: 0;
		border: none;
		background: none;
	}
	.close svg {
		width: 26px;
		height: 26px;
	}
	.close path {
		stroke: var(--color-blue);
		stroke-width: 2;
		stroke-linecap: round;
	}

	.sheet {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 40px 24px;
	}
	.work {
		margin: 28px 0 14px;
		text-align: right;
		text-box: trim-both cap alphabetic;
		font-size: 22px;
		font-weight: 500;
	}

	/* 行先・列車番号・編成両数・車両形式・制限速度の枠 */
	.head {
		display: grid;
		grid-template-columns: 250px 100px 90px 1fr;
		height: 100px;
		border: 2px solid var(--color-bg);
	}
	.head > * + * {
		border-left: 1px solid var(--color-bg);
	}
	.ident {
		display: grid;
		grid-template-rows: 1fr 1fr;
	}
	.dest,
	.no {
		display: block;
		align-content: center;
		text-align: center;
		text-box: trim-both cap alphabetic;
		letter-spacing: 0.2em;
		font-weight: 700;
	}
	.dest {
		border-bottom: 1px solid var(--color-bg);
		font-size: 28px;
	}
	.no {
		font-size: 26px;
	}
	.cars,
	.model {
		display: grid;
		place-items: center;
	}
	.cars span,
	.model span,
	.speed {
		display: block;
		text-box: trim-both cap alphabetic;
	}
	.cars span {
		font-size: 64px;
		font-weight: 600;
		color: var(--color-red);
	}
	.model span {
		font-size: 26px;
		font-weight: 600;
	}
	.speeds {
		display: flex;
		flex-direction: column;
		justify-content: space-evenly;
		padding: 0 18px;
	}
	.speed {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		font-size: 22px;
		font-weight: 600;
	}
	.speed b {
		font-size: 34px;
		font-weight: 600;
	}

	/* 時刻表 */
	.row {
		display: grid;
		grid-template-columns: 210px 150px 180px 1fr;
		height: 60px;
	}
	.labels {
		grid-template-columns: 90px 210px 150px 180px 1fr;
		height: 50px;
		border: 2px solid var(--color-bg);
		border-top: none;
	}
	.label {
		display: block;
		align-content: center;
		text-align: center;
		text-box: trim-both cap alphabetic;
		font-size: 16px;
		color: var(--color-ink-secondary);
	}
	.label + .label {
		border-left: 1px solid var(--color-text-secondary);
	}
	.body {
		display: grid;
		grid-template-columns: 90px 1fr;
		border: 2px solid var(--color-bg);
		border-top: 1px solid var(--color-text-secondary);
	}
	.runs {
		display: flex;
		flex-direction: column;
		border-right: 1px solid var(--color-text-secondary);
	}
	/* 運転時分の欄は行の境目に中心を合わせるため、最初と最後を半分の高さに */
	.run {
		display: flex;
		align-items: center;
		padding-left: 12px;
		height: 60px;
		box-sizing: border-box;
		font-size: 30px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.run.first,
	.run.last {
		height: 30px;
	}
	.stops .row + .row {
		border-top: 1px solid var(--color-text-secondary);
	}
	/* 停車場名は字間を均等に広げる。停車駅は桃色の地 */
	.name {
		display: block;
		align-content: center;
		padding: 0 18px;
		white-space: nowrap;
		text-align: justify;
		text-align-last: justify;
		text-box: trim-both cap alphabetic;
		font-size: 26px;
		font-weight: 600;
	}
	/* 1 字の駅名は中央 */
	.name.one {
		text-align-last: center;
	}
	.name.stop {
		background: var(--color-staff-name);
	}
	.cell {
		display: block;
		align-content: center;
		text-box: trim-both cap alphabetic;
		border-left: 1px solid var(--color-text-secondary);
	}
	.cell.time {
		padding-right: 20px;
		text-align: right;
		font-size: 30px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.cell.track {
		text-align: center;
		font-size: 22px;
	}
	/* 通過は着の欄に赤い下向きの矢印 */
	.pass {
		display: block;
		width: 30px;
		height: 30px;
		margin-left: auto;
		margin-right: calc(50% - 35px);
	}
	.pass path {
		fill: var(--color-red);
		stroke: var(--color-red);
		stroke-width: 3;
		stroke-linejoin: round;
	}
	small {
		margin-left: 6px;
		font-size: 0.6em;
		font-weight: 500;
	}
	.run small {
		margin-left: 10px;
	}
</style>
