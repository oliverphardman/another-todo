import type { Fetcher } from "../../src/ports";
import { NotFound, serve } from "./http";

export interface TodoistStoredTask {
	id: string;
	project_id: string;
	parent_id?: string | null;
	content: string;
	description?: string;
	priority?: number;
	due?: { date: string } | null;
	checked?: boolean;
	added_at?: string;
	child_order?: number;
}

interface Project {
	id: string;
	name: string;
	inbox_project?: boolean;
}

export class FakeTodoistServer {
	userId = "user-1";
	email: string | undefined;
	projects: Project[] = [{ id: "inbox", name: "Inbox", inbox_project: true }];
	tasks: TodoistStoredTask[] = [];
	completedWindow: { since: string; until: string } | null = null;
	pageSize = 200;
	private counter = 0;

	readonly fetcher: Fetcher = serve((method, url, body) =>
		this.route(method, url.pathname.split("/").slice(3).map(decodeURIComponent), url, body),
	);

	private route(
		method: string,
		[kind, id, action]: string[],
		url: URL,
		body: Record<string, unknown>,
	): unknown {
		if (kind === "user") {
			return { id: this.userId, email: this.email };
		}
		if (kind === "projects") {
			return this.routeProjects(method, id, url, body);
		}
		if (id === "completed") {
			this.completedWindow = {
				since: url.searchParams.get("since")!,
				until: url.searchParams.get("until")!,
			};
			const { results, next_cursor } = this.page(
				this.tasks.filter((task) => task.checked),
				url,
			);
			return { items: results, next_cursor };
		}
		if (id === undefined) {
			return method === "GET"
				? this.page(
						this.tasks.filter((task) => !task.checked),
						url,
					)
				: this.addTask(body);
		}
		const task = NotFound.unless(this.tasks, id);
		if (action !== undefined) {
			task.checked = action === "close";
			return undefined;
		}
		if (method === "DELETE") {
			this.tasks = this.tasks.filter((entry) => entry.id !== id && entry.parent_id !== id);
			return undefined;
		}
		if (method === "GET") {
			return task;
		}
		const { due_date, due_string, ...rest } = body;
		Object.assign(task, rest);
		if (due_date !== undefined) {
			task.due = { date: due_date as string };
		}
		if (due_string === "no date") {
			task.due = null;
		}
		return task;
	}

	private routeProjects(
		method: string,
		id: string | undefined,
		url: URL,
		body: Record<string, unknown>,
	): unknown {
		if (id === undefined) {
			if (method === "GET") {
				return this.page(this.projects, url);
			}
			const project = { id: `project-${++this.counter}`, name: body.name as string };
			this.projects.push(project);
			return project;
		}
		const project = NotFound.unless(this.projects, id);
		if (method === "DELETE") {
			this.projects = this.projects.filter((entry) => entry !== project);
			this.tasks = this.tasks.filter((task) => task.project_id !== id);
			return undefined;
		}
		return Object.assign(project, body);
	}

	private addTask(body: Record<string, unknown>): TodoistStoredTask {
		const { due_date, ...rest } = body;
		const task: TodoistStoredTask = {
			id: `task-${++this.counter}`,
			priority: 1,
			description: "",
			checked: false,
			added_at: "2026-11-19T10:00:00Z",
			child_order: this.counter,
			...(rest as { content: string; project_id: string }),
			due: due_date === undefined ? null : { date: due_date as string },
		};
		this.tasks.push(task);
		return task;
	}

	private page<T>(entries: T[], url: URL): { results: T[]; next_cursor: string | null } {
		const start = Number(url.searchParams.get("cursor") ?? 0);
		const end = start + this.pageSize;
		return {
			results: entries.slice(start, end),
			next_cursor: end < entries.length ? String(end) : null,
		};
	}
}
