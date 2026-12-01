import { ProviderIds } from "../../provider-ids";
import type { TaskField, TodoProvider } from "../../todo-provider";
import type { GraphClient } from "./graph-client";
import { MicrosoftListRepository } from "./microsoft-list-repository";
import { MicrosoftTaskRepository } from "./microsoft-task-repository";

export const MICROSOFT_TASK_FIELDS: readonly TaskField[] = [
	"title",
	"completed",
	"importance",
	"dueDay",
	"note",
	"steps",
];

export class MicrosoftTodoProvider implements TodoProvider {
	readonly taskFields = MICROSOFT_TASK_FIELDS;
	readonly hidesOldCompletedTasks = false;
	readonly lists: MicrosoftListRepository;
	readonly tasks: MicrosoftTaskRepository;

	constructor(client: GraphClient) {
		this.lists = new MicrosoftListRepository(client);
		this.tasks = new MicrosoftTaskRepository(client, this.lists);
	}

	async identify(): Promise<string> {
		return ProviderIds.derive("microsoft", await this.lists.refreshedDefaultId());
	}
}
