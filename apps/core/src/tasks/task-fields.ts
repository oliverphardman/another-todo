import { DueDay } from "../domain/due-day";
import { FREQUENCIES, type Frequency, type RepeatRule } from "../domain/recurrence";
import type { TaskStep } from "../domain/task-step";
import { ValidationError } from "../errors";
import { EntityId } from "./entity-id";

export type TaskImportance = "normal" | "high";

export interface TaskFields {
	readonly title?: string;
	readonly completed?: boolean;
	readonly importance?: TaskImportance;
	readonly listId?: string | null;
	readonly myDay?: string | null;
	readonly myDayDismissed?: string | null;
	readonly position?: number | null;
	readonly steps?: readonly TaskStep[];
	readonly note?: string;
	readonly dueDate?: string | null;
	readonly remindAt?: string | null;
	readonly repeat?: RepeatRule | null;
}

type Parsers = {
	readonly [Field in keyof Required<TaskFields>]: (value: unknown) => TaskFields[Field];
};

export class TaskFieldParser {
	private static readonly PARSERS: Parsers = {
		title: (value) => TaskFieldParser.title(value),
		completed: (value) => TaskFieldParser.completed(value),
		importance: (value) => TaskFieldParser.importance(value),
		listId: (value) => TaskFieldParser.listId(value),
		myDay: (value) => TaskFieldParser.day(value, "myDay"),
		myDayDismissed: (value) => TaskFieldParser.day(value, "myDayDismissed"),
		position: (value) => TaskFieldParser.position(value),
		steps: (value) => TaskFieldParser.steps(value),
		note: (value) => TaskFieldParser.note(value),
		dueDate: (value) => TaskFieldParser.instant(value, "dueDate"),
		remindAt: (value) => TaskFieldParser.instant(value, "remindAt"),
		repeat: (value) => TaskFieldParser.repeat(value),
	};

	static parse(input: Readonly<Record<string, unknown>>): TaskFields {
		return Object.fromEntries(
			Object.entries(TaskFieldParser.PARSERS)
				.filter(([field]) => input[field] !== undefined)
				.map(([field, parse]) => [field, parse(input[field])]),
		) as TaskFields;
	}

	static title(value: unknown): string {
		if (typeof value !== "string") {
			throw new ValidationError("title must be a string");
		}
		return value;
	}

	static completed(value: unknown): boolean {
		if (typeof value !== "boolean") {
			throw new ValidationError("completed must be a boolean");
		}
		return value;
	}

	static importance(value: unknown): TaskImportance {
		if (value !== "normal" && value !== "high") {
			throw new ValidationError("importance must be normal or high");
		}
		return value;
	}

	static listId(value: unknown): string | null {
		if (value === null) {
			return null;
		}
		if (typeof value !== "string" || value.length === 0) {
			throw new ValidationError("listId must be a non-empty string or null");
		}
		return value;
	}

	static day(value: unknown, field: string): string | null {
		if (value === null) {
			return null;
		}
		if (typeof value !== "string" || !DueDay.isValid(value)) {
			throw new ValidationError(`${field} must be a YYYY-MM-DD date or null`);
		}
		return value;
	}

	static position(value: unknown): number | null {
		if (value === null) {
			return null;
		}
		if (typeof value !== "number" || !Number.isFinite(value)) {
			throw new ValidationError("position must be a number or null");
		}
		return value;
	}

	static steps(value: unknown): TaskStep[] {
		if (!Array.isArray(value) || value.length > 100) {
			throw new ValidationError("steps must be an array of at most 100 steps");
		}
		return value.map((item: unknown) => {
			const { id, title, completed } = (item ?? {}) as Record<string, unknown>;
			if (typeof title !== "string" || title.trim().length === 0 || title.length > 256) {
				throw new ValidationError("a step title must be 1 to 256 characters");
			}
			if (typeof completed !== "boolean") {
				throw new ValidationError("a step's completed must be a boolean");
			}
			return { id: EntityId.parse(id), title: title.trim(), completed };
		});
	}

	static note(value: unknown): string {
		if (typeof value !== "string" || value.length > 10000) {
			throw new ValidationError("note must be a string of at most 10000 characters");
		}
		return value;
	}

	static instant(value: unknown, field: string): string | null {
		if (value === null) {
			return null;
		}
		const parsed = typeof value === "string" ? new Date(value) : new Date(Number.NaN);
		if (Number.isNaN(parsed.getTime())) {
			throw new ValidationError(`${field} must be an ISO 8601 date string or null`);
		}
		return parsed.toISOString();
	}

	static repeat(value: unknown): RepeatRule | null {
		if (value === null) {
			return null;
		}
		const { frequency, weekdays, monthDay } = Object(value) as Record<string, unknown>;
		if (!FREQUENCIES.includes(frequency as Frequency)) {
			throw new ValidationError(`repeat.frequency must be one of ${FREQUENCIES.join(", ")}`);
		}
		if (frequency === "weekly") {
			return { frequency, weekdays: TaskFieldParser.weekdays(weekdays) };
		}
		if (frequency === "daily" || monthDay === undefined) {
			return { frequency: frequency as Frequency };
		}
		if (!TaskFieldParser.isWhole(monthDay, 1, 31)) {
			throw new ValidationError("repeat.monthDay must be a day from 1 to 31");
		}
		return { frequency: frequency as Frequency, monthDay };
	}

	private static weekdays(value: unknown): number[] {
		if (
			!Array.isArray(value) ||
			value.length === 0 ||
			!value.every((day) => TaskFieldParser.isWhole(day, 0, 6))
		) {
			throw new ValidationError("a weekly repeat needs weekdays from 0 (Sunday) to 6 (Saturday)");
		}
		return [...new Set(value as number[])].sort((a, b) => a - b);
	}

	private static isWhole(value: unknown, from: number, to: number): value is number {
		return Number.isInteger(value) && (value as number) >= from && (value as number) <= to;
	}
}
