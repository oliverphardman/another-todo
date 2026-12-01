import type { TaskChanges } from "../src/domain/task";
import { describe, expect, it } from "vitest";
import type { Operation } from "../src/sync/operation";
import { Outbox } from "../src/sync/outbox";
import { taskData } from "./support/fakes";

const createTask = (id: string, opId = `op-${id}`): Operation => ({
	kind: "createTask",
	opId,
	task: taskData({ id }),
});
const updateTask = (taskId: string, changes: object, opId = `u-${taskId}`): Operation => ({
	kind: "updateTask",
	opId,
	taskId,
	changes,
});
const deleteTask = (taskId: string): Operation => ({
	kind: "deleteTask",
	opId: `d-${taskId}`,
	taskId,
});
const createList = (id: string): Operation => ({
	kind: "createList",
	opId: `cl-${id}`,
	list: { id, name: "L", createdAt: "x" },
});
const renameList = (listId: string, name: string, opId = `r-${listId}`): Operation => ({
	kind: "renameList",
	opId,
	listId,
	name,
});
const moveList = (listId: string, position: number, opId = `m-${listId}`): Operation => ({
	kind: "moveList",
	opId,
	listId,
	position,
});
const deleteGroup = (groupId: string): Operation => ({
	kind: "deleteGroup",
	opId: `dg-${groupId}`,
	groupId,
});
const deleteList = (listId: string): Operation => ({
	kind: "deleteList",
	opId: `dl-${listId}`,
	listId,
});

function build(...operations: Operation[]): Outbox {
	return operations.reduce((outbox, operation) => outbox.enqueue(operation), new Outbox());
}

