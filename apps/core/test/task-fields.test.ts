import { describe, expect, it } from "vitest";
import { EntityId, Names, TaskFieldParser, ValidationError } from "../src";

describe("task fields", () => {
	it("keeps only known fields, validated and normalized", () => {
		expect(
			TaskFieldParser.parse({
				title: "A",
				completed: false,
				importance: "high",
				listId: "l",
				myDay: "2026-01-02",
				myDayDismissed: null,
				position: 1.5,
				steps: [{ id: "s", title: " x ", completed: true }],
				note: "n",
				dueDate: "2026-01-02",
				remindAt: null,
				repeat: { frequency: "weekly", weekdays: [3, 1, 3] },
				providers: {},
				other: 1,
			}),
		).toEqual({
			title: "A",
			completed: false,
			importance: "high",
			listId: "l",
			myDay: "2026-01-02",
			myDayDismissed: null,
			position: 1.5,
			steps: [{ id: "s", title: "x", completed: true }],
			note: "n",
			dueDate: "2026-01-02T00:00:00.000Z",
			remindAt: null,
			repeat: { frequency: "weekly", weekdays: [1, 3] },
		});
	});

	it("accepts clearing values and every kind of repeat", () => {
		expect(TaskFieldParser.parse({ listId: null, position: null, repeat: null })).toEqual({
			listId: null,
			position: null,
			repeat: null,
		});
		expect(TaskFieldParser.repeat({ frequency: "daily", monthDay: 3 })).toEqual({
			frequency: "daily",
		});
		expect(TaskFieldParser.repeat({ frequency: "yearly" })).toEqual({ frequency: "yearly" });
		expect(TaskFieldParser.repeat({ frequency: "monthly", monthDay: 31 })).toEqual({
			frequency: "monthly",
			monthDay: 31,
		});
	});

	it.each([
		{ title: 1 },
		{ completed: "yes" },
		{ importance: "low" },
		{ listId: "" },
		{ listId: 1 },
		{ myDay: "2026-02-30" },
		{ myDay: 1 },
		{ position: "1" },
		{ position: Number.NaN },
		{ steps: {} },
		{ steps: new Array(101).fill({}) },
		{ steps: [null] },
		{ steps: [{ id: "s", title: " ", completed: true }] },
		{ steps: [{ id: "s", title: "x".repeat(257), completed: true }] },
		{ steps: [{ id: "s", title: "x", completed: 1 }] },
		{ steps: [{ id: "bad id", title: "x", completed: true }] },
		{ note: 1 },
		{ note: "x".repeat(10001) },
		{ dueDate: "soon" },
		{ remindAt: 1 },
		{ repeat: "daily" },
		{ repeat: { frequency: "weekly" } },
		{ repeat: { frequency: "weekly", weekdays: [] } },
		{ repeat: { frequency: "weekly", weekdays: [7] } },
		{ repeat: { frequency: "monthly", monthDay: 32 } },
	])("refuses %j", (input) => {
		expect(() => TaskFieldParser.parse(input)).toThrow(ValidationError);
	});

	it("trims names and refuses empty ones", () => {
		expect(Names.task(" a ")).toBe("a");
		expect(Names.list(" b ")).toBe("b");
		expect(() => Names.task(" ")).toThrow("Task title must not be empty");
		expect(() => Names.list("")).toThrow("List name must not be empty");
		expect(() => EntityId.parse(1)).toThrow(ValidationError);
	});
});
