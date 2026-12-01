import { describe, expect, it } from "vitest";
import { ProviderRejectedError } from "../src/errors";
import type { TodoProvider } from "../src/todo-provider";
import { FakeGoogleServer } from "./support/fake-google-server";
import { FakeGraphServer } from "./support/fake-graph-server";
import { FakeTodoistServer } from "./support/fake-todoist-server";
import { newTask, provider } from "./support/fakes";
import { InMemoryProvider } from "./support/in-memory-provider";

const providers: readonly (readonly [string, () => TodoProvider])[] = [
	["in-memory", () => new InMemoryProvider()],
	["Microsoft To Do", () => provider("microsoft", new FakeGraphServer().fetcher)],
	["Todoist", () => provider("todoist", new FakeTodoistServer().fetcher)],
	["Google Tasks", () => provider("google", new FakeGoogleServer().fetcher)],
];

describe.each(providers)("%s todo provider contract", (_name, create) => {
	it("identifies itself the same way each time", async () => {
		const subject = create();
		const id = await subject.identify();
		expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
		expect(await subject.identify()).toBe(id);
	});

	it("starts empty", async () => {
		const subject = create();
		expect(await subject.tasks.all()).toEqual([]);
		expect(await subject.lists.all()).toEqual([]);
	});

	it("creates, updates and deletes tasks by the id it returns", async () => {
		const subject = create();
		const id = await subject.tasks.create(
			newTask({ title: "Write", steps: [{ title: "One", completed: false }] }),
		);
		const wanted = newTask({
			title: "Rewrite",
			completed: true,
			importance: "high",
			note: "n",
			dueDay: "2026-12-24",
			steps: [
				{ title: "One", completed: true },
				{ title: "Two", completed: false },
			],
		});
		const supported = Object.fromEntries(subject.taskFields.map((field) => [field, wanted[field]]));
		await subject.tasks.update(id, supported);
		expect(await subject.tasks.all()).toMatchObject([{ id, listId: null, ...supported }]);
		await subject.tasks.delete(id);
		expect(await subject.tasks.all()).toEqual([]);
	});

	it("stores everything it supports when a task is created", async () => {
		const subject = create();
		const wanted = newTask({
			title: "Done already",
			completed: true,
			dueDay: "2026-12-24",
			note: "n",
			steps: [{ title: "One", completed: true }],
		});
		await subject.tasks.create(wanted);
		const [stored] = await subject.tasks.all();
		for (const field of subject.taskFields) {
			expect(stored![field]).toEqual(wanted[field]);
		}
	});

	it("leaves out of an update whatever it does not name, and clears due dates", async () => {
		const subject = create();
		const id = await subject.tasks.create(
			newTask({ title: "Keep", note: "Too", dueDay: "2026-12-24", completed: true }),
		);
		await subject.tasks.update(id, { completed: false });
		expect(await subject.tasks.all()).toMatchObject([
			{ title: "Keep", note: "Too", completed: false, dueDay: "2026-12-24" },
		]);
		await subject.tasks.update(id, { dueDay: null });
		expect(await subject.tasks.all()).toMatchObject([{ dueDay: null }]);
	});

	it("keeps tasks in their lists and deletes them with the list", async () => {
		const { lists, tasks } = create();
		const listId = await lists.create("Work");
		await tasks.create(newTask({ title: "Inside", listId }));
		await tasks.create(newTask({ title: "Outside" }));
		expect((await tasks.all()).find((task) => task.title === "Inside")!.listId).toBe(listId);
		await lists.delete(listId);
		expect((await tasks.all()).map((task) => task.title)).toEqual(["Outside"]);
	});

	it("renames and deletes lists by the id it returns", async () => {
		const { lists } = create();
		const id = await lists.create("Work");
		await lists.rename(id, "Office");
		expect(await lists.all()).toEqual([{ id, name: "Office" }]);
		await lists.delete(id);
		expect(await lists.all()).toEqual([]);
	});

	it("rejects changes to things that do not exist", async () => {
		const { tasks, lists } = create();
		const changes = [
			() => tasks.update("no/ne", { title: "x" }),
			() => tasks.delete("no/ne"),
			() => lists.rename("none", "x"),
			() => lists.delete("none"),
		];
		for (const change of changes) {
			await expect(change()).rejects.toBeInstanceOf(ProviderRejectedError);
		}
	});
});
