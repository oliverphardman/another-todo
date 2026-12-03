import type { Clock } from "../../ports";
import { ProviderIds } from "../../provider-ids";
import type { TaskField, TodoProvider } from "../../todo-provider";
import type { TodoistClient } from "./todoist-client";
import { TodoistListRepository } from "./todoist-list-repository";
import { TodoistTaskRepository } from "./todoist-task-repository";

export const TODOIST_TASK_FIELDS: readonly TaskField[] = [
	"title",
	"completed",
	"importance",
	"dueDay",
	"note",
	"steps",
];

export class TodoistProvider implements TodoProvider {
	readonly taskFields = TODOIST_TASK_FIELDS;
	readonly hidesOldCompletedTasks = true;
	readonly lists: TodoistListRepository;
	readonly tasks: TodoistTaskRepository;

	constructor(
		private readonly client: TodoistClient,
		clock: Clock,
	) {
		this.lists = new TodoistListRepository(client);
		this.tasks = new TodoistTaskRepository(client, this.lists, clock);
	}

	async identify(): Promise<string> {
		return ProviderIds.derive("todoist", (await this.user()).id);
	}

	async address(): Promise<string | null> {
		return (await this.user()).email ?? null;
	}

	private user(): Promise<{ readonly id: string; readonly email?: string | null }> {
		return this.client.send("GET", "/user");
	}
}
