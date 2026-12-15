import type { NewTaskFields, TaskBackend, TaskFields } from "@atd/core";
import type { ListService } from "../application/list-service";
import type { TaskService } from "../application/task-service";
import type { Task } from "../domain/task";
import type { TodoList } from "../domain/todo-list";

export class ServiceTaskBackend implements TaskBackend {
	constructor(
		private readonly ownerId: string,
		private readonly tasks: TaskService,
		private readonly lists: ListService,
	) {}

	listTasks(listId?: string): Promise<Task[]> {
		return this.tasks.list(this.ownerId, listId);
	}

	getTask(id: string): Promise<Task> {
		return this.tasks.get(this.ownerId, id);
	}

	createTask(fields: NewTaskFields): Promise<Task> {
		return this.advanced(this.tasks.create(this.ownerId, fields));
	}

	updateTask(id: string, fields: TaskFields): Promise<Task> {
		return this.advanced(this.tasks.update(this.ownerId, id, fields));
	}

	deleteTask(id: string): Promise<void> {
		return this.tasks.delete(this.ownerId, id);
	}

	listLists(): Promise<TodoList[]> {
		return this.lists.list(this.ownerId);
	}

	createList(name: string): Promise<TodoList> {
		return this.lists.create(this.ownerId, { name });
	}

	renameList(id: string, name: string): Promise<TodoList> {
		return this.lists.update(this.ownerId, id, { name });
	}

	deleteList(id: string): Promise<void> {
		return this.lists.delete(this.ownerId, id);
	}

	private async advanced(change: Promise<Task>): Promise<Task> {
		const task = await change;
		return (await this.tasks.advance(task))?.completed ?? task;
	}
}
