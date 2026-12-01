import type { TaskChanges, TaskData } from "../../domain/task";
import type { components } from "../../generated/api";
import type { TaskRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";
import type { AnotherToDoLinks } from "./another-todo-links";

export class AnotherToDoTaskRepository implements TaskRepository {
	constructor(
		private readonly client: AnotherToDoClient,
		private readonly links: AnotherToDoLinks,
	) {}

	async all(): Promise<TaskData[]> {
		const body = await this.client.request<components["schemas"]["TaskList"]>("GET", "/tasks");
		return body.tasks.map((task) => this.links.incoming(task));
	}

	async create(task: TaskData): Promise<string> {
		const providers = this.links.outgoing(task.providers);
		await this.client.request("POST", "/tasks", {
			id: task.id,
			title: task.title,
			completed: task.completed,
			importance: task.importance,
			listId: task.listId,
			myDay: task.myDay,
			myDayDismissed: task.myDayDismissed,
			position: task.position ?? null,
			steps: task.steps,
			note: task.note,
			dueDate: task.dueDate,
			remindAt: task.remindAt ?? null,
			...(task.repeat && { repeat: task.repeat }),
			...(providers && { providers }),
		});
		return task.id;
	}

	async update(id: string, changes: TaskChanges): Promise<void> {
		const { providers: linked, ...content } = changes;
		const providers = this.links.outgoing(linked);
		if (providers === undefined && linked !== undefined && Object.keys(content).length === 0) {
			return;
		}
		await this.client.request("PATCH", AnotherToDoTaskRepository.path(id), {
			...content,
			...(providers && { providers }),
		});
	}

	async delete(id: string): Promise<void> {
		await this.client.request("DELETE", AnotherToDoTaskRepository.path(id));
	}

	private static path(id: string): string {
		return `/tasks/${encodeURIComponent(id)}`;
	}
}
