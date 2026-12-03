import { describe, expect, it } from "vitest";
import { Task } from "../src/domain/task";
import { createService } from "./support/fixtures";

describe("repeating tasks", () => {
	it("stores, replaces and removes a repeat rule", async () => {
		const service = createService();
		const task = await service.create("u", { title: "A", repeat: { frequency: "daily" } });
		expect(task.toJSON().repeat).toEqual({ frequency: "daily" });
		expect(Task.restore(task.toRecord()).repeat).toEqual({ frequency: "daily" });
		const weekly = await service.update("u", task.id, {
			repeat: { frequency: "weekly", weekdays: [5, 1, 5] },
		});
		expect(weekly.repeat).toEqual({ frequency: "weekly", weekdays: [1, 5] });
		const monthly = await service.update("u", task.id, {
			repeat: { frequency: "monthly", monthDay: 31 },
		});
		expect(monthly.repeat).toEqual({ frequency: "monthly", monthDay: 31 });
		const yearly = await service.update("u", task.id, { repeat: { frequency: "yearly" } });
		expect(yearly.repeat).toEqual({ frequency: "yearly" });
		expect((await service.update("u", task.id, { repeat: null })).repeat).toBeNull();
	});

	it("restores records saved before repeating existed", () => {
		const { repeat: _repeat, ...legacy } = Task.create("u", "1", "A", new Date()).toRecord();
		expect(Task.restore(legacy).repeat).toBeNull();
	});

	it("creates the next occurrence once, with a fresh state and no provider links", async () => {
		const service = createService();
		const task = await service.create("u", {
			id: "water",
			title: "Water",
			repeat: { frequency: "daily" },
			dueDate: "2099-05-01T00:00:00.000Z",
			remindAt: "2099-05-01T09:00:00.000Z",
			steps: [{ id: "s", title: "Fill", completed: true }],
			myDay: "2099-05-01",
			position: 4,
			providers: { remote: "r1" },
		});
		expect(await service.advance(task)).toBeNull();
		const done = await service.update("u", task.id, { completed: true });
		const advance = (await service.advance(done))!;
		expect(advance.completed.repeat).toBeNull();
		expect(advance.next.toJSON()).toMatchObject({
			id: "water-r20990502",
			completed: false,
			dueDate: "2099-05-02T00:00:00.000Z",
			remindAt: "2099-05-02T09:00:00.000Z",
			repeat: { frequency: "daily" },
			steps: [{ id: "s", title: "Fill", completed: false }],
			myDay: null,
			position: null,
		});
		expect(advance.next.providers.values).toEqual({});
		await service.update("u", advance.next.id, { title: "Renamed" });
		expect((await service.advance(done))!.next.title).toBe("Renamed");
		expect(await service.list("u")).toHaveLength(2);
	});

	it("starts from today for a task without a due date or reminder", async () => {
		const service = createService();
		const task = await service.create("u", {
			title: "A",
			completed: true,
			repeat: { frequency: "daily" },
		});
		const { next } = (await service.advance(task))!;
		expect(next.dueDay).not.toBeNull();
		expect(next.remindAt).toBeNull();
	});

	it("refuses rules that make no sense", async () => {
		const service = createService();
		for (const repeat of [
			"daily",
			{},
			{ frequency: "hourly" },
			{ frequency: "weekly" },
			{ frequency: "weekly", weekdays: [] },
			{ frequency: "weekly", weekdays: [7] },
			{ frequency: "weekly", weekdays: [1.5] },
			{ frequency: "monthly", monthDay: 0 },
			{ frequency: "yearly", monthDay: "1" },
		]) {
			await expect(service.create("u", { title: "A", repeat })).rejects.toThrow(/repeat/);
		}
	});
});
