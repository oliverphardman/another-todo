import type { Fetcher } from "../../src/ports";
import { NotFound, serve } from "./http";

export interface GoogleStoredTask {
	id: string;
	title?: string;
	notes?: string;
	status?: string;
	due?: string | null;
	updated?: string;
	parent?: string;
	position?: string;
	deleted?: boolean;
}

interface StoredList {
	id: string;
	title: string;
	tasks: GoogleStoredTask[];
}

export class FakeGoogleServer {
	lists: StoredList[] = [{ id: "primary", title: "My Tasks", tasks: [] }];
	pageSize = 100;
	private counter = 0;

	readonly fetcher: Fetcher = serve((method, url, body) =>
		this.route(method, url.pathname.split("/").slice(3).map(decodeURIComponent), url, body),
	);

	private route(method: string, path: string[], url: URL, body: Record<string, unknown>): unknown {
		if (path[0] === "users") {
			return this.routeLists(method, path[3], url, body);
		}
		const [, listId, , taskId] = path;
		const list = this.list(listId!);
		if (taskId === undefined) {
			if (method === "GET") {
				return this.page(list.tasks, url);
			}
			const position = String(++this.counter).padStart(20, "0");
			const parent = url.searchParams.get("parent");
			const task = {
				id: `task-${this.counter}`,
				status: "needsAction",
				updated: "2026-11-19T10:00:00Z",
				position,
				...(parent !== null && { parent }),
				...(body as object),
			};
			list.tasks.push(task);
			return task;
		}
		const task = NotFound.unless(list.tasks, taskId);
		if (method === "DELETE") {
			list.tasks = list.tasks.filter((entry) => entry !== task);
			return undefined;
		}
		return Object.assign(task, body);
	}

	private routeLists(
		method: string,
		id: string | undefined,
		url: URL,
		body: Record<string, unknown>,
	): unknown {
		if (id === undefined) {
			if (method === "GET") {
				return this.page(
					this.lists.map(({ id: listId, title }) => ({ id: listId, title })),
					url,
				);
			}
			const list = { id: `list-${++this.counter}`, title: body.title as string, tasks: [] };
			this.lists.push(list);
			return list;
		}
		const list = this.list(id);
		if (method === "DELETE") {
			this.lists = this.lists.filter((entry) => entry !== list);
			return undefined;
		}
		return Object.assign(list, body);
	}

	private list(id: string): StoredList {
		return id === "@default" ? this.lists[0]! : NotFound.unless(this.lists, id);
	}

	private page<T>(entries: T[], url: URL): { items: T[]; nextPageToken?: string } {
		const start = Number(url.searchParams.get("pageToken") ?? 0);
		const end = start + this.pageSize;
		return {
			items: entries.slice(start, end),
			...(end < entries.length && { nextPageToken: String(end) }),
		};
	}
}
