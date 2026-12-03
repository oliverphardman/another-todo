import { describe, expect, it, vi } from "vitest";
import { NO_LINKS } from "../src/mirror/link-store";
import { ProviderMirror } from "../src/mirror/provider-mirror";
import { ProviderIds } from "../src/provider-ids";
import { MemoryLinkStore } from "./support/fakes";
import { InMemoryHub } from "./support/in-memory-hub";
import { InMemoryProvider } from "./support/in-memory-provider";

const ACCOUNT = "account-1";
const receiveOnly = { receive: true, send: false };
const sendOnly = { receive: false, send: true };

function device(remote = new InMemoryProvider(), hub = new InMemoryHub()) {
	const ledger = new MemoryLinkStore();
	const mirror = new ProviderMirror(hub, remote, ledger);
	return { hub, remote, ledger, mirror };
}

const remoteTitles = (remote: InMemoryProvider, listId: string | null = null) =>
	remote.storedTasks
		.filter((task) => task.listId === listId)
		.map((task) => task.title)
		.sort();

describe("ProviderMirror", () => {
	it("brings lists and tasks in with every field the provider stores", async () => {
		const { hub, remote, mirror } = device();
		const work = remote.addList("Work");
		remote.addTask({ title: "Default task", importance: "high" });
		const report = remote.addTask({
			listId: work.id,
			title: "Report",
			completed: true,
			dueDay: "2026-12-24",
			note: "Quarterly",
			steps: [{ title: "Draft", completed: true }],
		});
		await mirror.run();
		const [list] = hub.storedLists;
		expect(list).toMatchObject({
			id: ProviderIds.derive(ACCOUNT, "list", work.id),
			name: "Work",
			links: { [ACCOUNT]: work.id },
		});
		expect(hub.titles()).toEqual(["Default task"]);
		expect(hub.storedTasks.find((task) => task.title === "Report")).toEqual({
			id: ProviderIds.derive(ACCOUNT, "task", report.id),
			listId: list!.id,
			title: "Report",
			completed: true,
			importance: "normal" as const,
			dueDay: "2026-12-24",
			note: "Quarterly",
			steps: [{ title: "Draft", completed: true }],
			links: { [ACCOUNT]: report.id },
		});
	});

	it("tells which account it mirrored", async () => {
		const { remote, mirror } = device();
		expect(await mirror.run()).toBe(await remote.identify());
	});

	it("fills in what a provider does not store when importing", async () => {
		const narrow = new InMemoryProvider();
		narrow.taskFields = ["title", "completed"];
		const { hub, remote, mirror } = device(narrow);
		remote.addTask({ title: "Plain", importance: "high", note: "ignored" });
		await mirror.run();
		expect(hub.storedTasks[0]).toMatchObject({
			title: "Plain",
			importance: "normal",
			note: "",
			dueDay: null,
		});
	});

	it("sends local lists and tasks and records the ids the provider gave them", async () => {
		const { hub, remote, mirror } = device();
		const garden = hub.addList("Garden");
		hub.addTask({ title: "Water plants" });
		const seeds = hub.addTask({ title: "Buy seeds", listId: garden.id });
		await mirror.run();
		const created = remote.storedLists[0]!;
		expect(created.name).toBe("Garden");
		expect(remoteTitles(remote)).toEqual(["Water plants"]);
		expect(remoteTitles(remote, created.id)).toEqual(["Buy seeds"]);
		expect(hub.storedLists[0]!.links).toEqual({ [ACCOUNT]: created.id });
		expect((await hub.task(seeds.id))!.links[ACCOUNT]).toBe(
			remote.storedTasks.find((task) => task.title === "Buy seeds")!.id,
		);
	});

	it("changes nothing when neither side changed", async () => {
		const { hub, remote, mirror } = device();
		remote.addTask({ title: "Stable" });
		remote.addList("Still");
		await mirror.run();
		remote.calls.length = 0;
		hub.writes.length = 0;
		await mirror.run();
		expect(hub.writes).toEqual([]);
		expect(remote.writes()).toEqual([]);
	});

	it("syncs edits both ways, with the provider winning when both changed", async () => {
		const { hub, remote, mirror } = device();
		const task = remote.addTask({ title: "Shared" });
		await mirror.run();
		const id = hub.storedTasks[0]!.id;
		hub.editTask(id, () => ({ title: "Edited here" }));
		await mirror.run();
		expect(remote.task(task.id).title).toBe("Edited here");
		remote.editTask(task.id, { title: "Edited there", completed: true });
		await mirror.run();
		expect(hub.storedTasks[0]).toMatchObject({ title: "Edited there", completed: true });
		hub.editTask(id, () => ({ title: "Local again" }));
		remote.editTask(task.id, { title: "Remote again" });
		await mirror.run();
		expect(hub.storedTasks[0]!.title).toBe("Remote again");
	});

	it("leaves alone what the provider does not store", async () => {
		const narrow = new InMemoryProvider();
		narrow.taskFields = ["title"];
		const { hub, remote, mirror } = device(narrow);
		const task = remote.addTask({ title: "Shared" });
		await mirror.run();
		hub.editTask(hub.storedTasks[0]!.id, () => ({ note: "mine" }));
		await mirror.run();
		remote.editTask(task.id, { title: "Changed", note: "theirs" });
		await mirror.run();
		expect(hub.storedTasks[0]).toMatchObject({ title: "Changed", note: "mine" });
		expect(remote.writes()).toEqual([]);
	});

	it("agrees without writing when both sides made the same change", async () => {
		const { hub, remote, mirror } = device();
		const list = remote.addList("Old");
		const task = remote.addTask({ title: "Old" });
		await mirror.run();
		hub.editList(hub.storedLists[0]!.id, () => ({ name: "New" }));
		hub.editTask(hub.storedTasks[0]!.id, () => ({ title: "New" }));
		remote.editList(list.id, { name: "New" });
		remote.editTask(task.id, { title: "New" });
		await mirror.run();
		expect(remote.writes()).toEqual([]);
	});

	it("propagates deletions both ways", async () => {
		const { hub, remote, mirror } = device();
		const remotely = remote.addTask({ title: "Gone remotely" });
		remote.addTask({ title: "Gone locally" });
		await mirror.run();
		await hub.deleteTask(hub.storedTasks.find((task) => task.title === "Gone locally")!.id);
		remote.removeTask(remotely.id);
		await mirror.run();
		expect(hub.storedTasks).toEqual([]);
		expect(remote.storedTasks).toEqual([]);
		hub.writes.length = 0;
		await mirror.run();
		expect(hub.writes).toEqual([]);
	});

	it("does not delete here again something already gone on both sides", async () => {
		const { hub, remote, mirror } = device();
		const task = remote.addTask();
		await mirror.run();
		await hub.deleteTask(hub.storedTasks[0]!.id);
		remote.removeTask(task.id);
		hub.writes.length = 0;
		await mirror.run();
		expect(hub.writes).toEqual([]);
	});

	it("keeps list names in step and propagates list deletions", async () => {
		const { hub, remote, mirror } = device();
		const errands = remote.addList("Errands");
		remote.addList("Books");
		await mirror.run();
		const local = hub.storedLists.find((list) => list.name === "Errands")!;
		remote.editList(errands.id, { name: "Chores" });
		await mirror.run();
		expect((await hub.list(local.id))!.name).toBe("Chores");
		hub.editList(local.id, () => ({ name: "Housework" }));
		await mirror.run();
		expect(remote.storedLists[0]!.name).toBe("Housework");
		await hub.deleteList(hub.storedLists.find((list) => list.name === "Books")!.id);
		remote.removeList(errands.id);
		await mirror.run();
		expect(hub.storedLists).toEqual([]);
		expect(remote.storedLists).toEqual([]);
	});

	it("saves nothing about a run that failed, and finds its way on the next", async () => {
		const { hub, remote, mirror, ledger } = device();
		hub.addTask({ title: "Local only" });
		remote.failure = new Error("offline");
		await expect(mirror.run()).rejects.toThrow("offline");
		expect(await ledger.load(ACCOUNT)).toEqual(NO_LINKS);
		remote.failure = null;
		await mirror.run();
		expect(remoteTitles(remote)).toEqual(["Local only"]);
	});

	it("remembers everything it sent before failing, so nothing is sent twice", async () => {
		const { hub, remote, mirror, ledger } = device();
		hub.addTask({ title: "One" });
		hub.addTask({ title: "Two" });
		const create = remote.tasks.create.bind(remote.tasks);
		let calls = 0;
		remote.tasks.create = async (task) => {
			if (++calls === 2) {
				throw new Error("dropped");
			}
			return create(task);
		};
		await expect(mirror.run()).rejects.toThrow("dropped");
		expect(Object.keys((await ledger.load(ACCOUNT)).tasks)).toHaveLength(1);
		await mirror.run();
		expect(remoteTitles(remote)).toEqual(["One", "Two"]);
	});

	it("reads the hub's tasks a fixed number of times however many arrive", async () => {
		const { hub, remote, mirror } = device();
		for (let count = 0; count < 50; count += 1) {
			remote.addTask({ title: `Task ${count}` });
		}
		const read = vi.spyOn(hub, "tasks");
		await mirror.run(receiveOnly);
		expect(read).toHaveBeenCalledTimes(1);
		expect(hub.storedTasks).toHaveLength(50);
	});

	it("recognizes a task it sent by the id stored on it when every other record is gone", async () => {
		const { hub, remote, mirror } = device();
		const sent = hub.addTask({ title: "Mine" });
		await mirror.run();
		expect(remote.storedTasks[0]!.origin).toBe(sent.id);
		remote.editTask(remote.storedTasks[0]!.id, { title: "Renamed there" });
		const fresh = new InMemoryHub();
		fresh.addTask({ id: sent.id, title: "Mine" });
		await device(remote, fresh).mirror.run();
		expect(remoteTitles(remote)).toEqual(["Renamed there"]);
		expect(fresh.storedTasks.map((task) => task.title)).toEqual(["Renamed there"]);
	});

	it("finishes the steps of a task whose creation was interrupted", async () => {
		const { hub, remote, mirror } = device();
		const steps = [
			{ title: "First", completed: false },
			{ title: "Second", completed: false },
		];
		const local = hub.addTask({ title: "Stepped", steps });
		remote.addTask({ title: "Stepped", steps: steps.slice(0, 1), origin: local.id });
		await mirror.run();
		expect(hub.storedTasks.map((task) => task.steps)).toEqual([steps]);
		expect(remote.storedTasks.map((task) => task.steps)).toEqual([steps]);
	});

	it("keeps unfinished steps untouched on both sides when it may only receive", async () => {
		const { hub, remote, mirror } = device();
		const steps = [{ title: "First", completed: false }];
		const local = hub.addTask({ title: "Stepped", steps });
		remote.addTask({ title: "Stepped", origin: local.id });
		await mirror.run(receiveOnly);
		expect(hub.storedTasks.map((task) => task.steps)).toEqual([steps]);
		expect(remote.storedTasks.map((task) => task.steps)).toEqual([[]]);
	});

	it("trusts its own records over the id stored on a task", async () => {
		const { hub, remote, mirror } = device();
		const first = hub.addTask({ title: "First" });
		await mirror.run();
		remote.addTask({ title: "Copy made there", origin: first.id });
		await mirror.run();
		expect(hub.storedTasks.map((task) => task.title).sort()).toEqual(["Copy made there", "First"]);
		expect(remoteTitles(remote)).toEqual(["Copy made there", "First"]);
	});

	it("does not send lists shared by someone else", async () => {
		const { hub, remote, mirror } = device();
		hub.addList("Theirs", { owned: false });
		await mirror.run();
		expect(remote.storedLists).toEqual([]);
	});

	it("keeps completed tasks a provider no longer shows", async () => {
		const { hub, remote, mirror } = device();
		remote.hidesOldCompletedTasks = true;
		const old = remote.addTask({ title: "Old", completed: true });
		const open = remote.addTask({ title: "Open" });
		await mirror.run();
		remote.removeTask(old.id);
		remote.removeTask(open.id);
		await mirror.run();
		await mirror.run();
		expect(hub.titles()).toEqual(["Old"]);
		await hub.deleteTask(hub.storedTasks[0]!.id);
		await mirror.run();
		expect(hub.storedTasks).toEqual([]);
	});

	it("remembers that a task was completed after sending it", async () => {
		const { hub, remote, mirror } = device();
		remote.hidesOldCompletedTasks = true;
		const sent = hub.addTask({ title: "Sent", completed: true });
		const changed = hub.addTask({ title: "Changed" });
		await mirror.run();
		hub.editTask(changed.id, () => ({ completed: true }));
		await mirror.run();
		hub.editTask(sent.id, () => ({ title: "Sent twice" }));
		remote.editTask(remote.storedTasks[0]!.id, { title: "Sent twice" });
		remote.storedTasks = [];
		await mirror.run();
		expect(hub.storedTasks).toHaveLength(2);
	});

	it("keeps what it agreed on while a change cannot travel", async () => {
		const { hub, remote, mirror, ledger } = device();
		remote.addTask({ title: "Agreed" });
		await mirror.run();
		const before = await ledger.load(ACCOUNT);
		hub.editTask(hub.storedTasks[0]!.id, () => ({ title: "Held here" }));
		await mirror.run(receiveOnly);
		expect(await ledger.load(ACCOUNT)).toEqual(before);
	});
});

