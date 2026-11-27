import { describe, expect, it } from "vitest";
import { DueDay } from "../src/domain/due-day";
import { ProviderIds } from "../src/providers/provider-ids";
import { LegacyMicrosoftLinks } from "../src/providers/microsoft/legacy-microsoft-links";
import { AppSettings } from "../src/state/app-settings";
import { TodoStore } from "../src/state/todo-store";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalDatabase } from "../src/storage/local-database";
import { LinkLedger, NO_LINKS } from "../src/sync/link-ledger";
import { ProviderMirror } from "../src/sync/provider-mirror";
import { FixedClock, RecordingSoundPlayer, SequenceIds } from "./support/fakes";
import { FakeExternalProvider } from "./support/fake-external-provider";

const ACCOUNT = "account-1";
const receiveOnly = { receive: true, send: false };
const sendOnly = { receive: false, send: true };

function device(remote = new FakeExternalProvider(), database?: LocalDatabase) {
	const local = database ?? new LocalDatabase(new MemoryKeyValueStore());
	const clock = new FixedClock();
	const ids = new SequenceIds();
	const store = new TodoStore(
		local,
		ids,
		clock,
		{ request: () => undefined },
		new RecordingSoundPlayer(),
		new AppSettings(new MemoryKeyValueStore()),
	);
	const storage = new MemoryKeyValueStore();
	const ledger = new LinkLedger(storage, "links", new LegacyMicrosoftLinks(storage));
	const mirror = new ProviderMirror(store, remote, ledger, ids, clock);
	return { store, remote, ledger, mirror, storage, database: local };
}

const titles = (store: TodoStore, listId: string | null) =>
	store
		.get()
		.tasks.filter((task) => task.listId === listId)
		.map((task) => task.title)
		.sort();

const remoteTitles = (remote: FakeExternalProvider, listId: string | null) =>
	remote.storedTasks
		.filter((task) => task.listId === listId)
		.map((task) => task.title)
		.sort();

