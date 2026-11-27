// 開発用のサンプル（data/sample/trip.json）から TripState を作る。
// ponytail: M4 で MasterSource に置き換える。それまでの仮の入口
import raw from '../../data/sample/trip.json';
import type { TripState } from './core/types.ts';
import { INITIAL_CLOCK } from './state/trip.svelte.ts';

const sample = raw as unknown as Pick<TripState, 'train' | 'timetable' | 'master' | 'notices' | 'position'>;

export function sampleTripState(): TripState {
	return {
		train: sample.train,
		timetable: sample.timetable,
		master: sample.master,
		notices: sample.notices,
		position: sample.position,
		clock: INITIAL_CLOCK,
		phase: 'running',
		actuals: [],
		selectedNoticeId: null,
		hazard: 'outside'
	};
}
