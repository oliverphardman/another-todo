import type { AuthorizedHttp } from "../../api/authorized-http";
import type { CompleteTodoProvider } from "../todo-provider";
import { AnotherToDoClient } from "./another-todo-client";
import { AnotherToDoGroupRepository } from "./another-todo-group-repository";
import { AnotherToDoListRepository } from "./another-todo-list-repository";
import { AnotherToDoTaskRepository } from "./another-todo-task-repository";
import { AnotherToDoViewSettingsRepository } from "./another-todo-view-settings-repository";
import { AnotherToDoLinks } from "./another-todo-links";

export class AnotherToDoProvider implements CompleteTodoProvider {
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
}
