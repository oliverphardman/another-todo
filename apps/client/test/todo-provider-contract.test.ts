import { describe, expect, it } from "vitest";
import { AuthorizedHttp } from "../src/api/authorized-http";
import { AnotherToDoProvider } from "../src/providers/another-todo/another-todo-provider";
import { ProviderRejectedError } from "../src/providers/errors";
import type { TodoProvider } from "../src/providers/todo-provider";
import { taskData } from "./support/fakes";
import { FakeTodoServer } from "./support/fake-todo-server";
import { InMemoryTodoProvider } from "./support/in-memory-todo-provider";

const providers: readonly (readonly [string, () => TodoProvider])[] = [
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
			),
	],
];

const list = { id: "l", name: "Work", createdAt: "x" };
const group = { id: "g", name: "Home", createdAt: "x" };

describe.each(providers)("%s todo provider contract", (_name, create) => {
	it("starts empty", async () => {
		const provider = create();
		expect(await provider.tasks.all()).toEqual([]);
		expect(await provider.lists.all()).toEqual([]);
		expect(await provider.groups.all()).toEqual([]);
		expect(await provider.viewSettings.all()).toEqual([]);
	});

	it("creates, updates and deletes tasks under the caller's id", async () => {
		const { tasks } = create();
		await tasks.create(taskData({ id: "t 1", title: "Write" }));
		await tasks.update("t 1", { title: "Rewrite", completed: true, importance: "high" });
		expect(await tasks.all()).toMatchObject([
			{ id: "t 1", title: "Rewrite", completed: true, importance: "high" },
		]);
		await tasks.delete("t 1");
		expect(await tasks.all()).toEqual([]);
	});

	it("ignores a replayed create", async () => {
		const provider = create();
		for (let attempt = 0; attempt < 2; attempt += 1) {
			await provider.tasks.create(taskData({ id: "t" }));
			await provider.lists.create(list);
			await provider.groups.create(group);
		}
		expect(await provider.tasks.all()).toHaveLength(1);
		expect(await provider.lists.all()).toHaveLength(1);
		expect(await provider.groups.all()).toHaveLength(1);
	});

	it("renames, moves, groups and deletes lists", async () => {
		const { lists, groups } = create();
		await groups.create(group);
		await lists.create(list);
		await lists.rename("l", "Office");
		await lists.move("l", 42);
		await lists.setGroup("l", "g");
		expect(await lists.all()).toMatchObject([
			{ id: "l", name: "Office", position: 42, groupId: "g" },
		]);
		await lists.setGroup("l", null);
		expect((await lists.all())[0]!.groupId).toBeNull();
		await lists.delete("l");
		expect(await lists.all()).toEqual([]);
	});

	it("deletes a list's tasks with it", async () => {
		const { lists, tasks } = create();
		await lists.create(list);
		await tasks.create(taskData({ id: "inside", listId: "l" }));
		await tasks.create(taskData({ id: "outside" }));
		await lists.delete("l");
		expect((await tasks.all()).map((task) => task.id)).toEqual(["outside"]);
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

	it("rejects changes to things that do not exist", async () => {
		const { tasks, lists, groups } = create();
		const changes = [
			() => tasks.update("none", { title: "x" }),
			() => tasks.delete("none"),
			() => lists.rename("none", "x"),
			() => lists.move("none", 1),
			() => lists.setGroup("none", null),
			() => lists.delete("none"),
			() => groups.rename("none", "x"),
			() => groups.delete("none"),
		];
		for (const change of changes) {
			await expect(change()).rejects.toBeInstanceOf(ProviderRejectedError);
		}
	});
});
