import { describe, expect, it } from "vitest";
import { FakeGoogleServer } from "./support/fake-google-server";
import { newTask, provider } from "./support/fakes";
import { json, recording } from "./support/http";

function served() {
	const server = new FakeGoogleServer();
	const { calls, fetcher } = recording(server.fetcher);
	return { server, calls, instance: provider("google", fetcher) };
}

describe("GoogleTasksProvider", () => {
	it("hides the default list and nests subtasks in their order", async () => {
		const { server, instance } = served();
		await instance.lists.create("Work");
		server.lists[0]!.tasks.push(
			{
				id: "a",
				title: "Full",
				notes: "note",
				status: "completed",
				due: "2026-12-24T00:00:00.000Z",
				updated: "2026-01-01T00:00:00Z",
			},
			{ id: "c2", title: "Second", parent: "a", position: "2" },
			{ id: "c1", parent: "a", status: "completed" },
			{ id: "c0", parent: "a", status: "completed" },
			{ id: "c3", parent: "a", title: "Third", position: "3" },
			{ id: "gone", title: "Deleted", deleted: true },
		);
		server.lists[1]!.tasks.push({ id: "b" });
		expect((await instance.lists.all()).map((list) => list.name)).toEqual(["Work"]);
		expect(await instance.tasks.all()).toEqual([
			{
				id: "primary/a",
				listId: null,
				title: "Full",
				completed: true,
				importance: "normal",
				dueDay: "2026-12-24",
				note: "note",
				steps: [
					{ title: "", completed: true },
					{ title: "", completed: true },
					{ title: "Second", completed: false },
					{ title: "Third", completed: false },
				],
				createdAt: "2026-01-01T00:00:00Z",
			},
			{
				id: `${server.lists[1]!.id}/b`,
				listId: server.lists[1]!.id,
				title: "",
				completed: false,
				importance: "normal",
				dueDay: null,
				note: "",
				steps: [],
				createdAt: "",
			},
		]);
	});

	it("asks for completed and hidden tasks and follows page tokens", async () => {
		const { server, calls, instance } = served();
		server.pageSize = 1;
		server.lists[0]!.tasks.push({ id: "a" }, { id: "b" });
		expect(await instance.tasks.all()).toHaveLength(2);
		const listed = calls.filter((call) => call.url.includes("/lists/primary/tasks"));
		expect(listed).toHaveLength(2);
		expect(listed[1]!.url).toContain(
			"showCompleted=true&showHidden=true&maxResults=100&pageToken=1",
		);
	});

	it("accepts a page with nothing in it", async () => {
		const instance = provider("google", async () => json({ id: "primary" }));
		expect(await instance.lists.all()).toEqual([]);
	});

	it("derives its id from the account's default list", async () => {
		const first = served();
		const second = served();
		second.server.lists[0]!.id = "other";
		expect(await first.instance.identify()).not.toBe(await second.instance.identify());
	});

	it("creates subtasks in order and sees lists created afterwards", async () => {
		const { instance } = served();
		await instance.tasks.all();
		const listId = await instance.lists.create("New");
		const steps = [
			{ title: "One", completed: false },
			{ title: "Two", completed: true },
		];
		await instance.tasks.create(newTask({ listId, steps }));
		expect(await instance.tasks.all()).toMatchObject([{ listId, steps }]);
	});

	it("rewrites subtasks only when they changed and deletes them with their task", async () => {
		const { server, calls, instance } = served();
		const step = { title: "S", completed: false };
		const id = await instance.tasks.create(newTask({ steps: [step] }));
		calls.length = 0;
		await instance.tasks.update(id, { steps: [step] });
		expect(calls.map((call) => call.method)).toEqual(["GET"]);
		await instance.tasks.update(id, { steps: [{ title: "T", completed: true }] });
		expect(server.lists[0]!.tasks.map((task) => task.title)).toEqual(["Task", "T"]);
		await instance.tasks.delete(id);
		expect(server.lists[0]!.tasks).toEqual([]);
	});

	it("sends nothing for an empty update", async () => {
		const { calls, instance } = served();
		const id = await instance.tasks.create(newTask());
		calls.length = 0;
		await instance.tasks.update(id, {});
		expect(calls).toEqual([]);
	});
});
