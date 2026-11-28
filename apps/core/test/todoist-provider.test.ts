import { describe, expect, it } from "vitest";
import { ProviderUnavailableError } from "../src/errors";
import { TODOIST_API } from "../src/providers/todoist/todoist-client";
import { FakeTodoistServer } from "./support/fake-todoist-server";
import { FixedClock, newTask, provider } from "./support/fakes";
import { json, recording } from "./support/http";

function served() {
	const server = new FakeTodoistServer();
	const { calls, fetcher } = recording(server.fetcher);
	return { server, calls, instance: provider("todoist", fetcher, new FixedClock()) };
}

const paths = (calls: readonly { method: string; url: string }[]) =>
	calls.map((call) => `${call.method} ${call.url.slice(TODOIST_API.length).split("?")[0]}`);

describe("TodoistProvider", () => {
	it("treats the inbox as no list and reads active and completed tasks with subtasks", async () => {
		const { server, instance } = served();
		server.projects.push({ id: "work", name: "Work" });
		server.tasks.push(
			{
				id: "a",
				project_id: "work",
				content: "Full",
				description: "note",
				priority: 3,
				due: { date: "2026-12-24T10:00:00" },
				added_at: "2026-01-01T00:00:00Z",
			},
			{ id: "c2", project_id: "work", parent_id: "a", content: "Second", child_order: 2 },
			{ id: "c1", project_id: "work", parent_id: "a", content: "First", checked: true },
			{ id: "c3", project_id: "work", parent_id: "a", content: "Third", child_order: 3 },
			{ id: "c0", project_id: "work", parent_id: "a", content: "Zeroth", checked: true },
			{ id: "b", project_id: "inbox", content: "Bare", checked: true },
		);
		expect(await instance.lists.all()).toEqual([{ id: "work", name: "Work" }]);
		expect(await instance.tasks.all()).toEqual([
			{
				id: "a",
				listId: "work",
				title: "Full",
				completed: false,
				importance: "high",
				dueDay: "2026-12-24",
				note: "note",
				steps: [
					{ title: "First", completed: true },
					{ title: "Zeroth", completed: true },
					{ title: "Second", completed: false },
					{ title: "Third", completed: false },
				],
				createdAt: "2026-01-01T00:00:00Z",
			},
			{
				id: "b",
				listId: null,
				title: "Bare",
				completed: true,
				importance: "normal",
				dueDay: null,
				note: "",
				steps: [],
				createdAt: "",
			},
		]);
		expect(server.completedWindow).toEqual({
			since: "2026-08-22T10:00:00.000Z",
			until: "2026-11-20T10:00:00.000Z",
		});
	});

	it("follows cursors and counts a task listed twice once", async () => {
		const { server, instance } = served();
		server.pageSize = 1;
		server.tasks.push(
			{ id: "a", project_id: "inbox", content: "A" },
			{ id: "b", project_id: "inbox", content: "B" },
		);
		expect(await instance.tasks.all()).toHaveLength(2);
		const doubled = provider("todoist", async (url) =>
			url.includes("/projects")
				? json({ results: [{ id: "inbox", name: "Inbox", inbox_project: true }] })
				: url.includes("completed")
					? json({ items: [{ id: "a", project_id: "inbox", content: "A" }] })
					: json({ results: [{ id: "a", project_id: "inbox", content: "A" }] }),
		);
		expect(await doubled.tasks.all()).toHaveLength(1);
	});

	it("accepts a page with nothing in it", async () => {
		const instance = provider("todoist", async () => json({}));
		expect(await instance.lists.all()).toEqual([]);
		await expect(instance.tasks.all()).rejects.toBeInstanceOf(ProviderUnavailableError);
	});

	it("identifies the account by its user", async () => {
		const first = served();
		const second = served();
		second.server.userId = "other";
		expect(await first.instance.identify()).not.toBe(await second.instance.identify());
	});

	it("creates tasks with priority, due date and closed subtasks", async () => {
		const { server, calls, instance } = served();
		const id = await instance.tasks.create(
			newTask({
				title: "Made",
				importance: "high",
				dueDay: "2026-12-24",
				steps: [{ title: "Done step", completed: true }],
			}),
		);
		expect(calls.find((call) => call.method === "POST")!.body).toEqual({
			content: "Made",
			priority: 4,
			description: "",
			due_date: "2026-12-24",
			project_id: "inbox",
		});
		expect(server.tasks).toMatchObject([
			{ id, content: "Made" },
			{ parent_id: id, content: "Done step", checked: true },
		]);
	});

	it("reopens before editing and closes afterwards", async () => {
		const { calls, instance } = served();
		const id = await instance.tasks.create(newTask({ completed: true }));
		calls.length = 0;
		await instance.tasks.update(id, { completed: false, title: "Open" });
		expect(paths(calls)).toEqual([`POST /tasks/${id}/reopen`, `POST /tasks/${id}`]);
		calls.length = 0;
		await instance.tasks.update(id, { completed: true, importance: "normal" });
		expect(paths(calls)).toEqual([`POST /tasks/${id}`, `POST /tasks/${id}/close`]);
	});

	it("replaces subtasks only when they changed, wherever the parent is", async () => {
		const { server, calls, instance } = served();
		const listId = await instance.lists.create("Work");
		const step = { title: "S", completed: false };
		const id = await instance.tasks.create(newTask({ listId, steps: [step] }));
		calls.length = 0;
		await instance.tasks.update(id, { steps: [step] });
		expect(calls.every((call) => call.method === "GET")).toBe(true);
		await instance.tasks.update(id, { steps: [{ title: "T", completed: false }] });
		expect(server.tasks).toMatchObject([
			{ id },
			{ content: "T", parent_id: id, project_id: listId },
		]);
	});

	it("looks up a parent that is no longer listed", async () => {
		const requests: string[] = [];
		const instance = provider("todoist", async (url, init) => {
			requests.push(`${init!.method} ${new URL(url).pathname}`);
			if (url.includes("/projects")) {
				return json({ results: [{ id: "inbox", name: "Inbox", inbox_project: true }] });
			}
			return url.endsWith("/tasks/old")
				? json({ id: "old", project_id: "inbox" })
				: json({ results: [], items: [], id: "new" });
		});
		await instance.tasks.update("old", { steps: [{ title: "S", completed: false }] });
		expect(requests).toContain("GET /api/v1/tasks/old");
	});
});
