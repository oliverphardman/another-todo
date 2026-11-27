import { describe, expect, it } from "vitest";
import { AuthorizedHttp } from "../src/api/authorized-http";
import { DueDay } from "../src/domain/due-day";
import { AnotherToDoProvider } from "../src/providers/another-todo/another-todo-provider";
import { ProviderRejectedError } from "../src/providers/errors";
import { GraphClient } from "../src/providers/microsoft/graph-client";
import { MicrosoftTodoProvider } from "../src/providers/microsoft/microsoft-todo-provider";
import type { CompleteTodoProvider, TodoProvider } from "../src/providers/todo-provider";
import { taskData } from "./support/fakes";
import { FakeGraphServer } from "./support/fake-graph-server";
import { FakeTodoServer } from "./support/fake-todo-server";
import { InMemoryTodoProvider } from "./support/in-memory-todo-provider";

const complete: readonly (readonly [string, () => CompleteTodoProvider])[] = [
	["in-memory", () => new InMemoryTodoProvider()],
	[
		"Another To Do",
		() =>
			new AnotherToDoProvider(
				new AuthorizedHttp(
					"https://api.test",
					{ getAccessToken: async () => "t" },
					new FakeTodoServer().fetcher,
				),
				true,
			),
	],
];

const all: readonly (readonly [string, () => TodoProvider])[] = [
	...complete,
	[
		"Microsoft To Do",
		() =>
			new MicrosoftTodoProvider(
				new GraphClient({ accessToken: async () => "t" }, new FakeGraphServer().fetcher),
			),
	],
];

const list = { id: "l", name: "Work", createdAt: "x" };
const group = { id: "g", name: "Home", createdAt: "x" };

describe.each(all)("%s todo provider contract", (_name, create) => {
	it("identifies itself the same way each time", async () => {
		const provider = create();
		const id = await provider.identify();
		expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
		expect(await provider.identify()).toBe(id);
	});

	it("starts empty", async () => {
		const provider = create();
		expect(await provider.tasks.all()).toEqual([]);
		expect(await provider.lists.all()).toEqual([]);
	});

	it("creates, updates and deletes tasks by the id it returns", async () => {
		const { tasks } = create();
		const id = await tasks.create(
			taskData({
				id: "mine",
				title: "Write",
				steps: [{ id: "s", title: "One", completed: false }],
			}),
		);
		await tasks.update(id, {
			title: "Rewrite",
			completed: true,
			importance: "high",
			note: "n",
			dueDate: DueDay.toIso("2026-12-24"),
			steps: [{ id: "s", title: "One", completed: true }],
		});
		const [stored] = await tasks.all();
		expect(stored).toMatchObject({
			id,
			title: "Rewrite",
			completed: true,
			importance: "high",
			listId: null,
			note: "n",
			dueDate: DueDay.toIso("2026-12-24"),
		});
		expect(stored!.steps.map((step) => [step.title, step.completed])).toEqual([["One", true]]);
		await tasks.delete(id);
		expect(await tasks.all()).toEqual([]);
	});

	it("leaves out of an update whatever it does not name", async () => {
		const { tasks } = create();
		const id = await tasks.create(taskData({ id: "mine", title: "Keep", note: "Too" }));
		await tasks.update(id, { completed: true });
		expect(await tasks.all()).toMatchObject([{ title: "Keep", note: "Too", completed: true }]);
	});

	it("keeps tasks in their lists and deletes them with the list", async () => {
		const { lists, tasks } = create();
		const listId = await lists.create(list);
		await tasks.create(taskData({ id: "inside", title: "Inside", listId }));
		await tasks.create(taskData({ id: "outside", title: "Outside" }));
		expect((await tasks.all()).find((task) => task.title === "Inside")!.listId).toBe(listId);
		await lists.delete(listId);
		expect((await tasks.all()).map((task) => task.title)).toEqual(["Outside"]);
	});

	it("renames and deletes lists by the id it returns", async () => {
		const { lists } = create();
		const id = await lists.create(list);
		await lists.rename(id, "Office");
		expect(await lists.all()).toMatchObject([{ id, name: "Office" }]);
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

describe.each(complete)("%s complete todo provider contract", (_name, create) => {
	it("starts with no groups or view settings", async () => {
		const provider = create();
		expect(await provider.groups.all()).toEqual([]);
		expect(await provider.viewSettings.all()).toEqual([]);
	});

	it("keeps the caller's ids and ignores a replayed create", async () => {
		const provider = create();
		for (let attempt = 0; attempt < 2; attempt += 1) {
			expect(await provider.tasks.create(taskData({ id: "t" }))).toBe("t");
			expect(await provider.lists.create(list)).toBe("l");
			expect(await provider.groups.create(group)).toBe("g");
		}
		expect(await provider.tasks.all()).toHaveLength(1);
		expect(await provider.lists.all()).toHaveLength(1);
		expect(await provider.groups.all()).toHaveLength(1);
	});

	it("moves, groups and ungroups lists", async () => {
		const { lists, groups } = create();
		await groups.create(group);
		await lists.create(list);
		await lists.move("l", 42);
		await lists.setGroup("l", "g");
		expect(await lists.all()).toMatchObject([{ id: "l", position: 42, groupId: "g" }]);
		await lists.setGroup("l", null);
		expect((await lists.all())[0]!.groupId).toBeNull();
	});

	it("stores the ids items have elsewhere, adding to those already stored", async () => {
		const { tasks, lists, groups, identify } = create();
		await groups.create({ ...group, providers: { other: "g1" } });
		await lists.create({ ...list, providers: { other: "l1" } });
		await tasks.create(taskData({ id: "t", providers: { other: "t1" } }));
		await lists.link("l", { second: "l2" });
		await tasks.update("t", { providers: { second: "t2" } });
		expect((await groups.all())[0]!.providers).toMatchObject({ other: "g1" });
		expect((await lists.all())[0]!.providers).toMatchObject({ other: "l1", second: "l2" });
		expect((await tasks.all())[0]!.providers).toMatchObject({ other: "t1", second: "t2" });
		expect(identify).toBeDefined();
	});

	it("renames groups and ungroups their lists when they are deleted", async () => {
		const { lists, groups } = create();
		await groups.create(group);
		await lists.create(list);
		await lists.setGroup("l", "g");
		await groups.rename("g", "House");
		expect(await groups.all()).toMatchObject([{ id: "g", name: "House" }]);
		await groups.delete("g");
		expect(await groups.all()).toEqual([]);
		expect((await lists.all())[0]!.groupId).toBeNull();
	});

	it("replaces a view's settings", async () => {
		const { viewSettings } = create();
		const settings = { id: "my-day", sort: "due", hideCompleted: false, theme: null } as const;
		await viewSettings.put(settings);
		await viewSettings.put({ ...settings, hideCompleted: true });
		expect(await viewSettings.all()).toMatchObject([
			{ id: "my-day", sort: "due", hideCompleted: true },
		]);
	});

	it("rejects ordering and grouping what does not exist", async () => {
		const { lists, groups } = create();
		const changes = [
			() => lists.move("none", 1),
			() => lists.setGroup("none", null),
			() => lists.link("none", { other: "x" }),
			() => groups.rename("none", "x"),
			() => groups.delete("none"),
		];
		for (const change of changes) {
			await expect(change()).rejects.toBeInstanceOf(ProviderRejectedError);
		}
	});
});
