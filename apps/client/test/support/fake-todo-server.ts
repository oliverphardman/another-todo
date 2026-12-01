import type { Fetcher } from "../../src/api/authorized-http";
import type { TodoListData } from "../../src/domain/todo-list";
import { InMemoryTodoProvider } from "./in-memory-todo-provider";

type Body = Record<string, unknown>;

export class FakeTodoServer {
	readonly data = new InMemoryTodoProvider();
	status: number | null = null;
	offline = false;

	readonly fetcher: Fetcher = async (url, init) => {
		if (this.offline) {
			throw new TypeError("failed to fetch");
		}
		if (this.status !== null) {
			return FakeTodoServer.json({ error: "refused" }, this.status);
		}
		const [, resource, id] = new URL(url).pathname.split("/");
		const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Body) : {};
		try {
			const result = await this.route(
				`${init?.method} ${resource}`,
				decodeURIComponent(id ?? ""),
				body,
			);
			return result === undefined || typeof result === "string"
				? new Response(null, { status: 204 })
				: FakeTodoServer.json(result);
		} catch (error) {
			return FakeTodoServer.json({ error: (error as Error).message }, 404);
		}
	};

	private async route(route: string, id: string, body: Body): Promise<unknown> {
		const { tasks, lists, groups, viewSettings } = this.data;
		switch (route) {
			case "GET tasks":
				return { tasks: await tasks.all() };
			case "POST tasks":
				return tasks.create({ createdAt: "x", ...body } as never);
			case "PATCH tasks":
				return tasks.update(id, body);
			case "DELETE tasks":
				return tasks.delete(id);
			case "GET lists":
				return { lists: await lists.all() };
			case "POST lists":
				return lists.create({ createdAt: "x", ...body } as never);
			case "PATCH lists":
				return this.patchList(id, body);
			case "DELETE lists":
				return lists.delete(id);
			case "GET groups":
				return { groups: await groups.all() };
			case "POST groups":
				return groups.create({ createdAt: "x", ...body } as never);
			case "PATCH groups":
				return groups.rename(id, body.name as string);
			case "DELETE groups":
				return groups.delete(id);
			case "GET view-settings":
				return { settings: await viewSettings.all() };
			case "PUT view-settings":
				return viewSettings.put({ id, ...body } as never);
			default:
				throw new Error(`No route for ${route}`);
		}
	}

	private async patchList(id: string, changes: Partial<TodoListData>): Promise<void> {
		if (changes.providers !== undefined) {
			await this.data.lists.link(id, changes.providers);
		}
		if (changes.name !== undefined) {
			await this.data.lists.rename(id, changes.name);
		}
		if (changes.position !== undefined) {
			await this.data.lists.move(id, changes.position);
		}
		if (changes.groupId !== undefined) {
			await this.data.lists.setGroup(id, changes.groupId);
		}
	}

	private static json(body: unknown, status = 200): Response {
		return new Response(JSON.stringify(body), { status });
	}
}
