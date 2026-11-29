// TripState を Svelte の runes で包む層。状態の書き換えはここを経由。
// 画面は state の読み取りのみ、操作は dispatch(Command) で受理。
// アダプタ（位置・時計・編成両数・信号機・通告）は updatePosition / updateClock / updateCarCount / updateSignals / updateNotices で受理。

import { applyPosition, applyServerNotices, reduceClock, reduceTrip, type ClockEvent } from '../core/reduce.ts';
import type { ClockState, Command, Position, ServerNotice, Signal, TripState } from '../core/types.ts';

/** 起動時の時計。最初の同期までは端末時計（docs/spec.md の状態遷移） */
export const INITIAL_CLOCK: ClockState = { source: 'device', offsetMs: 0, lastSyncedAtMs: null };

export class TripStore {
	// 不変更新のため、深い追跡はせず参照の差し替えのみを監視
	#state = $state.raw() as TripState;

	constructor(initial: TripState) {
		this.#state = initial;
	}

	get state(): TripState {
		return this.#state;
	}

	/** その操作の現在の有効性（無効な操作で状態は不変）。ボタンの有効・無効に使用 */
	can = (cmd: Command): boolean => reduceTrip(this.#state, cmd) !== this.#state;

	dispatch = (cmd: Command): void => {
		this.#state = reduceTrip(this.#state, cmd);
	};

	updatePosition = (position: Position): void => {
		this.#state = applyPosition(this.#state, position);
	};

	/** 編成両数（WebCTC の編成から）。変化時のみ差し替え */
	updateCarCount = (carCount: number): void => {
		const { train } = this.#state;
		if (train.formation.carCount === carCount) return;
		this.#state = { ...this.#state, train: { ...train, formation: { ...train.formation, carCount } } };
	};

	/** 信号機（WebCTC から）。自前マスタの信号に追加 */
	updateSignals = (signals: Signal[]): void => {
		const { master } = this.#state;
		this.#state = { ...this.#state, master: { ...master, signals } };
	};

	/** 通告（バックエンドの自車あての一覧と、受領の送信待ち） */
	updateNotices = (server: ServerNotice[], pending: string[]): void => {
		this.#state = applyServerNotices(this.#state, server, pending);
	};

	updateClock = (ev: ClockEvent): void => {
		const clock = reduceClock(this.#state.clock, ev);
		if (clock !== this.#state.clock) this.#state = { ...this.#state, clock };
	};
}
