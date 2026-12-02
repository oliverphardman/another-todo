import { describe, expect, it } from "vitest";
import { ProviderRejectedError, ProviderUnavailableError } from "../src/errors";
import { ListTaskId } from "../src/providers/list-task-id";
import { GRAPH_LISTS } from "../src/providers/microsoft/microsoft-list-repository";
import type { Fetcher } from "../src/ports";
import { FakeGraphServer } from "./support/fake-graph-server";
import { newTask, provider } from "./support/fakes";
import { json, recording } from "./support/http";

const microsoft = (fetcher: Fetcher) => provider("microsoft", fetcher);

function served() {
	const server = new FakeGraphServer();
	const { calls, fetcher } = recording(server.fetcher);
	return { server, calls, instance: microsoft(fetcher) };
}

describe("MicrosoftTodoProvider", () => {
	it("hides the default list and shows its tasks as belonging to no list", async () => {
		const { server, instance } = served();
		await instance.lists.create("Work");
		server.lists[0]!.tasks.push({
			id: "t1",
			title: "Full",
			status: "completed",
			importance: "high",
			createdDateTime: "2026-01-01T00:00:00Z",
			dueDateTime: { dateTime: "2026-12-24T00:00:00.0000000" },
			body: { content: "note" },
			checklistItems: [{ id: "c1", displayName: "Step", isChecked: true }],
		});
		server.lists[1]!.tasks.push({ id: "t2", title: "Bare" });
		expect((await instance.lists.all()).map((list) => list.name)).toEqual(["Work"]);
		expect(await instance.tasks.all()).toEqual([
			{
				id: "default%3D/t1",
				title: "Full",
				completed: true,
				importance: "high",
				listId: null,
				dueDay: "2026-12-24",
				note: "note",
				steps: [{ title: "Step", completed: true }],
				createdAt: "2026-01-01T00:00:00Z",
			},
			{
				id: `${server.lists[1]!.id}/t2`,
				listId: server.lists[1]!.id,
				title: "Bare",
				completed: false,
				importance: "normal",
				dueDay: null,
				note: "",
				steps: [],
				createdAt: "",
			},
		]);
	});

	it("reads every page", async () => {
		const instance = microsoft(async (url) =>
			url === GRAPH_LISTS
				? json({
						value: [{ id: "d", displayName: "Tasks", wellknownListName: "defaultList" }],
						"@odata.nextLink": `${GRAPH_LISTS}?page=2`,
					})
				: json({ value: [{ id: "x", displayName: "Work" }] }),
		);
		expect((await instance.lists.all()).map((list) => list.id)).toEqual(["x"]);
	});

	it("derives its id from the account's default list", async () => {
		const first = served();
		const second = served();
		second.server.lists[0]!.id = "someone-else";
		expect(await first.instance.identify()).toBe(await served().instance.identify());
		expect(await first.instance.identify()).not.toBe(await second.instance.identify());
	});

	it("cannot be identified without a default list", async () => {
		const instance = microsoft(async () => json({ value: [] }));
		await expect(instance.identify()).rejects.toBeInstanceOf(ProviderUnavailableError);
	});

	it("creates tasks in the default list, with their checklist", async () => {
		const { instance, calls, server } = served();
		const id = await instance.tasks.create(
			newTask({
				title: "Made",
				completed: true,
				importance: "high",
				note: "n",
				dueDay: "2026-12-24",
				steps: [{ title: "One", completed: true }],
			}),
		);
		expect(id).toBe("default%3D/task-1");
		const post = calls.find((call) => call.method === "POST")!;
		expect(post.url).toBe(`${GRAPH_LISTS}/default%3D/tasks`);
		expect(post.body).toEqual({
			title: "Made",
			status: "completed",
			importance: "high",
			body: { content: "n", contentType: "text" },
			dueDateTime: { dateTime: "2026-12-24T00:00:00.0000000", timeZone: "UTC" },
		});
		expect(server.lists[0]!.tasks[0]!.checklistItems).toMatchObject([
			{ displayName: "One", isChecked: true },
		]);
	});

	it("stores the sender's id on a new task and reads it back", async () => {
		const { instance, calls, server } = served();
		await instance.tasks.create(newTask({ title: "Stamped", origin: "local-1" }));
		const post = calls.find((call) => call.method === "POST")!;
		expect(post.body).toMatchObject({
			linkedResources: [
				{ applicationName: "Another To Do", displayName: "Another To Do", externalId: "local-1" },
			],
		});
		server.lists[0]!.tasks.push({
			id: "other",
			title: "Someone else's link",
			linkedResources: [{ applicationName: "Mail", externalId: "message-1" }],
		});
		expect((await instance.tasks.all()).map((task) => task.origin)).toEqual(["local-1", undefined]);
		expect(calls.some((call) => call.url.includes("$expand=checklistItems,linkedResources"))).toBe(
			true,
		);
	});

	it("creates tasks straight away once lists are known, including in new lists", async () => {
		const { instance, server } = served();
		await instance.identify();
		const listId = await instance.lists.create("New");
		await instance.tasks.create(newTask({ title: "A", listId }));
		expect((await instance.tasks.all()).map((task) => task.listId)).toEqual([listId]);
		await instance.lists.rename(listId, "Renamed");
		await instance.lists.delete(listId);
		expect(await instance.tasks.all()).toEqual([]);
		expect(server.lists).toHaveLength(1);
	});

	it("clears a due date and sends nothing but what changed", async () => {
		const { instance, calls } = served();
		const id = await instance.tasks.create(newTask());
		calls.length = 0;
		await instance.tasks.update(id, { dueDay: null });
		expect(calls.map((call) => call.body)).toEqual([{ dueDateTime: null }]);
		calls.length = 0;
		await instance.tasks.update(id, {});
		expect(calls).toEqual([]);
	});

	it("rewrites the checklist only when it changed", async () => {
		const { instance, calls } = served();
		const step = { title: "S", completed: false };
		const id = await instance.tasks.create(newTask({ steps: [step] }));
		const methods = async (steps: (typeof step)[]) => {
			calls.length = 0;
			await instance.tasks.update(id, { steps });
			return calls.map((call) => call.method);
		};
		expect(await methods([step])).toEqual(["GET"]);
		expect(await methods([{ ...step, completed: true }])).toEqual(["GET", "DELETE", "POST"]);
		expect(await methods([{ title: "T", completed: true }])).toEqual(["GET", "DELETE", "POST"]);
		expect(await methods([])).toEqual(["GET", "DELETE"]);
	});
});

describe("ListTaskId", () => {
	it("survives ids containing separators", () => {
		const id = new ListTaskId("a/b=", "c/d");
		expect(ListTaskId.parse(id.toString())).toEqual(id);
	});

	it("rejects anything else", () => {
		expect(() => ListTaskId.parse("plain")).toThrow(ProviderRejectedError);
	});
});
