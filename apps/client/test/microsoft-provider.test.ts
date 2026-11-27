import { afterEach, describe, expect, it, vi } from "vitest";
import {
	AuthRequiredError,
	ProviderRejectedError,
	ProviderUnavailableError,
} from "../src/providers/errors";
import {
	GraphClient,
	GraphError,
	type GraphFetcher,
} from "../src/providers/microsoft/graph-client";
import { MicrosoftTaskId } from "../src/providers/microsoft/microsoft-task-id";
import { MicrosoftTodoProvider } from "../src/providers/microsoft/microsoft-todo-provider";
import { taskData } from "./support/fakes";
import { FakeGraphServer } from "./support/fake-graph-server";

const BASE = "https://graph.microsoft.com/v1.0/me/todo/lists";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const provider = (fetcher?: GraphFetcher) =>
	new MicrosoftTodoProvider(new GraphClient({ accessToken: async () => "graph-token" }, fetcher));

function served() {
	const server = new FakeGraphServer();
	const calls: { method: string; url: string; body: unknown; headers: Headers }[] = [];
	const instance = provider(async (url, init) => {
		calls.push({
			method: init?.method ?? "GET",
			url,
			body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
			headers: new Headers(init?.headers),
		});
		return server.fetcher(url, init);
	});
	return { server, calls, instance };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("MicrosoftTodoProvider", () => {
	it("hides the default list and shows its tasks as belonging to no list", async () => {
		const { server, instance } = served();
		await instance.lists.create({ id: "mine", name: "Work", createdAt: "x" });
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
		server.lists[1]!.tasks.push({ id: "t2", title: "Bare" } as never);
		expect((await instance.lists.all()).map((list) => list.name)).toEqual(["Work"]);
		expect(await instance.tasks.all()).toEqual([
			{
				id: "default%3D/t1",
				title: "Full",
				completed: true,
				importance: "high",
				listId: null,
				myDay: null,
				myDayDismissed: null,
				dueDate: "2026-12-24T00:00:00.000Z",
				note: "note",
				steps: [{ id: "c1", title: "Step", completed: true }],
				createdAt: "2026-01-01T00:00:00Z",
			},
			expect.objectContaining({
				id: `${server.lists[1]!.id}/t2`,
				listId: server.lists[1]!.id,
				completed: false,
				importance: "normal",
				dueDate: null,
				note: "",
				steps: [],
				createdAt: "",
			}),
		]);
	});

	it("reads every page", async () => {
		const instance = provider(async (url) =>
			url === BASE
				? json({
						value: [{ id: "d", displayName: "Tasks", wellknownListName: "defaultList" }],
						"@odata.nextLink": `${BASE}?page=2`,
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
		const instance = provider(async () => json({ value: [] }));
		await expect(instance.identify()).rejects.toBeInstanceOf(ProviderUnavailableError);
	});

	it("creates tasks in the default list, with their checklist", async () => {
		const { instance, calls, server } = served();
		const id = await instance.tasks.create(
			taskData({
				id: "mine",
				title: "Made",
				completed: true,
				importance: "high",
				note: "n",
				dueDate: "2026-12-24T00:00:00.000Z",
				steps: [{ id: "s", title: "One", completed: true }],
			}),
		);
		expect(id).toBe("default%3D/task-1");
		const post = calls.find((call) => call.method === "POST")!;
		expect(post.url).toBe(`${BASE}/default%3D/tasks`);
		expect(post.headers.get("authorization")).toBe("Bearer graph-token");
		expect(post.headers.get("content-type")).toBe("application/json");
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

	it("creates tasks straight away once lists are known, including in new lists", async () => {
		const { instance, server } = served();
		await instance.identify();
		const listId = await instance.lists.create({ id: "mine", name: "New", createdAt: "x" });
		await instance.tasks.create(taskData({ id: "a", title: "A", listId }));
		expect((await instance.tasks.all()).map((task) => task.listId)).toEqual([listId]);
		await instance.lists.rename(listId, "Renamed");
		await instance.lists.delete(listId);
		expect(await instance.tasks.all()).toEqual([]);
		expect(server.lists).toHaveLength(1);
	});

	it("clears a due date and sends nothing but what changed", async () => {
		const { instance, calls } = served();
		const id = await instance.tasks.create(taskData({ id: "a" }));
		calls.length = 0;
		await instance.tasks.update(id, { dueDate: null });
		expect(calls.map((call) => call.body)).toEqual([{ dueDateTime: null }]);
		calls.length = 0;
		await instance.tasks.update(id, {});
		expect(calls).toEqual([]);
	});

	it("rewrites the checklist only when it changed", async () => {
		const { instance, calls } = served();
		const step = { id: "s", title: "S", completed: false };
		const id = await instance.tasks.create(taskData({ id: "a", steps: [step] }));
		const methods = async (steps: (typeof step)[]) => {
			calls.length = 0;
			await instance.tasks.update(id, { steps });
			return calls.map((call) => call.method);
		};
		expect(await methods([step])).toEqual(["GET"]);
		expect(await methods([{ ...step, completed: true }])).toEqual(["GET", "DELETE", "POST"]);
		expect(await methods([{ ...step, title: "T", completed: true }])).toEqual([
			"GET",
			"DELETE",
			"POST",
		]);
		expect(await methods([])).toEqual(["GET", "DELETE"]);
	});

	it.each([
		[401, AuthRequiredError],
		[403, ProviderRejectedError],
		[404, ProviderRejectedError],
		[408, ProviderUnavailableError],
		[429, ProviderUnavailableError],
		[503, ProviderUnavailableError],
	])("translates status %i", async (status, expected) => {
		const instance = provider(async () => new Response("no", { status }));
		await expect(instance.lists.all()).rejects.toBeInstanceOf(expected);
	});

	it("keeps the status as the cause", async () => {
		const instance = provider(async () => new Response("no", { status: 500 }));
		const error = await instance.lists.all().catch((caught: unknown) => caught);
		expect((error as Error).cause).toBeInstanceOf(GraphError);
		expect((error as Error).cause).toMatchObject({ status: 500 });
	});

	it("treats a connection failure as temporary", async () => {
		const instance = provider(async () => {
			throw new TypeError("failed to fetch");
		});
		await expect(instance.lists.all()).rejects.toBeInstanceOf(ProviderUnavailableError);
	});

	it("uses the global fetch by default", async () => {
		const fetched = vi.fn(async () => json({ value: [] }));
		vi.stubGlobal("fetch", fetched);
		expect(await provider().lists.all()).toEqual([]);
		expect(fetched).toHaveBeenCalledTimes(1);
	});
});

describe("MicrosoftTaskId", () => {
	it("survives ids containing separators", () => {
		const id = new MicrosoftTaskId("a/b=", "c/d");
		expect(MicrosoftTaskId.parse(id.toString())).toEqual(id);
	});

	it("rejects anything else", () => {
		expect(() => MicrosoftTaskId.parse("plain")).toThrow(ProviderRejectedError);
	});
});