describe("content the hub has to change", () => {
	it("shortens and names what it cannot hold, without writing that back", async () => {
		const { hub, remote, mirror } = device();
		const list = remote.addList("  ");
		const task = remote.addTask({
			listId: list.id,
			title: " ",
			note: "n".repeat(10_001),
			steps: Array.from({ length: 101 }, () => ({ title: "s".repeat(257), completed: false })),
		});
		await mirror.run();
		await mirror.run();
		expect(hub.storedLists[0]!.name).toBe("Untitled");
		expect(hub.storedTasks[0]!.title).toBe("Untitled");
		expect(hub.storedTasks[0]!.note).toHaveLength(10_000);
		expect(hub.storedTasks[0]!.steps).toHaveLength(100);
		expect(hub.storedTasks[0]!.steps[0]!.title).toHaveLength(256);
		expect(remote.writes()).toEqual([]);
		remote.editTask(task.id, { title: "", completed: true });
		remote.editList(list.id, { name: "" });
		await mirror.run();
		await mirror.run();
		expect(hub.storedTasks[0]).toMatchObject({ title: "Untitled", completed: true });
		expect(remote.writes()).toEqual([]);
		hub.editTask(hub.storedTasks[0]!.id, () => ({ title: "Named" }));
		await mirror.run();
		expect(remote.task(task.id)).toMatchObject({ title: "Named" });
		expect(remote.task(task.id).note).toHaveLength(10_000);
	});

	it("copes with a hub that does not keep what it is given", async () => {
		const { hub, remote, mirror, ledger } = device();
		hub.createTask = async () => undefined;
		const task = remote.addTask();
		await mirror.run();
		expect((await ledger.load(ACCOUNT)).tasks[task.id]!.mine).toBe("");
	});
});

