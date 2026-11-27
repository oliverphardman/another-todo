import type { GroupData } from "../domain/group";
import type { ProviderLinks } from "../domain/provider-links";
import type { TaskChanges, TaskData } from "../domain/task";
import type { TodoListData } from "../domain/todo-list";
import type { ViewSettingsData } from "../domain/view-settings";

export type TaskField = Exclude<keyof TaskChanges, "listId" | "providers">;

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
}

export interface CompleteListRepository extends ListRepository {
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

export interface TodoProvider {
	readonly taskFields: readonly TaskField[];
	readonly tasks: TaskRepository;
	readonly lists: ListRepository;
	identify(): Promise<string>;
}

export interface CompleteTodoProvider extends TodoProvider {
	readonly lists: CompleteListRepository;
	readonly groups: GroupRepository;
	readonly viewSettings: ViewSettingsRepository;
}
