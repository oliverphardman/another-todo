import { DueDay } from "./due-day";
import { Recurrence, type RepeatRule } from "./recurrence";

export interface RepeatingTask {
	readonly id: string;
	readonly completed: boolean;
	readonly repeat: RepeatRule | null;
	readonly dueDay: string | null;
	readonly remindAt: string | null;
}

export interface Occurrence {
	readonly id: string;
	readonly dueDay: string;
	readonly remindAt: string | null;
}

const SUFFIX = /-r\d{8}$/;
const SERIES_LENGTH = 54;

export class RepeatSeries {
	static next(task: RepeatingTask, today: string): Occurrence | null {
		if (!task.completed || task.repeat === null) {
			return null;
		}
		const due = task.dueDay ?? today;
		const next = new Recurrence(task.repeat).upcoming(due, today);
		const series = task.id.replace(SUFFIX, "").slice(0, SERIES_LENGTH);
		return {
			id: `${series}-r${next.replaceAll("-", "")}`,
			dueDay: next,
			remindAt: RepeatSeries.moved(task.remindAt, DueDay.daysBetween(due, next)),
		};
	}

	private static moved(instant: string | null, days: number): string | null {
		if (instant === null) {
			return null;
		}
		const moved = new Date(instant);
		moved.setDate(moved.getDate() + days);
		return moved.toISOString();
	}
}
