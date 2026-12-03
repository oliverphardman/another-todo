import { describe, expect, it } from "vitest";
import { TaskSteps } from "../src/domain/task-step";
import { SystemClock } from "../src/ports";

describe("TaskSteps", () => {
	const current = [{ id: "first", title: "Old", completed: false }];

	it("keeps the id of each step in place and names the new ones", () => {
		const steps = [
			{ title: "Renamed", completed: true },
			{ title: "Added", completed: false },
		];
		expect(TaskSteps.identify(steps, current, { next: () => "new" })).toEqual([
			{ id: "first", title: "Renamed", completed: true },
			{ id: "new", title: "Added", completed: false },
		]);
	});

	it("reopens every step", () => {
		expect(TaskSteps.reopened([{ ...current[0]!, completed: true }])).toEqual(current);
	});
});

describe("SystemClock", () => {
	it("tells the current time", () => {
		const before = Date.now();
		expect(new SystemClock().now().getTime()).toBeGreaterThanOrEqual(before);
	});
});
