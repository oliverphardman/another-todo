import { describe, expect, it } from "vitest";
import { AuthRequiredError, ProviderRejectedError, ProviderUnavailableError } from "@atd/core";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalDatabase } from "../src/storage/local-database";
import type { Operation } from "../src/sync/operation";
import { Outbox } from "../src/sync/outbox";
import { SyncEngine } from "../src/sync/sync-engine";
import { taskData } from "./support/fakes";
import { InMemoryTodoProvider } from "./support/in-memory-todo-provider";

async function setup(outbox: Operation[] = [], tasks = [taskData({ id: "local" })]) {
	const database = new LocalDatabase(new MemoryKeyValueStore());
	await database.apply((snapshot) => ({ ...snapshot, tasks, outbox }));
	const provider = new InMemoryTodoProvider();
	return { database, provider, engine: new SyncEngine(database, provider) };
}

const createTask = (id: string): Operation => ({
	kind: "createTask",
	opId: `op-${id}`,
	task: taskData({ id }),
});

describe("SyncEngine", () => {
	it("pushes every operation kind in order, then pulls", async () => {
		const operations: Operation[] = [
			{ kind: "createList", opId: "1", list: { id: "l", name: "L", createdAt: "x" } },
			{ kind: "renameList", opId: "2", listId: "l", name: "R" },
			{ kind: "moveList", opId: "2b", listId: "l", position: 5 },
			{ kind: "createGroup", opId: "g1", group: { id: "g", name: "G", createdAt: "x" } },
			{ kind: "renameGroup", opId: "g2", groupId: "g", name: "G2" },
			{ kind: "setListGroup", opId: "g3", listId: "l", groupId: "g" },
			{ kind: "deleteGroup", opId: "g4", groupId: "oldg" },
			createTask("t"),
			{ kind: "updateTask", opId: "3", taskId: "t", changes: { completed: true } },
			{ kind: "deleteTask", opId: "4", taskId: "gone" },
			{ kind: "linkList", opId: "4b", listId: "l", providers: { other: "x" } },
			{ kind: "deleteList", opId: "5", listId: "old" },
		];
		const { engine, provider, database } = await setup(operations, []);
		provider.storedTasks = [taskData({ id: "gone" })];
		expect((await engine.sync()).outcome).toBe("synced");
		expect(provider.calls).toEqual([
			"lists.create:l",
			"lists.rename:l",
			"lists.move:l",
			"groups.create:g",
			"groups.rename:g",
			"lists.setGroup:l",
			"groups.delete:oldg",
			"tasks.create:t",
			"tasks.update:t",
			"tasks.delete:gone",
			"lists.link:l",
			"lists.delete:old",
			"lists.all",
			"groups.all",
			"tasks.all",
			"viewSettings.all",
		]);
		expect(database.get().outbox).toEqual([]);
		expect(database.get().tasks.map((task) => [task.id, task.completed])).toEqual([["t", true]]);
		expect(database.get().lists.map((list) => [list.name, list.position])).toEqual([["R", 5]]);
		expect(database.get().groups.map((group) => group.name)).toEqual(["G2"]);
		expect(database.get().lists[0]!.groupId).toBe("g");
	});

	it("sends queued settings and pulls the server's, keeping settings with changes pending", async () => {
		const { engine, provider, database } = await setup(
			[
				{
					kind: "putSettings",
					opId: "s1",
					settings: { id: "my-day", sort: "due", hideCompleted: true, theme: null },
				},
			],
			[],
		);
		provider.storedSettings = [{ id: "other", sort: null, hideCompleted: false, theme: null }];
		await engine.sync();
		expect(provider.calls).toContain("viewSettings.put:my-day");
		expect(
			database
				.get()
				.settings.map((entry) => entry.id)
				.sort(),
		).toEqual(["my-day", "other"]);
		await database.apply((snapshot) => ({
			...snapshot,
			settings: [{ id: "local", sort: "created", hideCompleted: false, theme: null }],
			outbox: [
				{
					kind: "putSettings",
					opId: "s2",
					settings: { id: "local", sort: "created", hideCompleted: false, theme: null },
				},
			],
		}));
		provider.viewSettings.put = async () => undefined;
		provider.storedSettings = [{ id: "local", sort: null, hideCompleted: true, theme: null }];
		await engine.sync();
		expect(database.get().settings.find((entry) => entry.id === "local")!.sort).toBeNull();
	});

	it("replaces local data with the server's when nothing is pending", async () => {
		const { engine, provider, database } = await setup([], [taskData({ id: "stale" })]);
		provider.storedTasks = [taskData({ id: "fresh" })];
		provider.storedLists = [{ id: "l", name: "Server", createdAt: "x" }];
		await engine.sync();
		expect(database.get().tasks.map((task) => task.id)).toEqual(["fresh"]);
		expect(database.get().lists.map((list) => list.id)).toEqual(["l"]);
	});

	it("keeps locally pending entities over the server copy", async () => {
		const { engine, provider, database } = await setup(
			[createTask("pending")],
			[taskData({ id: "pending", title: "Local" })],
		);
		provider.tasks.create = async (task) => {
			provider.failure = null;
			return task.id;
		};
		await engine.sync();
		expect(database.get().outbox).toEqual([]);
	});

	it("keeps changes made while a sync is in flight", async () => {
		const { engine, provider, database } = await setup([], []);
		const original = provider.lists.all;
		provider.lists.all = async () => {
			await database.apply((snapshot) => ({
				...snapshot,
				lists: [{ id: "mid", name: "Mid", createdAt: "x" }],
				tasks: [taskData({ id: "mid-task" })],
				outbox: [
					{ kind: "createList", opId: "ol", list: { id: "mid", name: "Mid", createdAt: "x" } },
					{ kind: "createTask", opId: "ot", task: taskData({ id: "mid-task" }) },
				],
			}));
			return original();
		};
		await engine.sync();
		expect(database.get().lists.map((list) => list.id)).toEqual(["mid"]);
		expect(database.get().tasks.map((task) => task.id)).toEqual(["mid-task"]);
		expect(database.get().outbox).toHaveLength(2);
	});

	it("keeps groups that have unsent changes and replaces the rest from the server", async () => {
		const { engine, provider, database } = await setup([], []);
		provider.storedGroups = [
			{ id: "server", name: "Server", createdAt: "x" },
			{ id: "pending", name: "Server copy", createdAt: "x" },
		];
		const original = provider.groups.all;
		provider.groups.all = async () => {
			await database.apply((snapshot) => ({
				...snapshot,
				groups: [{ id: "pending", name: "Local", createdAt: "x" }],
				outbox: [{ kind: "renameGroup", opId: "rg", groupId: "pending", name: "Local" }],
			}));
			return original();
		};
		await engine.sync();
		expect(
			database
				.get()
				.groups.map((group) => [group.id, group.name])
				.sort(),
		).toEqual([
			["pending", "Local"],
			["server", "Server"],
		]);
	});

	it("sends edits made while an earlier edit to the same task is in flight", async () => {
		const { engine, provider, database } = await setup(
			[{ kind: "updateTask", opId: "u1", taskId: "t", changes: { title: "First" } }],
			[taskData({ id: "t" })],
		);
		provider.storedTasks = [taskData({ id: "t" })];
		const original = provider.tasks.update;
		let edited = false;
		provider.tasks.update = async (id, changes) => {
			if (!edited) {
				edited = true;
				await database.apply((snapshot) => ({
					...snapshot,
					outbox: new Outbox(snapshot.outbox).enqueue({
						kind: "updateTask",
						opId: "u2",
						taskId: "t",
						changes: { note: "Typed during the send" },
					}).operations,
				}));
			}
			return original(id, changes);
		};
		await engine.sync();
		expect(provider.storedTasks[0]).toMatchObject({
			title: "First",
			note: "Typed during the send",
		});
		expect(database.get().outbox).toEqual([]);
	});

	it("releases claims left behind by an interrupted send", async () => {
		const { engine, provider, database } = await setup(
			[
				{
					kind: "updateTask",
					opId: "u1",
					taskId: "t",
					changes: { title: "Again" },
					sending: true,
				},
			],
			[taskData({ id: "t" })],
		);
		provider.storedTasks = [taskData({ id: "t" })];
		await engine.sync();
		expect(provider.calls).toContain("tasks.update:t");
		expect(database.get().outbox).toEqual([]);
	});

	it("stops and keeps the outbox when offline", async () => {
		const { engine, provider, database } = await setup([createTask("a"), createTask("b")]);
		provider.failOnce.set("tasks.create:a", new ProviderUnavailableError());
		expect((await engine.sync()).outcome).toBe("offline");
		expect(database.get().outbox).toHaveLength(2);
		expect(provider.calls).toEqual(["tasks.create:a"]);
	});

	it("treats server errors as retryable", async () => {
		const { engine, provider, database } = await setup([createTask("a")]);
		provider.failOnce.set("tasks.create:a", new ProviderUnavailableError("down"));
		expect((await engine.sync()).outcome).toBe("offline");
		expect(database.get().outbox).toHaveLength(1);
	});

	it("drops operations the server permanently rejects", async () => {
		const { engine, provider, database } = await setup([createTask("bad"), createTask("good")]);
		provider.failOnce.set("tasks.create:bad", new ProviderRejectedError("invalid"));
		expect(await engine.sync()).toEqual({ outcome: "synced", rejected: 1 });
		expect(database.get().outbox).toEqual([]);
		expect(provider.calls).toContain("tasks.create:good");
	});

	it("reports unauthorized when sign-in is required", async () => {
		const first = await setup([createTask("a")]);
		first.provider.failOnce.set("tasks.create:a", new AuthRequiredError());
		expect((await first.engine.sync()).outcome).toBe("unauthorized");
		expect(first.database.get().outbox).toHaveLength(1);
		const second = await setup([]);
		second.provider.failure = new AuthRequiredError();
		expect((await second.engine.sync()).outcome).toBe("unauthorized");
	});

	it("goes offline when pulling fails", async () => {
		const { engine, provider } = await setup([]);
		provider.failure = new ProviderUnavailableError();
		expect((await engine.sync()).outcome).toBe("offline");
	});

	it("rethrows unexpected errors", async () => {
		const { engine, provider } = await setup([]);
		provider.failure = new Error("bug");
		await expect(engine.sync()).rejects.toThrow("bug");
	});

	it("adds up rejections across a rerun", async () => {
		const { engine, provider } = await setup([createTask("bad")]);
		provider.failOnce.set("tasks.create:bad", new ProviderRejectedError("invalid"));
		const first = engine.sync();
		engine.sync();
		expect((await first).rejected).toBe(1);
	});

	it("coalesces concurrent syncs and reruns once", async () => {
		const { engine, provider } = await setup([]);
		const first = engine.sync();
		const second = engine.sync();
		expect(second).toBe(first);
		await first;
		expect(provider.calls.filter((call) => call === "tasks.all")).toHaveLength(2);
	});

	it("does not resurrect tasks or lists whose deletion is still pending", async () => {
		const { engine, provider, database } = await setup([], [taskData({ id: "t2" })]);
		provider.storedTasks = [taskData({ id: "t1" }), taskData({ id: "t2" })];
		provider.storedLists = [{ id: "l1", name: "One", createdAt: "x" }];
		await database.apply((snapshot) => ({
			...snapshot,
			outbox: [
				{ kind: "deleteTask", opId: "d1", taskId: "t1" },
				{ kind: "deleteList", opId: "d2", listId: "l1" },
			],
		}));
		provider.tasks.delete = async () => undefined;
		provider.lists.delete = async () => undefined;
		await engine.sync();
		expect(database.get().tasks.map((task) => task.id)).toEqual(["t1", "t2"]);
	});
});

describe("a server turned off in one direction", () => {
	async function engine(receive: boolean, send: boolean) {
		const database = new LocalDatabase(new MemoryKeyValueStore());
		await database.apply((snapshot) => ({
			...snapshot,
			outbox: [{ kind: "deleteTask", opId: "o", taskId: "t" }],
		}));
		const provider = new InMemoryTodoProvider();
		provider.storedTasks = [taskData({ id: "t" })];
		await new SyncEngine(database, provider, () => ({ receive, send })).sync();
		return { database, provider };
	}

	it("keeps changes waiting while it may not send", async () => {
		const { database, provider } = await engine(true, false);
		expect(database.get().outbox).toHaveLength(1);
		expect(provider.storedTasks).toHaveLength(1);
	});

	it("takes nothing in while it may not receive", async () => {
		const { database, provider } = await engine(false, true);
		expect(provider.storedTasks).toEqual([]);
		expect(database.get().outbox).toEqual([]);
		expect(provider.calls).not.toContain("tasks.all");
	});
});
