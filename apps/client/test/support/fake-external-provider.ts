import { Task, type TaskData } from "../../src/domain/task";
import type { TodoListData } from "../../src/domain/todo-list";
import type {
	ListRepository,
	TaskRepository,
	TodoProvider,
} from "../../src/providers/todo-provider";
import { MICROSOFT_TASK_FIELDS } from "../../src/providers/microsoft/microsoft-todo-provider";
import { taskData } from "./fakes";

export class FakeExternalProvider implements TodoProvider {
	readonly taskFields = MICROSOFT_TASK_FIELDS;
	account = "account-1";
	storedLists: TodoListData[] = [];
	storedTasks: TaskData[] = [];
	calls: string[] = [];
	failure: Error | null = null;
	private counter = 0;

	readonly lists: ListRepository = {
		all: async () => {
			this.guard("lists.all");
			return this.storedLists.map((list) => ({ ...list }));
		},
		create: async (list) => {
			this.guard(`lists.create:${list.name}`);
			return this.addList(list.name).id;
		},
		rename: async (id, name) => {
			this.guard(`lists.rename:${id}:${name}`);
			this.editList(id, { name });
		},
		delete: async (id) => {
			this.guard(`lists.delete:${id}`);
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
			return this.addTask(task.listId, {
				title: task.title,
				completed: task.completed,
				importance: task.importance,
				dueDate: task.dueDate,
				note: task.note,
				steps: task.steps,
			}).id;
		},
		update: async (id, changes) => {
			this.guard(`tasks.update:${id}`);
			this.editTask(id, new Task(this.task(id)).with(changes).data);
		},
		delete: async (id) => {
			this.guard(`tasks.delete:${id}`);
			this.removeTask(id);
		},
	};

	async identify(): Promise<string> {
		this.guard("identify");
		return this.account;
	}

	addList(name: string): TodoListData {
		const list = { id: `remote-list-${++this.counter}`, name, createdAt: "" };
		this.storedLists.push(list);
		return list;
	}

	editList(id: string, changes: Partial<TodoListData>): void {
		this.storedLists = this.storedLists.map((list) =>
			list.id === id ? { ...list, ...changes } : list,
		);
	}

	removeList(id: string): void {
		this.storedLists = this.storedLists.filter((list) => list.id !== id);
		this.storedTasks = this.storedTasks.filter((task) => task.listId !== id);
	}

	addTask(listId: string | null, changes: Partial<TaskData> = {}): TaskData {
		const task = taskData({
			title: "Remote",
			...changes,
			id: `remote-task-${++this.counter}`,
			listId,
		});
		this.storedTasks.push(task);
		return task;
	}

	editTask(id: string, changes: Partial<TaskData>): void {
		this.storedTasks = this.storedTasks.map((task) =>
			task.id === id ? { ...task, ...changes } : task,
		);
	}

	removeTask(id: string): void {
		this.storedTasks = this.storedTasks.filter((task) => task.id !== id);
	}

	task(id: string): TaskData {
		return this.storedTasks.find((task) => task.id === id)!;
	}

	writes(): string[] {
		return this.calls.filter((call) => /\.(create|update|delete|rename)/.test(call));
	}

	private guard(call: string): void {
		this.calls.push(call);
		if (this.failure !== null) {
			throw this.failure;
		}
	}
}