describe("avoiding duplicates", () => {
	async function twoDevices() {
		const first = device();
		const list = first.hub.addList("Shared");
		first.hub.addTask({ title: "From here", listId: list.id });
		first.remote.addTask({ title: "From there" });
		await first.mirror.run();
		const copy = new InMemoryHub();
		copy.storedLists = [...first.hub.storedLists];
		copy.storedTasks = [...first.hub.storedTasks];
		return { first, second: device(first.remote, copy) };
	}

	it("adopts items another device already linked", async () => {
		const { first, second } = await twoDevices();
		second.remote.calls.length = 0;
		await second.mirror.run();
		expect(second.hub.storedTasks).toHaveLength(2);
		expect(second.hub.storedLists).toHaveLength(1);
		expect(first.remote.writes()).toEqual([]);
		expect(await second.ledger.load(ACCOUNT)).toEqual(await first.ledger.load(ACCOUNT));
	});

	it("gives an imported item the same id on every device, even without links", async () => {
		const remote = new InMemoryProvider();
		remote.addList("Work");
		remote.addTask();
		const first = device(remote);
		const second = device(remote);
		await first.mirror.run();
		await second.mirror.run();
		expect(second.hub.storedTasks[0]!.id).toBe(first.hub.storedTasks[0]!.id);
		expect(second.hub.storedLists[0]!.id).toBe(first.hub.storedLists[0]!.id);
	});

	it("recognizes an imported item whose link was not stored", async () => {
		const { remote, mirror, ledger, hub } = device();
		remote.addList("Work");
		remote.addTask();
		await mirror.run();
		hub.storedLists = hub.storedLists.map((list) => ({ ...list, links: {} }));
		hub.storedTasks = hub.storedTasks.map((task) => ({ ...task, links: {} }));
		await ledger.clear();
		await mirror.run();
		expect(hub.storedTasks).toHaveLength(1);
		expect(hub.storedLists).toHaveLength(1);
		expect(hub.storedTasks[0]!.links[ACCOUNT]).toBeDefined();
		expect(hub.storedLists[0]!.links[ACCOUNT]).toBeDefined();
		expect(remote.writes()).toEqual([]);
	});

	it("merges identical items that two services already share", async () => {
		const google = new InMemoryProvider();
		google.account = "google";
		const todoist = new InMemoryProvider();
		todoist.account = "todoist";
		const googleList = google.addList("Groceries");
		const todoistList = todoist.addList(" groceries ");
		google.addTask({ listId: googleList.id, title: "Milk" });
		todoist.addTask({ listId: todoistList.id, title: "Milk" });
		google.addTask({ title: "Eggs" });
		google.addTask({ title: "Eggs" });
		todoist.addTask({ title: "Eggs" });
		const hub = new InMemoryHub();
		await device(google, hub).mirror.run();
		await device(todoist, hub).mirror.run();
		expect(hub.storedLists.map((list) => list.name)).toEqual(["Groceries"]);
		expect(hub.storedTasks.map((task) => task.title).sort()).toEqual(["Eggs", "Eggs", "Milk"]);
		expect(google.storedTasks).toHaveLength(3);
		expect(todoist.storedTasks).toHaveLength(3);
		expect(todoist.storedLists.map((list) => list.name)).toEqual([" groceries "]);
		expect(todoist.writes().some((call) => call.startsWith("lists."))).toBe(false);
	});

	it("does not merge into lists owned by someone else or items already claimed", async () => {
		const { hub, remote, mirror } = device();
		hub.addList("Theirs", { owned: false });
		hub.addTask({ title: "Same", listId: null, links: {} });
		remote.addList("Theirs");
		remote.addList("Theirs");
		remote.addTask({ title: "Same" });
		remote.addTask({ title: "Same" });
		await mirror.run();
		expect(hub.storedLists).toHaveLength(3);
		expect(hub.titles()).toEqual(["Same", "Same"]);
	});

	it("creates a new item in a provider that has a different one by the same name", async () => {
		const { hub, remote, mirror } = device();
		hub.addTask({ title: "Same", note: "local" });
		remote.addTask({ title: "Same", note: "remote" });
		await mirror.run();
		expect(hub.titles()).toEqual(["Same", "Same"]);
		expect(remoteTitles(remote)).toEqual(["Same", "Same"]);
	});

	it("does not copy anything again after disconnecting and reconnecting", async () => {
		const { first } = await twoDevices();
		await first.mirror.forget();
		first.remote.calls.length = 0;
		await first.mirror.run();
		expect(first.remote.writes()).toEqual([]);
		expect(first.hub.storedTasks).toHaveLength(2);
	});

	it("lets the provider win for an adopted item that differs", async () => {
		const { first, second } = await twoDevices();
		first.remote.editList(first.remote.storedLists[0]!.id, { name: "Newer" });
		first.remote.editTask(first.remote.storedTasks[0]!.id, { title: "Newer task" });
		await second.mirror.run();
		expect(second.hub.storedLists[0]!.name).toBe("Newer");
		expect(second.hub.storedTasks.map((entry) => entry.title)).toContain("Newer task");
	});

	it("sends local content for an adopted item when only sending", async () => {
		const { first, second } = await twoDevices();
		const task = first.remote.storedTasks[0]!;
		first.remote.editTask(task.id, { title: "Newer there" });
		first.remote.editList(first.remote.storedLists[0]!.id, { name: "Newer there" });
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
		expect(second.hub.storedTasks).toHaveLength(2);
		expect(second.hub.storedLists).toHaveLength(1);
		expect(first.remote.writes()).toEqual([]);
	});

	it("starts afresh for a different account, keeping both sets of ids", async () => {
		const { first } = await twoDevices();
		const other = new InMemoryProvider();
		other.account = "account-2";
		await new ProviderMirror(first.hub, other, first.ledger).run();
		expect(first.hub.storedTasks).toHaveLength(2);
		expect(other.storedTasks).toHaveLength(2);
		expect(Object.keys(first.hub.storedLists[0]!.links)).toEqual([ACCOUNT, "account-2"]);
	});
});

