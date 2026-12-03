import { describe, expect, it } from "vitest";
import { RepeatSeries, type RepeatingTask } from "../src/domain/repeat-series";

const TODAY = "2026-11-19";

const TASK: RepeatingTask = {
	id: "water",
	completed: true,
	repeat: { frequency: "daily" },
	dueDay: TODAY,
	remindAt: new Date(2026, 10, 19, 9, 0).toISOString(),
};

describe("RepeatSeries", () => {
	it("names the next occurrence after the series and moves its reminder with it", () => {
		expect(RepeatSeries.next(TASK, TODAY)).toEqual({
			id: "water-r20261120",
			dueDay: "2026-11-20",
			remindAt: new Date(2026, 10, 20, 9, 0).toISOString(),
		});
	});

	it("replaces the date in the id and keeps it within the id limit", () => {
		expect(RepeatSeries.next({ ...TASK, id: "water-r20261119" }, TODAY)!.id).toBe(
			"water-r20261120",
		);
		expect(RepeatSeries.next({ ...TASK, id: "a".repeat(64) }, TODAY)!.id).toBe(
			`${"a".repeat(54)}-r20261120`,
		);
	});

	it("counts from today without a due date or a reminder", () => {
		expect(RepeatSeries.next({ ...TASK, dueDay: null, remindAt: null }, TODAY)).toMatchObject({
			dueDay: "2026-11-20",
			remindAt: null,
		});
	});

	it("has nothing next while the task is open or does not repeat", () => {
		expect(RepeatSeries.next({ ...TASK, completed: false }, TODAY)).toBeNull();
		expect(RepeatSeries.next({ ...TASK, repeat: null }, TODAY)).toBeNull();
	});
});
