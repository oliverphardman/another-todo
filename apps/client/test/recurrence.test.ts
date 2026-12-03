import { describe, expect, it } from "vitest";
import { Task } from "../src/domain/task";
import { I18n } from "../src/i18n/i18n";
import { taskData } from "./support/fakes";

const TODAY = "2026-11-19";

describe("Task.nextOccurrence", () => {
	const repeating = new Task(
		taskData({
			id: "a".repeat(64),
			completed: true,
			dueDate: "2026-11-19T00:00:00.000Z",
			remindAt: new Date(2026, 10, 19, 9, 0).toISOString(),
			repeat: { frequency: "daily" },
			myDay: TODAY,
			position: 4,
			note: "Keep",
			steps: [{ id: "s", title: "Step", completed: true }],
		}),
	);

	it("copies the task onto the next day with a fresh state", () => {
		const next = repeating.nextOccurrence(TODAY, "now")!;
		expect(next.data).toMatchObject({
			id: `${"a".repeat(54)}-r20261120`,
			completed: false,
			dueDate: "2026-11-20T00:00:00.000Z",
			remindAt: new Date(2026, 10, 20, 9, 0).toISOString(),
			repeat: { frequency: "daily" },
			myDay: null,
			position: null,
			note: "Keep",
			steps: [{ id: "s", title: "Step", completed: false }],
			createdAt: "now",
		});
	});

	it("gives every device the same id, which does not grow along a series", () => {
		const second = repeating.nextOccurrence(TODAY, "now")!.with({ completed: true });
		expect(second.nextOccurrence(TODAY, "later")!.id).toBe(`${"a".repeat(54)}-r20261121`);
	});

	it("counts from today when there is no due date or reminder", () => {
		const loose = repeating.with({ dueDate: null, remindAt: null });
		expect(loose.nextOccurrence(TODAY, "now")!.data).toMatchObject({
			dueDate: "2026-11-20T00:00:00.000Z",
			remindAt: null,
		});
	});

	it("has none while open or once it stops repeating", () => {
		expect(repeating.with({ completed: false }).nextOccurrence(TODAY, "now")).toBeNull();
		expect(repeating.with({ repeat: null }).nextOccurrence(TODAY, "now")).toBeNull();
	});
});

describe("repeat labels", () => {
	it("names each rule, ordering weekdays from the locale's first day", () => {
		const us = new I18n("en-US");
		expect(us.repeatLabel({ frequency: "daily" })).toBe("Daily");
		expect(us.repeatLabel({ frequency: "yearly" })).toBe("Yearly");
		expect(us.repeatLabel({ frequency: "weekly", weekdays: [0, 1] })).toBe("Weekly on Sun, Mon");
		expect(new I18n("en-GB").repeatLabel({ frequency: "weekly", weekdays: [0, 1] })).toBe(
			"Weekly on Mon, Sun",
		);
		expect(us.repeatLabel({ frequency: "weekly" })).toBe("Weekly on ");
	});
});