describe("one way syncing", () => {
	async function linked() {
		const setup = device();
		const work = setup.remote.addList("Work");
		const report = setup.remote.addTask({ listId: work.id, title: "Report" });
		await setup.mirror.run();
		setup.remote.calls.length = 0;
		const list = setup.hub.storedLists[0]!;
		return { ...setup, work, report, list, task: setup.hub.storedTasks[0]! };
	}

	it("receiving only brings changes in and writes nothing", async () => {
		const { hub, remote, mirror, work, report, list, task } = await linked();
		hub.editTask(task.id, () => ({ title: "Mine" }));
		hub.addList("Local list");
		hub.addTask({ title: "Local task", listId: list.id });
		remote.addTask({ listId: work.id, title: "New there" });
		await mirror.run(receiveOnly);
		expect(hub.titles(list.id)).toEqual(["Local task", "Mine", "New there"]);
		remote.editTask(report.id, { title: "Theirs" });
		await mirror.run(receiveOnly);
		expect(hub.titles(list.id)).toEqual(["Local task", "New there", "Theirs"]);
		expect(remote.writes()).toEqual([]);
	});

	it("receiving only keeps what was deleted here deleted, and deletes it later", async () => {
		const { hub, remote, mirror, work, list, task } = await linked();
		await hub.deleteTask(task.id);
		await mirror.run(receiveOnly);
		await mirror.run(receiveOnly);
		expect(hub.storedTasks).toEqual([]);
		await hub.deleteList(list.id);
		remote.addTask({ title: "Elsewhere" });
		await mirror.run(receiveOnly);
		await mirror.run(receiveOnly);
		expect(hub.storedLists).toEqual([]);
		expect(hub.titles()).toEqual(["Elsewhere"]);
		expect(remote.writes()).toEqual([]);
		await mirror.run();
		expect(remote.writes()).toEqual([`lists.delete:${work.id}`]);
	});

	it("sending only pushes changes and takes nothing in", async () => {
		const { hub, remote, mirror, work, report, list, task } = await linked();
		remote.addTask({ listId: work.id, title: "New there" });
		remote.addList("Their list");
		remote.addTask({ title: "Their default" });
		remote.editTask(report.id, { title: "Theirs" });
		await mirror.run(sendOnly);
		expect(hub.storedLists.map((entry) => entry.name)).toEqual(["Work"]);
		expect(hub.titles(list.id)).toEqual(["Report"]);
		expect(hub.titles()).toEqual([]);
		hub.editTask(task.id, () => ({ title: "Mine" }));
		hub.editList(list.id, () => ({ name: "Office" }));
		await mirror.run(sendOnly);
		expect(remote.task(report.id).title).toBe("Mine");
		expect(remote.storedLists[0]!.name).toBe("Office");
	});

	it("sending only ignores remote renames and deletions without sending items back", async () => {
		const { hub, remote, mirror, work, report } = await linked();
		remote.editList(work.id, { name: "Renamed there" });
		await mirror.run(sendOnly);
		remote.removeTask(report.id);
		await mirror.run(sendOnly);
		await mirror.run(sendOnly);
		remote.removeList(work.id);
		await mirror.run(sendOnly);
		await mirror.run(sendOnly);
		expect(hub.storedLists).toHaveLength(1);
		expect(hub.storedTasks).toHaveLength(1);
		expect(remote.storedLists).toEqual([]);
		expect(remote.storedTasks).toEqual([]);
	});

	it("forgets tasks and lists that are gone from both sides", async () => {
		const { hub, remote, mirror, ledger, work, list } = await linked();
		await hub.deleteList(list.id);
		remote.removeList(work.id);
		await mirror.run(sendOnly);
		expect(await ledger.load(ACCOUNT)).toEqual(NO_LINKS);
	});
});
