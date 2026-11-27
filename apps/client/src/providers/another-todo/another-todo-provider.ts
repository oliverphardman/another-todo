import type { AuthorizedHttp } from "../../api/authorized-http";
import type { TodoProvider } from "../todo-provider";
import { AnotherToDoClient } from "./another-todo-client";
import { AnotherToDoGroupRepository } from "./another-todo-group-repository";
import { AnotherToDoListRepository } from "./another-todo-list-repository";
import { AnotherToDoTaskRepository } from "./another-todo-task-repository";
import { AnotherToDoViewSettingsRepository } from "./another-todo-view-settings-repository";

export class AnotherToDoProvider implements TodoProvider {
	readonly tasks: AnotherToDoTaskRepository;
	readonly lists: AnotherToDoListRepository;
	readonly groups: AnotherToDoGroupRepository;
	readonly viewSettings: AnotherToDoViewSettingsRepository;

	constructor(http: AuthorizedHttp) {
		const client = new AnotherToDoClient(http);
		this.tasks = new AnotherToDoTaskRepository(client);
		this.lists = new AnotherToDoListRepository(client);
		this.groups = new AnotherToDoGroupRepository(client);
		this.viewSettings = new AnotherToDoViewSettingsRepository(client);
	}
}
