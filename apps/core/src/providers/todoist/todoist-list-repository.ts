import { ProviderUnavailableError } from "../../errors";
import type { ListRepository, RemoteList } from "../../todo-provider";
import type { TodoistClient } from "./todoist-client";

interface TodoistProject {
	readonly id: string;
	readonly name: string;
	readonly inbox_project?: boolean;
}

export class TodoistListRepository implements ListRepository {
	private inbox: string | null = null;

	constructor(private readonly client: TodoistClient) {}

	async all(): Promise<RemoteList[]> {
		return (await this.projects())
			.filter((project) => project.inbox_project !== true)
			.map(({ id, name }) => ({ id, name }));
	}

	async create(name: string): Promise<string> {
		return (await this.client.send<TodoistProject>("POST", "/projects", { name })).id;
	}

	async rename(id: string, name: string): Promise<void> {
		await this.client.send("POST", TodoistListRepository.path(id), { name });
	}

	async delete(id: string): Promise<void> {
		await this.client.send("DELETE", TodoistListRepository.path(id));
	}

	async inboxId(): Promise<string> {
		if (this.inbox === null) {
			await this.projects();
		}
		if (this.inbox === null) {
			throw new ProviderUnavailableError("Todoist returned no inbox");
		}
		return this.inbox;
	}

	private async projects(): Promise<readonly TodoistProject[]> {
		const projects = await this.client.pages<TodoistProject>("/projects");
		this.inbox = projects.find((project) => project.inbox_project === true)?.id ?? null;
		return projects;
	}

	private static path(id: string): string {
		return `/projects/${encodeURIComponent(id)}`;
	}
}
