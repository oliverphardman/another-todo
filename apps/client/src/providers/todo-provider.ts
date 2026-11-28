import type { GroupData } from "../domain/group";
import type { ProviderLinks } from "@atd/core";
import type { TaskChanges, TaskData } from "../domain/task";
import type { TodoListData } from "../domain/todo-list";
import type { ViewSettingsData } from "../domain/view-settings";

export interface TaskRepository {
	all(): Promise<TaskData[]>;
	create(task: TaskData): Promise<string>;
	update(id: string, changes: TaskChanges): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface ListRepository {
	all(): Promise<TodoListData[]>;
	create(list: TodoListData): Promise<string>;
	rename(id: string, name: string): Promise<void>;
	delete(id: string): Promise<void>;
	move(id: string, position: number): Promise<void>;
	setGroup(id: string, groupId: string | null): Promise<void>;
	link(id: string, providers: ProviderLinks): Promise<void>;
}

export interface GroupRepository {
	all(): Promise<GroupData[]>;
	create(group: GroupData): Promise<string>;
	rename(id: string, name: string): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface ViewSettingsRepository {
	all(): Promise<ViewSettingsData[]>;
	put(settings: ViewSettingsData): Promise<void>;
}

export interface CompleteTodoProvider {
	readonly tasks: TaskRepository;
	readonly lists: ListRepository;
	readonly groups: GroupRepository;
	readonly viewSettings: ViewSettingsRepository;
	prepare?(): Promise<void>;
}