describe("ProviderMirror", () => {
	it("brings lists and tasks in with every field the provider stores", async () => {
		const { store, remote, mirror } = device();
		const work = remote.addList("Work");
		remote.addTask(null, { title: "Default task", importance: "high" });
		remote.addTask(work.id, {
			title: "Report",
			completed: true,
			dueDate: DueDay.toIso("2026-12-24"),
			note: "Quarterly",
			steps: [
				{ id: "s1", title: "Draft", completed: true },
				{ id: "s2", title: "Send", completed: false },
			],
		});
		await mirror.run();
		const [list] = store.get().lists;
		expect(list!.name).toBe("Work");
		expect(titles(store, null)).toEqual(["Default task"]);
		expect(store.get().tasks.find((task) => task.title === "Default task")!.important).toBe(true);
		const report = store.get().tasks.find((task) => task.title === "Report")!;
		expect(report.listId).toBe(list!.id);
		expect([report.completed, report.dueDay, report.note]).toEqual([
			true,
			"2026-12-24",
			"Quarterly",
		]);
		expect(report.steps.map((step) => [step.title, step.completed])).toEqual([
			["Draft", true],
			["Send", false],
		]);
		expect(report.steps.map((step) => step.id)).not.toContain("s1");
	});

	it("records the provider's id on everything it brings in", async () => {
		const { store, remote, mirror } = device();
		const work = remote.addList("Work");
		const task = remote.addTask(work.id);
		await mirror.run();
		expect(store.get().lists[0]!.providers).toEqual({ [ACCOUNT]: work.id });
		expect(store.get().tasks[0]!.providers).toEqual({ [ACCOUNT]: task.id });
		expect(store.get().lists[0]!.id).toBe(ProviderIds.derive(ACCOUNT, "list", work.id));
		expect(store.get().tasks[0]!.id).toBe(ProviderIds.derive(ACCOUNT, "task", task.id));
	});

	it("sends local lists and tasks and records the ids the provider gave them", async () => {
		const { store, remote, mirror, database } = device();
		const listId = store.addList("Garden")!;
		store.select("tasks");
		const plain = store.addTask("Water plants")!;
		store.updateTask(plain, { importance: "high", note: "Daily" });
		store.select(listId);
		const seeds = store.addTask("Buy seeds")!;
		await mirror.run();
		const garden = remote.storedLists[0]!;
		expect(garden.name).toBe("Garden");
		expect(remoteTitles(remote, null)).toEqual(["Water plants"]);
		expect(remoteTitles(remote, garden.id)).toEqual(["Buy seeds"]);
		expect(store.get().lists[0]!.providers).toEqual({ [ACCOUNT]: garden.id });
		expect(store.get().tasks.find((task) => task.id === seeds)!.providers[ACCOUNT]).toBe(
			remote.storedTasks.find((task) => task.title === "Buy seeds")!.id,
		);
		expect(database.get().outbox.at(-1)).toMatchObject({ kind: "createTask" });
		expect(database.get().outbox.every((operation) => operation.kind.startsWith("create"))).toBe(
			true,
		);
	});

	it("changes nothing when neither side changed", async () => {
		const { store, remote, mirror, database } = device();
		remote.addTask(null, { title: "Stable" });
		remote.addList("Still");
		await mirror.run();
		remote.calls.length = 0;
		const before = database.get();
		await mirror.run();
		expect(database.get()).toBe(before);
		expect(remote.writes()).toEqual([]);
		expect(store.get().tasks).toHaveLength(1);
	});

	it("syncs edits both ways, with the provider winning when both changed", async () => {
		const { store, remote, mirror } = device();
		const task = remote.addTask(null, { title: "Shared" });
		await mirror.run();
		const local = store.get().tasks[0]!;
		store.updateTask(local.id, { title: "Edited here" });
		await mirror.run();
		expect(remote.task(task.id).title).toBe("Edited here");
		remote.editTask(task.id, { title: "Edited there", completed: true });
		await mirror.run();
		expect(store.get().tasks[0]!.title).toBe("Edited there");
		expect(store.get().tasks[0]!.completed).toBe(true);
		store.updateTask(local.id, { title: "Local again" });
		remote.editTask(task.id, { title: "Remote again" });
		await mirror.run();
		expect(store.get().tasks[0]!.title).toBe("Remote again");
	});

	it("leaves alone what the provider does not store", async () => {
		const { store, remote, mirror } = device();
		const task = remote.addTask(null, { title: "Shared" });
		await mirror.run();
		const local = store.get().tasks[0]!;
		store.updateTask(local.id, { myDay: "2026-11-19", position: 3 });
		await mirror.run();
		remote.editTask(task.id, { title: "Changed" });
		await mirror.run();
		expect(store.get().tasks[0]!.data).toMatchObject({ myDay: "2026-11-19", position: 3 });
		expect(remote.writes()).toEqual([]);
	});

	it("agrees without writing when both sides made the same change", async () => {
		const { store, remote, mirror } = device();
		const list = remote.addList("Old");
		const task = remote.addTask(null, { title: "Old" });
		await mirror.run();
		store.renameList(store.get().lists[0]!.id, "New");
		store.updateTask(store.get().tasks[0]!.id, { title: "New" });
		remote.editList(list.id, { name: "New" });
		remote.editTask(task.id, { title: "New" });
		await mirror.run();
		expect(remote.writes()).toEqual([]);
	});

	it("propagates deletions both ways", async () => {
		const { store, remote, mirror, database } = device();
		const remotely = remote.addTask(null, { title: "Gone remotely" });
		remote.addTask(null, { title: "Gone locally" });
		await mirror.run();
		store.deleteTask(store.get().tasks.find((task) => task.title === "Gone locally")!.id);
		remote.removeTask(remotely.id);
		await mirror.run();
		expect(store.get().tasks).toEqual([]);
		expect(remote.storedTasks).toEqual([]);
		await database.apply((snapshot) => ({ ...snapshot, outbox: [] }));
		await mirror.run();
		expect(database.get().outbox).toEqual([]);
	});

	it("does not queue a deletion for something already gone on both sides", async () => {
		const { store, remote, mirror, database } = device();
		const task = remote.addTask(null);
		await mirror.run();
		store.deleteTask(store.get().tasks[0]!.id);
		remote.removeTask(task.id);
		await database.apply((snapshot) => ({ ...snapshot, outbox: [] }));
		await mirror.run();
		expect(database.get().outbox).toEqual([]);
	});

	it("keeps list names in step and propagates list deletions", async () => {
		const { store, remote, mirror } = device();
		const errands = remote.addList("Errands");
		remote.addList("Books");
		await mirror.run();
		const local = store.get().lists.find((list) => list.name === "Errands")!;
		remote.editList(errands.id, { name: "Chores" });
		await mirror.run();
		expect(store.get().lists.find((list) => list.id === local.id)!.name).toBe("Chores");
		store.renameList(local.id, "Housework");
		await mirror.run();
		expect(remote.storedLists[0]!.name).toBe("Housework");
		store.deleteList(store.get().lists.find((list) => list.name === "Books")!.id);
		remote.removeList(errands.id);
		await mirror.run();
		expect(store.get().lists).toEqual([]);
		expect(remote.storedLists).toEqual([]);
	});

	it("saves nothing about a run that failed, and finds its way on the next", async () => {
		const { store, remote, mirror, ledger } = device();
		store.addTask("Local only");
		remote.failure = new Error("offline");
		await expect(mirror.run()).rejects.toThrow("offline");
		expect(await ledger.load(ACCOUNT)).toEqual(NO_LINKS);
		remote.failure = null;
		await mirror.run();
		expect(remoteTitles(remote, null)).toEqual(["Local only"]);
	});

	it("does not send lists shared by someone else", async () => {
		const { remote, mirror, database } = device();
		await database.apply((snapshot) => ({
			...snapshot,
			lists: [{ id: "theirs", name: "Theirs", createdAt: "x", owned: false }],
		}));
		await mirror.run();
		expect(remote.storedLists).toEqual([]);
	});
});