describe("Outbox", () => {
	it("starts empty and appends creates", () => {
		expect(new Outbox().isEmpty).toBe(true);
		expect(build(createTask("1"), createList("l")).operations).toHaveLength(2);
	});

	it("folds updates into a pending create", () => {
		const outbox = build(createTask("1"), updateTask("1", { title: "New" }));
		expect(outbox.operations).toHaveLength(1);
		expect((outbox.operations[0] as { task: { title: string } }).task.title).toBe("New");
	});

	it("merges consecutive updates, later values winning", () => {
		const outbox = build(
			updateTask("1", { title: "A", completed: true }),
			updateTask("1", { title: "B" }),
		);
		expect(outbox.operations).toHaveLength(1);
		expect((outbox.operations[0] as { changes: object }).changes).toEqual({
			title: "B",
			completed: true,
		});
	});

	it("keeps updates for different tasks separate", () => {
		expect(
			build(updateTask("1", { title: "A" }), updateTask("2", { title: "B" })).operations,
		).toHaveLength(2);
	});

	it("does not merge across list operations", () => {
		const outbox = build(createTask("1"), createList("l"), updateTask("1", { listId: "l" }));
		expect(outbox.operations.map((operation) => operation.kind)).toEqual([
			"createTask",
			"createList",
			"updateTask",
		]);
		const renamed = build(
			updateTask("1", { title: "A" }),
			renameList("l", "N"),
			updateTask("1", { listId: "l" }),
		);
		expect(renamed.operations).toHaveLength(3);
		const deleted = build(
			updateTask("1", { title: "A" }),
			deleteList("l"),
			updateTask("1", { title: "B" }),
		);
		expect(deleted.operations).toHaveLength(3);
	});

	it("merges past unrelated task operations", () => {
		const outbox = build(
			updateTask("1", { title: "A" }),
			createTask("2"),
			updateTask("1", { completed: true }),
		);
		expect(outbox.operations).toHaveLength(2);
	});

	it("drops everything for a task that was never synced when it is deleted", () => {
		const outbox = build(
			createTask("1"),
			updateTask("1", { title: "A" }),
			createTask("2"),
			deleteTask("1"),
		);
		expect(outbox.operations.map((operation) => operation.opId)).toEqual(["op-2"]);
	});

	it("replaces pending updates with a delete for a synced task", () => {
		const outbox = build(updateTask("1", { title: "A" }), deleteTask("1"));
		expect(outbox.operations.map((operation) => operation.kind)).toEqual(["deleteTask"]);
	});

	it("folds list renames into a pending create and replaces earlier renames", () => {
		const folded = build(createList("l"), renameList("l", "Renamed"));
		expect(folded.operations).toHaveLength(1);
		expect((folded.operations[0] as { list: { name: string } }).list.name).toBe("Renamed");
		const replaced = build(
			renameList("l", "One"),
			renameList("l", "Two"),
			renameList("m", "Other"),
		);
		expect(replaced.operations).toHaveLength(2);
		expect((replaced.operations[0] as { name: string }).name).toBe("Two");
	});

	it("keeps only the latest unsent move of a list and sends it after the create", () => {
		const outbox = build(createList("l"), moveList("l", 1), moveList("l", 2), moveList("m", 3));
		expect(outbox.operations.map((operation) => operation.kind)).toEqual([
			"createList",
			"moveList",
			"moveList",
		]);
		expect((outbox.operations[1] as { position: number }).position).toBe(2);
		expect(outbox.pendingListIds()).toEqual(new Set(["l", "m"]));
		const sending = build(moveList("l", 1))
			.markSending("m-l")
			.enqueue(moveList("l", 2, "m-l2"));
		expect(sending.operations).toHaveLength(2);
		expect(build(moveList("l", 1), deleteList("l")).operations.map((o) => o.kind)).toEqual([
			"deleteList",
		]);
		const task = build(createTask("1"), moveList("l", 1)).enqueue(updateTask("1", { title: "X" }));
		expect(task.operations.map((operation) => operation.kind)).toEqual([
			"createTask",
			"moveList",
			"updateTask",
		]);
	});

	it("folds group renames, replaces list assignments and drops a never synced group", () => {
		const createGroup = (id: string): Operation => ({
			kind: "createGroup",
			opId: `cg-${id}`,
			group: { id, name: "G", createdAt: "x" },
		});
		const renameGroup = (groupId: string, name: string, opId = `rg-${groupId}`): Operation => ({
			kind: "renameGroup",
			opId,
			groupId,
			name,
		});
		const setListGroup = (listId: string, groupId: string | null): Operation => ({
			kind: "setListGroup",
			opId: `sg-${listId}-${groupId}`,
			listId,
			groupId,
		});
		const folded = build(createTask("x"), createGroup("g"), renameGroup("g", "Renamed"));
		expect(folded.operations).toHaveLength(2);
		expect((folded.operations[1] as { group: { name: string } }).group.name).toBe("Renamed");
		const replaced = build(renameGroup("g", "One"), renameGroup("g", "Two"), renameGroup("h", "X"));
		expect(replaced.operations).toHaveLength(2);
		expect((replaced.operations[0] as { name: string }).name).toBe("Two");
		const assigned = build(setListGroup("l", "g"), setListGroup("l", null), setListGroup("m", "g"));
		expect(assigned.operations.map((operation) => operation.opId)).toEqual(["sg-l-null", "sg-m-g"]);
		expect(assigned.pendingListIds()).toEqual(new Set(["l", "m"]));
		expect(build(createGroup("g"), setListGroup("l", "g"), deleteGroup("g")).isEmpty).toBe(true);
		const synced = build(renameGroup("g", "R"), setListGroup("l", "g"), deleteGroup("g"));
		expect(synced.operations.map((operation) => operation.kind)).toEqual(["deleteGroup"]);
		expect(
			build(createGroup("g"), renameGroup("g", "R"), deleteGroup("g")).pendingGroupIds().size,
		).toBe(0);
		expect(
			build(createGroup("g"), renameGroup("h", "R"), deleteGroup("i")).pendingGroupIds(),
		).toEqual(new Set(["g", "h", "i"]));
		const sending = build(createGroup("g"))
			.markSending("cg-g")
			.enqueue(renameGroup("g", "N", "r2"));
		expect(sending.operations.map((operation) => operation.kind)).toEqual([
			"createGroup",
			"renameGroup",
		]);
		const sendingDelete = build(createGroup("g")).markSending("cg-g").enqueue(deleteGroup("g"));
		expect(sendingDelete.operations.map((operation) => operation.kind)).toEqual(["deleteGroup"]);
		const task = build(createTask("1"), setListGroup("l", "g")).enqueue(
			updateTask("1", { title: "X" }),
		);
		expect(task.operations.map((operation) => operation.kind)).toEqual([
			"createTask",
			"setListGroup",
			"updateTask",
		]);
		const afterGroupOps = [createGroup("g"), renameGroup("g", "R"), deleteGroup("g")];
		for (const operation of afterGroupOps) {
			const queued = build(createTask("1"), operation).enqueue(updateTask("1", { title: "Y" }));
			expect(queued.operations.at(-1)!.kind).toBe("updateTask");
		}
		expect(build(setListGroup("l", "g"), deleteList("l")).operations.map((o) => o.kind)).toEqual([
			"deleteList",
		]);
	});

	it("drops a never synced list entirely when it is deleted", () => {
		expect(build(createList("l"), deleteList("l")).isEmpty).toBe(true);
	});

	it("keeps a delete for a synced list and discards its rename", () => {
		const outbox = build(renameList("l", "N"), createList("m"), deleteList("l"));
		expect(outbox.operations.map((operation) => operation.kind)).toEqual([
			"createList",
			"deleteList",
		]);
	});

	it("never merges an update into an operation that is already being sent", () => {
		const sendingUpdate = build(updateTask("1", { title: "A" })).markSending("u-1");
		const next = sendingUpdate.enqueue(updateTask("1", { completed: true }, "u-1b"));
		expect(next.operations.map((operation) => operation.opId)).toEqual(["u-1", "u-1b"]);
		expect((next.operations[0] as { changes: object }).changes).toEqual({ title: "A" });
		const sendingCreate = build(createTask("2")).markSending("op-2");
		const afterCreate = sendingCreate.enqueue(updateTask("2", { title: "B" }, "u-2"));
		expect(afterCreate.operations.map((operation) => operation.kind)).toEqual([
			"createTask",
			"updateTask",
		]);
		expect((afterCreate.operations[0] as { task: { title: string } }).task.title).toBe("Task 2");
	});

	it("still sends a delete for a task whose create is already on its way", () => {
		const outbox = build(createTask("1")).markSending("op-1").enqueue(deleteTask("1"));
		expect(outbox.operations.map((operation) => operation.kind)).toEqual(["deleteTask"]);
		const unsent = build(createTask("2")).enqueue(deleteTask("2"));
		expect(unsent.isEmpty).toBe(true);
	});

	it("keeps list operations that are being sent apart from new ones", () => {
		const creating = build(createList("l")).markSending("cl-l");
		const renamed = creating.enqueue(renameList("l", "New name"));
		expect(renamed.operations.map((operation) => operation.kind)).toEqual([
			"createList",
			"renameList",
		]);
		const deleted = creating.enqueue(deleteList("l"));
		expect(deleted.operations.map((operation) => operation.kind)).toEqual(["deleteList"]);
		const renaming = build(renameList("m", "One")).markSending("r-m");
		const again = renaming.enqueue(renameList("m", "Two", "r-m2"));
		expect(again.operations.map((operation) => operation.opId)).toEqual(["r-m", "r-m2"]);
	});

	it("keeps only the latest unsent settings for each view", () => {
		const put = (id: string, sort: "due" | "created" | null, opId: string): Operation => ({
			kind: "putSettings",
			opId,
			settings: { id, sort, hideCompleted: false, theme: null },
		});
		const outbox = build(put("a", "due", "p1"), put("b", null, "p2"), put("a", "created", "p3"));
		expect(outbox.operations.map((operation) => operation.opId)).toEqual(["p2", "p3"]);
		expect([...outbox.pendingSettingsIds()].sort()).toEqual(["a", "b"]);
		const sending = build(put("a", "due", "p1"))
			.markSending("p1")
			.enqueue(put("a", "created", "p2"));
		expect(sending.operations.map((operation) => operation.opId)).toEqual(["p1", "p2"]);
		expect(outbox.discardSettings("a").operations.map((operation) => operation.opId)).toEqual([
			"p2",
		]);
	});

	it("clears every sending mark", () => {
		const outbox = build(createTask("1"), createTask("2")).markSending("op-1").markSending("op-2");
		expect(outbox.operations.every((operation) => operation.sending)).toBe(true);
		expect(outbox.clearSending().operations.some((operation) => operation.sending)).toBe(false);
	});

	it("discards operations for the given tasks only", () => {
		const outbox = build(
			createTask("1"),
			updateTask("2", {}),
			deleteTask("3"),
			createList("l"),
		).discardTasks(new Set(["1", "3"]));
		expect(outbox.operations.map((operation) => operation.opId)).toEqual(["u-2", "cl-l"]);
	});

	it("removes an operation by id", () => {
		expect(build(createTask("1"), createTask("2")).remove("op-1").operations).toHaveLength(1);
	});

	it("reports pending and deleted ids", () => {
		const outbox = build(
			createTask("1"),
			updateTask("2", {}),
			deleteTask("3"),
			createList("a"),
			renameList("b", "x"),
			deleteList("c"),
		);
		expect([...outbox.pendingTaskIds()].sort()).toEqual(["1", "2", "3"]);
		expect([...outbox.pendingListIds()].sort()).toEqual(["a", "b", "c"]);
	});
});

