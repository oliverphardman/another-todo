import { ProviderRejectedError } from "../../src/errors";
import type {
	ListRepository,
	NewRemoteTask,
	RemoteList,
	RemoteTask,
	TaskField,
	TaskRepository,
	TodoProvider,
} from "../../src/todo-provider";
import { newTask } from "./fakes";

export class InMemoryProvider implements TodoProvider {
	taskFields: readonly TaskField[] = [
		"title",
		"completed",
		"importance",
		"dueDay",
		"note",
		"steps",
	];
	hidesOldCompletedTasks = false;
	account = "account-1";
	storedLists: RemoteList[] = [];
	storedTasks: RemoteTask[] = [];
	calls: string[] = [];
	failure: Error | null = null;
	private counter = 0;

	readonly lists: ListRepository = {
		all: async () => {
			this.guard("lists.all");
			return this.storedLists.map((list) => ({ ...list }));
		},
		create: async (name) => {
			this.guard(`lists.create:${name}`);
			return this.addList(name).id;
		},
		rename: async (id, name) => {
			this.guard(`lists.rename:${id}:${name}`);
			this.known(this.storedLists, id);
			this.editList(id, { name });
		},
		delete: async (id) => {
			this.guard(`lists.delete:${id}`);
			this.known(this.storedLists, id);
			this.removeList(id);
		},
	};

	readonly tasks: TaskRepository = {
		all: async () => {
			this.guard("tasks.all");
			return this.storedTasks.map((task) => ({ ...task }));
		},
		create: async (task) => {
			this.guard(`tasks.create:${task.title}`);
			return this.addTask(this.stored(task)).id;
		},
		update: async (id, changes) => {
			this.guard(`tasks.update:${id}`);
			this.known(this.storedTasks, id);
			this.editTask(id, changes);
		},
		delete: async (id) => {
			this.guard(`tasks.delete:${id}`);
			this.known(this.storedTasks, id);
			this.removeTask(id);
		},
	};

	async identify(): Promise<string> {
		this.guard("identify");
		return this.account;
	}

	addList(name: string): RemoteList {
		const list = { id: `remote-list-${++this.counter}`, name };
		this.storedLists.push(list);
		return list;
	}

	editList(id: string, changes: Partial<RemoteList>): void {
		this.storedLists = this.storedLists.map((list) =>
			list.id === id ? { ...list, ...changes } : list,
		);
	}

	removeList(id: string): void {
		this.storedLists = this.storedLists.filter((list) => list.id !== id);
		this.storedTasks = this.storedTasks.filter((task) => task.listId !== id);
	}

	addTask(changes: Partial<NewRemoteTask> = {}): RemoteTask {
		const task = {
			...newTask({ title: "Remote", ...changes }),
			id: `remote-task-${++this.counter}`,
			createdAt: "",
		};
		this.storedTasks.push(task);
		return task;
	}

	editTask(id: string, changes: Partial<RemoteTask>): void {
		this.storedTasks = this.storedTasks.map((task) =>
			task.id === id ? { ...task, ...changes } : task,
		);
	}

	removeTask(id: string): void {
		this.storedTasks = this.storedTasks.filter((task) => task.id !== id);
	}

	task(id: string): RemoteTask {
		return this.storedTasks.find((task) => task.id === id)!;
	}

	writes(): string[] {
		return this.calls.filter((call) => /\.(create|update|delete|rename)/.test(call));
	}

	private stored(task: NewRemoteTask): NewRemoteTask {
		const blank = newTask();
		return {
			...newTask({ listId: task.listId, title: task.title }),
			...Object.fromEntries(this.taskFields.map((field) => [field, task[field] ?? blank[field]])),
			...(task.origin !== undefined && { origin: task.origin }),
		};
	}

	private known(entries: readonly { id: string }[], id: string): void {
		if (!entries.some((entry) => entry.id === id)) {
			throw new ProviderRejectedError(`${id} does not exist`);
		}
	}

	private guard(call: string): void {
		this.calls.push(call);
		if (this.failure !== null) {
			throw this.failure;
		}
	}
}
