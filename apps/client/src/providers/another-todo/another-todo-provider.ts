import type { AuthorizedHttp } from "../../api/authorized-http";
import type { CompleteTodoProvider, TaskField } from "../todo-provider";
import { AnotherToDoClient } from "./another-todo-client";
import { AnotherToDoGroupRepository } from "./another-todo-group-repository";
import { AnotherToDoListRepository } from "./another-todo-list-repository";
import { AnotherToDoTaskRepository } from "./another-todo-task-repository";
import { AnotherToDoViewSettingsRepository } from "./another-todo-view-settings-repository";
import { ANOTHER_TODO_PROVIDER_ID, AnotherToDoLinks } from "./another-todo-links";

const TASK_FIELDS: readonly TaskField[] = [
	"title",
	"completed",
	"importance",
	"myDay",
	"myDayDismissed",
	"steps",
	"note",
	"position",
	"dueDate",
	"remindAt",
	"repeat",
];

export class AnotherToDoProvider implements CompleteTodoProvider {
	readonly taskFields = TASK_FIELDS;
	readonly tasks: AnotherToDoTaskRepository;
	readonly lists: AnotherToDoListRepository;
	readonly groups: AnotherToDoGroupRepository;
	readonly viewSettings: AnotherToDoViewSettingsRepository;

	constructor(http: AuthorizedHttp, storesLinks: boolean) {
		const client = new AnotherToDoClient(http);
		const links = new AnotherToDoLinks(storesLinks);
		this.tasks = new AnotherToDoTaskRepository(client, links);
		this.lists = new AnotherToDoListRepository(client, links);
		this.groups = new AnotherToDoGroupRepository(client, links);
		this.viewSettings = new AnotherToDoViewSettingsRepository(client);
	}

	async identify(): Promise<string> {
		return ANOTHER_TODO_PROVIDER_ID;
	}
}
