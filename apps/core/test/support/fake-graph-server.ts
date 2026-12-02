import type { Fetcher } from "../../src/ports";
import { NotFound, serve } from "./http";

interface Item {
	id: string;
	displayName: string;
	isChecked: boolean;
}

export interface GraphStoredTask {
	id: string;
	title: string;
	status?: string;
	importance?: string;
	createdDateTime?: string;
	dueDateTime?: { dateTime: string } | null;
	body?: { content: string };
	checklistItems?: Item[];
	linkedResources?: { applicationName?: string; externalId?: string }[];
}

interface StoredList {
	id: string;
	displayName: string;
	wellknownListName: string;
	tasks: GraphStoredTask[];
}

export class FakeGraphServer {
	lists: StoredList[] = [
		{ id: "default=", displayName: "Tasks", wellknownListName: "defaultList", tasks: [] },
	];
	private counter = 0;

	readonly fetcher: Fetcher = serve((method, url, body) =>
		this.route(
			method,
			url.pathname
				.split("/")
				.slice(5)
				.map((part) => decodeURIComponent(part)),
			body,
		),
	);

	private route(method: string, path: string[], body: Record<string, unknown>): unknown {
		const [listId, , taskId, , itemId] = path;
		if (listId === undefined) {
			return method === "GET" ? { value: this.lists } : this.addList(body);
		}
		const list = NotFound.unless(this.lists, listId);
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
		const task = NotFound.unless(list.tasks, taskId!);
		if (path.length === 3) {
			if (method === "DELETE") {
				list.tasks = list.tasks.filter((entry) => entry !== task);
				return undefined;
			}
			return Object.assign(task, body);
		}
		const items = (task.checklistItems ??= []);
		if (path.length === 4) {
			if (method === "GET") {
				return { value: items };
			}
			const item = { id: `item-${++this.counter}`, ...(body as Omit<Item, "id">) };
			items.push(item);
			return item;
		}
		const item = NotFound.unless(items, itemId!);
		task.checklistItems = items.filter((entry) => entry !== item);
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

	private addTask(list: StoredList, body: Record<string, unknown>): GraphStoredTask {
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
}
