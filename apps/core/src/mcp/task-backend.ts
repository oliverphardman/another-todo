import type { TaskFields } from "../tasks/task-fields";

export type NewTaskFields = TaskFields & { readonly title: string };

export interface TaskBackend {
	listTasks(listId?: string): Promise<readonly object[]>;
	getTask(id: string): Promise<object>;
	createTask(fields: NewTaskFields): Promise<object>;
	updateTask(id: string, fields: TaskFields): Promise<object>;
	deleteTask(id: string): Promise<void>;
	listLists(): Promise<readonly object[]>;
	createList(name: string): Promise<object>;
	renameList(id: string, name: string): Promise<object>;
	deleteList(id: string): Promise<void>;
}
