import { ProviderIds } from "../../provider-ids";
import type { TaskField, TodoProvider } from "../../todo-provider";
import type { GoogleClient } from "./google-client";
import { GoogleListRepository } from "./google-list-repository";
import { GoogleTaskRepository } from "./google-task-repository";

export const GOOGLE_TASK_FIELDS: readonly TaskField[] = [
	"title",
	"completed",
	"dueDay",
	"note",
	"steps",
];

export class GoogleTasksProvider implements TodoProvider {
	readonly taskFields = GOOGLE_TASK_FIELDS;
	readonly hidesOldCompletedTasks = false;
	readonly lists: GoogleListRepository;
	readonly tasks: GoogleTaskRepository;

	constructor(client: GoogleClient) {
		this.lists = new GoogleListRepository(client);
		this.tasks = new GoogleTaskRepository(client, this.lists);
	}

	async identify(): Promise<string> {
		return ProviderIds.derive("google", await this.lists.defaultId());
	}
}