describe("avoiding duplicates", () => {
	async function twoDevices() {
		const first = device();
		const list = first.store.addList("Shared")!;
		first.store.select(list);
		first.store.addTask("From here");
		first.remote.addTask(null, { title: "From there" });
		await first.mirror.run();
		const copy = new LocalDatabase(new MemoryKeyValueStore());
		await copy.apply(() => ({ ...first.database.get(), outbox: [] }));
		return { first, second: device(first.remote, copy) };
	}

	it("adopts items another device already linked", async () => {
		const { first, second } = await twoDevices();
		second.remote.calls.length = 0;
		await second.mirror.run();
		expect(second.store.get().tasks).toHaveLength(2);
		expect(second.store.get().lists).toHaveLength(1);
		expect(first.remote.writes()).toEqual([]);
		expect(await second.ledger.load(ACCOUNT)).toEqual(await first.ledger.load(ACCOUNT));
	});

	it("gives an imported item the same id on every device, even without links", async () => {
		const remote = new FakeExternalProvider();
		remote.addList("Work");
		remote.addTask(null);
		const first = device(remote);
		const second = device(remote);
		await first.mirror.run();
		await second.mirror.run();
		expect(second.store.get().tasks[0]!.id).toBe(first.store.get().tasks[0]!.id);
		expect(second.store.get().lists[0]!.id).toBe(first.store.get().lists[0]!.id);
	});

	it("recognizes an imported item whose link was not stored", async () => {
		const { remote, mirror, ledger, database, store } = device();
		remote.addList("Work");
		remote.addTask(null);
		await mirror.run();
		await database.apply((snapshot) => ({
			...snapshot,
			lists: snapshot.lists.map(({ providers: _providers, ...list }) => list),
			tasks: snapshot.tasks.map(({ providers: _providers, ...task }) => task),
		}));
		await ledger.clear();
		await mirror.run();
		expect(store.get().tasks).toHaveLength(1);
		expect(store.get().lists).toHaveLength(1);
		expect(store.get().tasks[0]!.providers[ACCOUNT]).toBeDefined();
		expect(store.get().lists[0]!.providers[ACCOUNT]).toBeDefined();
		expect(remote.writes()).toEqual([]);
	});

	it("does not copy anything again after disconnecting and reconnecting", async () => {
		const { first } = await twoDevices();
		await first.mirror.forget();
		first.remote.calls.length = 0;
		await first.mirror.run();
		expect(first.remote.writes()).toEqual([]);
		expect(first.store.get().tasks).toHaveLength(2);
	});

	it("lets the provider win for an adopted item that differs", async () => {
		const { first, second } = await twoDevices();
		first.remote.editList(first.remote.storedLists[0]!.id, { name: "Newer" });
		const task = first.remote.storedTasks[0]!;
		first.remote.editTask(task.id, { title: "Newer task" });
		await second.mirror.run();
		expect(second.store.get().lists[0]!.name).toBe("Newer");
		expect(second.store.get().tasks.map((entry) => entry.title)).toContain("Newer task");
	});

	it("sends local content for an adopted item when only sending", async () => {
		const { first, second } = await twoDevices();
		const task = first.remote.storedTasks[0]!;
		const list = first.remote.storedLists[0]!;
		first.remote.editTask(task.id, { title: "Newer there" });
		first.remote.editList(list.id, { name: "Newer there" });
		await second.mirror.run(sendOnly);
		expect(first.remote.task(task.id).title).not.toBe("Newer there");
		expect(first.remote.storedLists[0]!.name).toBe("Shared");
	});

	it("never deletes or resends a linked item it has not seen on the provider", async () => {
		const { first, second } = await twoDevices();
		first.remote.storedTasks = [];
		first.remote.storedLists = [];
		first.remote.calls.length = 0;
		await second.mirror.run();
		expect(second.store.get().tasks).toHaveLength(2);
		expect(second.store.get().lists).toHaveLength(1);
		expect(first.remote.writes()).toEqual([]);
	});

	it("does not give a duplicated list's copies the originals' links", async () => {
		const { first } = await twoDevices();
		const copyId = first.store.duplicateList(first.store.get().lists[0]!.id, "Copy")!;
		const copies = first.store.get().tasks.filter((task) => task.listId === copyId);
		expect(copies.map((task) => task.providers)).toEqual([{}]);
		await first.mirror.run();
		expect(first.remote.storedLists.map((list) => list.name).sort()).toEqual(["Copy", "Shared"]);
		expect(first.remote.storedTasks).toHaveLength(3);
	});

	it("starts afresh for a different account, keeping both sets of ids", async () => {
		const { first } = await twoDevices();
		const other = new FakeExternalProvider();
		other.account = "account-2";
		const next = new ProviderMirror(
			first.store,
			other,
			first.ledger,
			new SequenceIds(),
			new FixedClock(),
		);
		await next.run();
		expect(first.store.get().tasks).toHaveLength(2);
		expect(other.storedTasks).toHaveLength(2);
		expect(Object.keys(first.store.get().lists[0]!.providers)).toEqual([ACCOUNT, "account-2"]);
	});
});

