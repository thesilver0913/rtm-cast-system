// TripStore のテスト。コアの遷移の runes の状態への反映と、無効な操作での参照の不変を確認。
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { TripState } from '../core/types.ts';
import { INITIAL_CLOCK, TripStore } from './trip.svelte.ts';

const sample = JSON.parse(readFileSync(new URL('../../../data/sample/trip.json', import.meta.url), 'utf8'));

function initial(): TripState {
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

test('dispatch によるコアの遷移の状態への反映', () => {
	const store = new TripStore(initial());
	store.dispatch({ type: 'selectNotice', id: 'n-2001' });
	expect(store.state.selectedNoticeId).toBe('n-2001');
	store.dispatch({ type: 'ackNotice', id: 'n-2001' });
	expect(store.state.notices[0].status).toBe('acking');
});

test('無効な操作での状態の参照の不変（再描画なし）', () => {
	const store = new TripStore(initial());
	const before = store.state;
	store.dispatch({ type: 'arrive', atSec: 49295 }); // 接近前の停車
	store.updateClock({ type: 'lost' }); // すでに端末時計
	expect(store.state).toBe(before);
});

test('位置の更新による接近と、停車・発車の実行', () => {
	const store = new TripStore(initial());
	store.updatePosition({ kilopost: 13600, accuracy: 5, updatedAtMs: 1, valid: true });
	expect(store.state.phase).toBe('approaching');
	store.dispatch({ type: 'arrive', atSec: 49295 });
	store.dispatch({ type: 'depart', atSec: 49352 });
	expect(store.state.actuals).toEqual([{ stationId: 'yokkaichi', arrival: 49295, departure: 49352 }]);
});

test('最初の同期による時計の server への切り替え', () => {
	const store = new TripStore(initial());
	expect(store.state.clock.source).toBe('device');
	store.updateClock({ type: 'sync', serverNowMs: 2_000, deviceNowMs: 1_000 });
	expect(store.state.clock).toEqual({ source: 'server', offsetMs: 1_000, lastSyncedAtMs: 1_000 });
});

test('can による操作の有効性の返却と、状態の不変', () => {
	const store = new TripStore(initial());
	const before = store.state;
	expect(store.can({ type: 'arrive', atSec: 49295 })).toBe(false); // 接近前
	expect(store.can({ type: 'undo' })).toBe(false); // 取り消す実績なし
	expect(store.can({ type: 'selectNotice', id: 'n-2001' })).toBe(true);
	expect(store.state).toBe(before);
	store.updatePosition({ kilopost: 13600, accuracy: 5, updatedAtMs: 1, valid: true });
	expect(store.can({ type: 'arrive', atSec: 49295 })).toBe(true);
});
