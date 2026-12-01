import { describe, expect, it } from "vitest";
import { AppSettings } from "../src/state/app-settings";
import { TodoStore } from "../src/state/todo-store";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalDatabase } from "../src/storage/local-database";
import { FixedClock, RecordingSoundPlayer, SequenceIds } from "./support/fakes";

function setup() {
	const database = new LocalDatabase(new MemoryKeyValueStore());
	const store = new TodoStore(
		database,
		new SequenceIds(),
		new FixedClock(),
		{ request: () => undefined },
		new RecordingSoundPlayer(),
		new AppSettings(new MemoryKeyValueStore()),
	);
	return { database, store };
}

describe("provider links in the store", () => {
	it("imports a list under a given id with its link", () => {
		const { store, database } = setup();
		expect(store.importList("given", "  Work ", { other: "x" })).toBe("given");
		expect(store.get().lists[0]!.data).toMatchObject({ name: "Work", providers: { other: "x" } });
		expect(database.get().outbox).toMatchObject([
			{ kind: "createList", list: { providers: { other: "x" } } },
		]);
	});

	it("adds links to lists and tasks and queues them", async () => {
		const { store, database } = setup();
		const listId = store.addList("Work")!;
		const taskId = store.addTask("Task")!;
		await database.apply((snapshot) => ({ ...snapshot, outbox: [] }));
		store.linkList(listId, { one: "1" });
		store.linkList("missing", { one: "1" });
		store.linkTask(taskId, { one: "2" });
		store.linkTask(taskId, { two: "3" });
		expect(store.get().lists[0]!.providers).toEqual({ one: "1" });
		expect(store.get().tasks[0]!.providers).toEqual({ one: "2", two: "3" });
		expect(database.get().outbox).toMatchObject([
			{ kind: "linkList", listId, providers: { one: "1" } },
			{ kind: "updateTask", taskId, changes: { providers: { one: "2", two: "3" } } },
		]);
	});

	it("does not link a list someone else shared, which the server would refuse", async () => {
		const { store, database } = setup();
		await database.apply((snapshot) => ({
			...snapshot,
			lists: [{ id: "theirs", name: "Theirs", createdAt: "x", owned: false }],
		}));
		store.linkList("theirs", { one: "1" });
		expect(store.get().lists[0]!.providers).toEqual({});
		expect(database.get().outbox).toEqual([]);
	});

	it("does not pass links on to the next occurrence of a repeating task", () => {
		const { store } = setup();
		const taskId = store.addTask("Water")!;
		store.setRepeat(taskId, { frequency: "daily" });
		store.linkTask(taskId, { one: "1" });
		store.toggleCompleted(taskId);
		const next = store.get().tasks.find((task) => task.id !== taskId)!;
		expect(next.providers).toEqual({});
		expect(store.get().tasks.find((task) => task.id === taskId)!.providers).toEqual({ one: "1" });
	});
});