describe("one way syncing", () => {
	async function linked() {
		const setup = device();
		const work = setup.remote.addList("Work");
		const report = setup.remote.addTask(work.id, { title: "Report" });
		await setup.mirror.run();
		setup.remote.calls.length = 0;
		const list = setup.store.get().lists[0]!;
		return { ...setup, work, report, list, task: setup.store.get().tasks[0]! };
	}

	it("receiving only brings changes in and writes nothing", async () => {
		const { store, remote, mirror, work, report, list, task } = await linked();
		store.updateTask(task.id, { title: "Mine" });
		store.addList("Local list");
		store.select(list.id);
		store.addTask("Local task");
		remote.addTask(work.id, { title: "New there" });
		await mirror.run(receiveOnly);
		expect(titles(store, list.id)).toEqual(["Local task", "Mine", "New there"]);
		remote.editTask(report.id, { title: "Theirs" });
		await mirror.run(receiveOnly);
		expect(titles(store, list.id)).toEqual(["Local task", "New there", "Theirs"]);
		expect(remote.writes()).toEqual([]);
	});

	it("receiving only keeps what was deleted here deleted, and deletes it later", async () => {
		const { store, remote, mirror, work, list, task } = await linked();
		store.deleteTask(task.id);
		await mirror.run(receiveOnly);
		await mirror.run(receiveOnly);
		expect(store.get().tasks).toEqual([]);
		store.deleteList(list.id);
		remote.addTask(null, { title: "Elsewhere" });
		await mirror.run(receiveOnly);
		await mirror.run(receiveOnly);
		expect(store.get().lists).toEqual([]);
		expect(titles(store, null)).toEqual(["Elsewhere"]);
		expect(remote.writes()).toEqual([]);
		await mirror.run();
		expect(remote.writes()).toEqual([`lists.delete:${work.id}`]);
	});

	it("sending only pushes changes and takes nothing in", async () => {
		const { store, remote, mirror, work, report, list, task } = await linked();
		remote.addTask(work.id, { title: "New there" });
		remote.addList("Their list");
		remote.addTask(null, { title: "Their default" });
		remote.editTask(report.id, { title: "Theirs" });
		await mirror.run(sendOnly);
		expect(store.get().lists.map((entry) => entry.name)).toEqual(["Work"]);
		expect(titles(store, list.id)).toEqual(["Report"]);
		expect(titles(store, null)).toEqual([]);
		store.updateTask(task.id, { title: "Mine" });
		store.renameList(list.id, "Office");
		await mirror.run(sendOnly);
		expect(remote.task(report.id).title).toBe("Mine");
		expect(remote.storedLists[0]!.name).toBe("Office");
		store.deleteTask(task.id);
		await mirror.run(sendOnly);
		expect(remoteTitles(remote, work.id)).toEqual(["New there"]);
	});

	it("sending only ignores remote renames and deletions without sending items back", async () => {
		const { store, remote, mirror, work, list } = await linked();
		remote.editList(work.id, { name: "Renamed there" });
		await mirror.run(sendOnly);
		expect(store.get().lists[0]!.name).toBe("Work");
		remote.storedTasks = [];
		await mirror.run(sendOnly);
		await mirror.run(sendOnly);
		expect(titles(store, list.id)).toEqual(["Report"]);
		remote.removeList(work.id);
		store.select(list.id);
		store.addTask("Nowhere to go");
		await mirror.run(sendOnly);
		await mirror.run(sendOnly);
		expect(store.get().lists).toHaveLength(1);
		expect(remote.writes()).toEqual([]);
		await mirror.run();
		expect(store.get().lists).toEqual([]);
	});

	it("forgets tasks and lists that are gone from both sides", async () => {
		const { store, remote, ledger, mirror, work, list, task } = await linked();
		store.deleteTask(task.id);
		remote.storedTasks = [];
		await mirror.run(sendOnly);
		expect((await ledger.load(ACCOUNT)).tasks).toEqual({});
		store.deleteList(list.id);
		remote.removeList(work.id);
		await mirror.run(sendOnly);
		expect(await ledger.load(ACCOUNT)).toEqual(NO_LINKS);
	});
});

