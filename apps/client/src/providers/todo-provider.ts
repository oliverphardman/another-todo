import type { GroupData } from "../domain/group";
import type { TaskChanges, TaskData } from "../domain/task";
import type { TodoListData } from "../domain/todo-list";
import type { ViewSettingsData } from "../domain/view-settings";

export interface TaskRepository {
	all(): Promise<TaskData[]>;
	create(task: TaskData): Promise<void>;
	update(id: string, changes: TaskChanges): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface ListRepository {
	all(): Promise<TodoListData[]>;
	create(list: TodoListData): Promise<void>;
	rename(id: string, name: string): Promise<void>;
	move(id: string, position: number): Promise<void>;
	setGroup(id: string, groupId: string | null): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface GroupRepository {
	all(): Promise<GroupData[]>;
	create(group: GroupData): Promise<void>;
	rename(id: string, name: string): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface ViewSettingsRepository {
	all(): Promise<ViewSettingsData[]>;
	put(settings: ViewSettingsData): Promise<void>;
}

export interface TodoProvider {
	readonly tasks: TaskRepository;
	readonly lists: ListRepository;
	readonly groups: GroupRepository;
	readonly viewSettings: ViewSettingsRepository;
}
