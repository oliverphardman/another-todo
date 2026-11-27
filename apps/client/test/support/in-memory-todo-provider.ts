import type { GroupData } from "../../src/domain/group";
import { Task, type TaskData } from "../../src/domain/task";
import { TodoList, type TodoListData } from "../../src/domain/todo-list";
import type { ViewSettingsData } from "../../src/domain/view-settings";
import { ProviderRejectedError } from "../../src/providers/errors";
import type {
	CompleteListRepository,
	CompleteTodoProvider,
	GroupRepository,
	TaskField,
	TaskRepository,
	ViewSettingsRepository,
} from "../../src/providers/todo-provider";

interface Identified {
	readonly id: string;
}

export class InMemoryTodoProvider implements CompleteTodoProvider {
	readonly taskFields: readonly TaskField[] = ["title", "completed"];
	storedTasks: TaskData[] = [];
	storedLists: TodoListData[] = [];
	storedGroups: GroupData[] = [];
	storedSettings: ViewSettingsData[] = [];
	calls: string[] = [];
	failure: Error | null = null;
	failOnce = new Map<string, Error>();

	readonly tasks: TaskRepository = {
		all: async () => {
			this.guard("tasks.all");
			return this.storedTasks.map((task) => ({ ...task }));
		},
		create: async (task) => {
			this.guard(`tasks.create:${task.id}`);
			this.storedTasks = InMemoryTodoProvider.added(this.storedTasks, task);
			return task.id;
		},
		update: async (id, changes) => {
			this.guard(`tasks.update:${id}`);
			this.storedTasks = InMemoryTodoProvider.changed(
				this.storedTasks,
				id,
				(task) => new Task(task).with(changes).data,
			);
		},
		delete: async (id) => {
			this.guard(`tasks.delete:${id}`);
			this.storedTasks = InMemoryTodoProvider.removed(this.storedTasks, id);
		},
	};

	readonly lists: CompleteListRepository = {
		all: async () => {
			this.guard("lists.all");
			return this.storedLists.map((list) => ({ ...list }));
		},
		create: async (list) => {
			this.guard(`lists.create:${list.id}`);
			this.storedLists = InMemoryTodoProvider.added(this.storedLists, list);
			return list.id;
		},
		rename: async (id, name) => {
			this.guard(`lists.rename:${id}`);
			this.changeList(id, { name });
		},
		move: async (id, position) => {
			this.guard(`lists.move:${id}`);
			this.changeList(id, { position });
		},
		setGroup: async (id, groupId) => {
			this.guard(`lists.setGroup:${id}`);
			this.changeList(id, { groupId });
		},
		link: async (id, providers) => {
			this.guard(`lists.link:${id}`);
			this.storedLists = InMemoryTodoProvider.changed(
				this.storedLists,
				id,
				(list) => new TodoList(list).link(providers).data,
			);
		},
		delete: async (id) => {
			this.guard(`lists.delete:${id}`);
			this.storedLists = InMemoryTodoProvider.removed(this.storedLists, id);
			this.storedTasks = this.storedTasks.filter((task) => task.listId !== id);
		},
	};

	readonly groups: GroupRepository = {
		all: async () => {
			this.guard("groups.all");
			return this.storedGroups.map((group) => ({ ...group }));
		},
		create: async (group) => {
			this.guard(`groups.create:${group.id}`);
			this.storedGroups = InMemoryTodoProvider.added(this.storedGroups, group);
			return group.id;
		},
		rename: async (id, name) => {
			this.guard(`groups.rename:${id}`);
			this.storedGroups = InMemoryTodoProvider.changed(this.storedGroups, id, (group) => ({
				...group,
				name,
			}));
		},
		delete: async (id) => {
			this.guard(`groups.delete:${id}`);
			this.storedGroups = InMemoryTodoProvider.removed(this.storedGroups, id);
			this.storedLists = this.storedLists.map((list) =>
				list.groupId === id ? { ...list, groupId: null } : list,
			);
		},
	};

	readonly viewSettings: ViewSettingsRepository = {
		all: async () => {
			this.guard("viewSettings.all");
			return this.storedSettings.map((entry) => ({ ...entry }));
		},
		put: async (settings) => {
			this.guard(`viewSettings.put:${settings.id}`);
			this.storedSettings = [
				...this.storedSettings.filter((entry) => entry.id !== settings.id),
				{ ...settings },
			];
		},
	};

	async identify(): Promise<string> {
		return "in-memory";
	}

	private changeList(id: string, changes: Partial<TodoListData>): void {
		this.storedLists = InMemoryTodoProvider.changed(this.storedLists, id, (list) => ({
			...list,
			...changes,
		}));
	}

	private guard(call: string): void {
		this.calls.push(call);
		const once = this.failOnce.get(call);
		if (once !== undefined) {
			this.failOnce.delete(call);
			throw once;
		}
		if (this.failure !== null) {
			throw this.failure;
		}
	}

	private static added<T extends Identified>(entities: T[], entity: T): T[] {
		return entities.some((existing) => existing.id === entity.id)
			? entities
			: [...entities, { ...entity }];
	}

	private static changed<T extends Identified>(
		entities: T[],
		id: string,
		change: (entity: T) => T,
	): T[] {
		InMemoryTodoProvider.require(entities, id);
		return entities.map((entity) => (entity.id === id ? change(entity) : entity));
	}

	private static removed<T extends Identified>(entities: T[], id: string): T[] {
		InMemoryTodoProvider.require(entities, id);
		return entities.filter((entity) => entity.id !== id);
	}

	private static require(entities: readonly Identified[], id: string): void {
		if (!entities.some((entity) => entity.id === id)) {
			throw new ProviderRejectedError(`${id} not found`);
		}
	}
}