describe("links saved by earlier versions", () => {
	const legacy = {
		lists: {
			"default=": { local: null, name: "Tasks" },
			work: { local: "l1", name: "Work" },
		},
		tasks: {
			t1: {
				list: "default=",
				local: "a",
				base: JSON.stringify(["Old", false, true, null, "", []]),
			},
			t2: {
				list: "work",
				local: "b",
				base: JSON.stringify(["Plain", false, false, null, "", []]),
			},
		},
	};

	it("carries them over without copying or overwriting anything", async () => {
		const setup = device();
		await setup.storage.set("atd.msLinks", JSON.stringify(legacy));
		await setup.database.apply((snapshot) => ({
			...snapshot,
			lists: [{ id: "l1", name: "Work", createdAt: "x" }],
		}));
		for (const [id, title, listId, importance] of [
			["a", "Edited here", null, "high"],
			["b", "Plain", "l1", "normal"],
		] as const) {
			await setup.database.apply((snapshot) => ({
				...snapshot,
				tasks: [
					...snapshot.tasks,
					{
						id,
						title,
						listId,
						importance,
						completed: false,
						myDay: null,
						myDayDismissed: null,
						steps: [],
						note: "",
						dueDate: null,
						createdAt: "x",
					},
				],
			}));
		}
		setup.remote.storedLists = [{ id: "work", name: "Work", createdAt: "" }];
		setup.remote.addTask(null, { title: "Old", importance: "high" });
		setup.remote.addTask("work", { title: "Plain" });
		setup.remote.storedTasks[0] = { ...setup.remote.storedTasks[0]!, id: "default%3D/t1" };
		setup.remote.storedTasks[1] = { ...setup.remote.storedTasks[1]!, id: "work/t2" };
		await setup.mirror.run();
		expect(setup.store.get().tasks.map((task) => task.title)).toEqual(["Edited here", "Plain"]);
		expect(setup.remote.writes()).toEqual(["tasks.update:default%3D/t1"]);
		expect(setup.store.get().tasks[1]!.providers).toEqual({ [ACCOUNT]: "work/t2" });
		await setup.mirror.forget();
		expect(await setup.storage.get("atd.msLinks")).toBeNull();
		expect(await setup.storage.get("links")).toBeNull();
	});

	it("ignores what it cannot read", async () => {
		const storage = new MemoryKeyValueStore();
		const earlier = new LegacyMicrosoftLinks(storage);
		expect(await earlier.load()).toBeNull();
		await storage.set("atd.msLinks", "{");
		expect(await earlier.load()).toBeNull();
		await storage.set("atd.msLinks", "{}");
		expect(await earlier.load()).toEqual(NO_LINKS);
	});
});

describe("LinkLedger", () => {
	it("starts empty, and ignores damaged or partial records", async () => {
		const storage = new MemoryKeyValueStore();
		const ledger = new LinkLedger(storage, "links");
		expect(await ledger.load("a")).toEqual(NO_LINKS);
		await storage.set("links", "{");
		expect(await ledger.load("a")).toEqual(NO_LINKS);
		await storage.set("links", JSON.stringify({ providerId: "a" }));
		expect(await ledger.load("a")).toEqual(NO_LINKS);
		await ledger.clear();
		expect(await storage.get("links")).toBeNull();
	});
});

describe("ProviderIds", () => {
	it("derives stable, distinct UUIDs", () => {
		const id = ProviderIds.derive("a", "b");
		expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(ProviderIds.derive("a", "b")).toBe(id);
		expect(ProviderIds.derive("ab")).not.toBe(id);
		expect(ProviderIds.derive("a", "c")).not.toBe(id);
	});
});
