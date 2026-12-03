import { describe, expect, it } from "vitest";
import { DueDay } from "../src/domain/due-day";

describe("DueDay", () => {
	it("validates calendar days", () => {
		expect(DueDay.isValid("2026-11-19")).toBe(true);
		expect(DueDay.isValid("2026-02-30")).toBe(false);
		expect(DueDay.isValid("2026-1-9")).toBe(false);
		expect(DueDay.isValid("tomorrow")).toBe(false);
		expect(DueDay.isValid("2026-13-01")).toBe(false);
	});

	it("converts between days and ISO timestamps", () => {
		expect(DueDay.toIso("2026-11-19")).toBe("2026-11-19T00:00:00.000Z");
		expect(DueDay.fromIso("2026-11-19T00:00:00.000Z")).toBe("2026-11-19");
	});

	it("formats local dates", () => {
		expect(DueDay.fromDate(new Date(2026, 0, 5))).toBe("2026-01-05");
	});

	it("reads a day as local midnight", () => {
		expect(DueDay.toLocalDate("2026-01-05")).toEqual(new Date(2026, 0, 5));
	});

	it("does day arithmetic across month boundaries", () => {
		expect(DueDay.add("2026-11-30", 1)).toBe("2026-12-01");
		expect(DueDay.add("2026-03-01", -1)).toBe("2026-02-28");
		expect(DueDay.daysBetween("2026-11-19", "2026-11-26")).toBe(7);
		expect(DueDay.weekday("2026-11-19")).toBe(4);
	});

	it("detects overdue days", () => {
		expect(DueDay.isOverdue("2026-11-18", "2026-11-19")).toBe(true);
		expect(DueDay.isOverdue("2026-11-19", "2026-11-19")).toBe(false);
	});

	it("finds the next Monday", () => {
		expect(DueDay.nextWeek("2026-11-19")).toBe("2026-11-23");
		expect(DueDay.nextWeek("2026-11-23")).toBe("2026-11-30");
		expect(DueDay.nextWeek("2026-11-22")).toBe("2026-11-23");
	});
});
