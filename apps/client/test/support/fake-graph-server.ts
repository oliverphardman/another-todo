import type { GraphFetcher } from "../../src/providers/microsoft/graph-client";

interface Item {
	id: string;
	displayName: string;
	isChecked: boolean;
}

interface StoredTask {
	id: string;
	title: string;
	status: string;
	importance: string;
	createdDateTime: string;
	dueDateTime: { dateTime: string } | null;
	body: { content: string };
	checklistItems: Item[];
}

interface StoredList {
	id: string;
	displayName: string;
	wellknownListName: string;
	tasks: StoredTask[];
}

class NotFound extends Error {}

export class FakeGraphServer {
	lists: StoredList[] = [
		{ id: "default=", displayName: "Tasks", wellknownListName: "defaultList", tasks: [] },
	];
	requests: string[] = [];
	private counter = 0;

	readonly fetcher: GraphFetcher = async (url, init) => {
		const method = init?.method ?? "GET";
		this.requests.push(`${method} ${url}`);
		const path = new URL(url).pathname
			.split("/")
			.slice(5)
			.map((part) => decodeURIComponent(part));
		const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
		try {
			const result = this.route(method, path, body);
			return result === undefined
				? new Response(null, { status: 204 })
				: new Response(JSON.stringify(result), { status: 200 });
		} catch (error) {
			if (error instanceof NotFound) {
				return new Response("{}", { status: 404 });
			}
			throw error;
		}
	};

	private route(method: string, path: string[], body: Record<string, unknown>): unknown {
		const [listId, , taskId, , itemId] = path;
		if (listId === undefined) {
			return method === "GET" ? { value: this.lists } : this.addList(body);
		}
		const list = FakeGraphServer.find(this.lists, listId);
		if (path.length === 1) {
			if (method === "DELETE") {
				this.lists = this.lists.filter((entry) => entry !== list);
				return undefined;
			}
			return Object.assign(list, body);
		}
		if (path.length === 2) {
			return method === "GET" ? { value: list.tasks } : this.addTask(list, body);
		}
		const task = FakeGraphServer.find(list.tasks, taskId!);
		if (path.length === 3) {
			if (method === "DELETE") {
				list.tasks = list.tasks.filter((entry) => entry !== task);
				return undefined;
			}
			return Object.assign(task, body);
		}
		if (path.length === 4) {
			if (method === "GET") {
				return { value: task.checklistItems };
			}
			const item = { id: `item-${++this.counter}`, ...(body as Omit<Item, "id">) };
			task.checklistItems.push(item);
			return item;
		}
		const item = FakeGraphServer.find(task.checklistItems, itemId!);
		task.checklistItems = task.checklistItems.filter((entry) => entry !== item);
		return undefined;
	}

	private addList(body: Record<string, unknown>): StoredList {
		const list = {
			id: `list-${++this.counter}`,
			displayName: body.displayName as string,
			wellknownListName: "none",
			tasks: [],
		};
		this.lists.push(list);
		return list;
	}

	private addTask(list: StoredList, body: Record<string, unknown>): StoredTask {
		const task = {
			id: `task-${++this.counter}`,
			status: "notStarted",
			importance: "normal",
			createdDateTime: "2026-11-19T10:00:00Z",
			dueDateTime: null,
			body: { content: "" },
			checklistItems: [],
			...(body as { title: string }),
		};
		list.tasks.push(task);
		return task;
	}

	private static find<T extends { id: string }>(entries: T[], id: string): T {
		const found = entries.find((entry) => entry.id === id);
		if (found === undefined) {
			throw new NotFound();
		}
		return found;
	}
}
