import type { Fetcher } from "@atd/core";

interface Task {
	id: string;
	project_id: string;
	parent_id?: string | null;
	content: string;
	description?: string;
	priority?: number;
	due?: { date: string } | null;
	checked?: boolean;
}

interface Project {
	id: string;
	name: string;
	inbox_project?: boolean;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

export class FakeTodoistService {
	requests: string[] = [];
	status = 200;
	expiresIn = 3600;
	during: (() => Promise<void>) | null = null;
	private projects: Project[] = [{ id: "inbox", name: "Inbox", inbox_project: true }];
	private tasks: Task[] = [];
	private counter = 0;

	readonly fetcher: Fetcher = async (address, init) => {
		const method = init?.method ?? "GET";
		this.requests.push(`${method} ${address.split("?")[0]}`);
		if (this.status !== 200) {
			return json({}, this.status);
		}
		await this.during?.();
		const url = new URL(address);
		if (url.host === "oauth2.googleapis.com") {
			return json({ access_token: "renewed", expires_in: this.expiresIn });
		}
		if (url.host === "tasks.googleapis.com") {
			return json({ id: "primary", items: [] });
		}
		const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
		const path = url.pathname.split("/").slice(3);
		if (path[0] === "user") {
			const token = new Headers(init?.headers).get("authorization")!.replace("Bearer ", "");
			return json({ id: `user-${token}` });
		}
		return this.route(method, path, body);
	};

	addProject(id: string, name: string): void {
		this.projects.push({ id, name });
	}

	renameProject(id: string, name: string): void {
		this.projects.find((project) => project.id === id)!.name = name;
	}

	removeProject(id: string): void {
		this.projects = this.projects.filter((project) => project.id !== id);
		this.tasks = this.tasks.filter((task) => task.project_id !== id);
	}

	addTask(task: Task): void {
		this.tasks.push({ checked: false, ...task });
	}

	edit(id: string, changes: Partial<Task>): void {
		Object.assign(this.task(id), changes);
	}

	remove(id: string): void {
		this.tasks = this.tasks.filter((task) => task.id !== id && task.parent_id !== id);
	}

	task(id: string): Task {
		return this.tasks.find((task) => task.id === id)!;
	}

	titles(): string[] {
		return this.tasks.map((task) => task.content).sort();
	}

	private route(
		method: string,
		[kind, id, action]: string[],
		body: Partial<Task> & Partial<Project>,
	): Response {
		if (kind === "projects") {
			if (method === "POST") {
				const project = { id: `created-${++this.counter}`, name: (body as Project).name };
				this.projects.push(project);
				return json(project);
			}
			return json({ results: this.projects });
		}
		if (id === "completed") {
			return json({ items: this.tasks.filter((task) => task.checked) });
		}
		if (id === undefined) {
			if (method === "GET") {
				return json({ results: this.tasks.filter((task) => !task.checked) });
			}
			const created = { ...(body as Task), id: `created-${++this.counter}` };
			this.addTask(created);
			return json(created);
		}
		if (action !== undefined) {
			this.edit(id, { checked: action === "close" });
			return json({});
		}
		if (method === "DELETE") {
			this.remove(id);
			return json({});
		}
		if (method === "POST") {
			const { due_date, ...rest } = body as Partial<Task> & { due_date?: string };
			this.edit(id, { ...rest, ...(due_date !== undefined && { due: { date: due_date } }) });
		}
		return json(this.task(id));
	}
}
