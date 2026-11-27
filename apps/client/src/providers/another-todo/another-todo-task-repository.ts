import type { TaskChanges, TaskData } from "../../domain/task";
import type { components } from "../../generated/api";
import type { TaskRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";

export class AnotherToDoTaskRepository implements TaskRepository {
	constructor(private readonly client: AnotherToDoClient) {}

	async all(): Promise<TaskData[]> {
		const body = await this.client.request<components["schemas"]["TaskList"]>("GET", "/tasks");
		return body.tasks.map((task) => ({ ...task }));
	}

	async create(task: TaskData): Promise<void> {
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
		});
	}

	async update(id: string, changes: TaskChanges): Promise<void> {
		await this.client.request("PATCH", AnotherToDoTaskRepository.path(id), changes);
	}

	async delete(id: string): Promise<void> {
		await this.client.request("DELETE", AnotherToDoTaskRepository.path(id));
	}

	private static path(id: string): string {
		return `/tasks/${encodeURIComponent(id)}`;
	}
}