describe("Outbox links", () => {
	const link = (opId: string, providers: Record<string, string>, listId = "l"): Operation => ({
		kind: "linkList",
		opId,
		listId,
		providers,
	});
	const queue = (...operations: Operation[]) =>
		operations.reduce((outbox, operation) => outbox.enqueue(operation), new Outbox());

	it("folds links into a list that has not been created yet", () => {
		const result = queue(
			{ kind: "createList", opId: "c", list: { id: "l", name: "L", createdAt: "x" } },
			link("a", { one: "1" }),
		);
		expect(result.operations).toMatchObject([
			{ kind: "createList", list: { providers: { one: "1" } } },
		]);
	});

	it("merges waiting links to the same list, and leaves other lists alone", () => {
		const result = queue(
			link("a", { one: "1" }),
			link("b", { two: "2" }, "other"),
			link("c", { three: "3" }),
		);
		expect(result.operations).toEqual([
			link("a", { one: "1", three: "3" }),
			link("b", { two: "2" }, "other"),
		]);
		expect([...result.pendingListIds()]).toEqual(["l", "other"]);
	});

	it("does not change a link that is being sent", () => {
		const result = queue(link("a", { one: "1" }))
			.markSending("a")
			.enqueue(link("b", { two: "2" }));
		expect(result.operations).toHaveLength(2);
	});

	it("drops waiting links when the list is deleted", () => {
		const result = queue(link("a", { one: "1" }), { kind: "deleteList", opId: "d", listId: "l" });
		expect(result.operations.map((operation) => operation.kind)).toEqual(["deleteList"]);
	});

	it("keeps every provider when task links are combined", () => {
		const update = (opId: string, changes: TaskChanges): Operation => ({
			kind: "updateTask",
			opId,
			taskId: "t",
			changes,
		});
		const result = queue(
			update("a", { providers: { one: "1" } }),
			update("b", { title: "T" }),
			update("c", { providers: { two: "2" } }),
		);
		expect(result.operations).toMatchObject([
			{ changes: { title: "T", providers: { one: "1", two: "2" } } },
		]);
		expect(queue(update("a", { title: "A" }), update("b", { title: "B" })).operations).toEqual([
			update("a", { title: "B" }),
		]);
		const created = queue(
			{ kind: "createTask", opId: "c", task: taskData({ id: "t", providers: { one: "1" } }) },
			update("a", { providers: { two: "2" } }),
		);
		expect(created.operations).toMatchObject([{ task: { providers: { one: "1", two: "2" } } }]);
	});
});
