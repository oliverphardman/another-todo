import {
	ForbiddenError,
	Names,
	NotFoundError,
	ValidationError,
	type Clock,
	type IdGenerator,
	type NewTaskFields,
	type TaskBackend,
	type TaskFields,
} from "@atd/core";
import { Task, type TaskData } from "../domain/task";
import type { TodoList, TodoListData } from "../domain/todo-list";
import type { TodoStore } from "../state/todo-store";

type TaskView = Omit<TaskData, "providers">;
type ListView = Omit<TodoListData, "providers">;

export class StoreTaskBackend implements TaskBackend {
	constructor(
		private readonly store: TodoStore,
		private readonly ids: IdGenerator,
		private readonly clock: Clock,
	) {}

	async listTasks(listId?: string): Promise<TaskView[]> {
		return this.store
			.get()
			.tasks.filter((task) => listId === undefined || task.listId === listId)
			.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
			.map((task) => StoreTaskBackend.taskView(task));
	}

	async getTask(id: string): Promise<TaskView> {
		return StoreTaskBackend.taskView(this.task(id));
	}

	async createTask(fields: NewTaskFields): Promise<TaskView> {
		const title = Names.task(fields.title);
		const listId = fields.listId ?? null;
		if (listId !== null) {
			this.targetList(listId);
		}
		const task = Task.create(this.ids.next(), title, this.clock.now().toISOString()).with({
			...fields,
			title,
		});
		this.store.importTask(task);
		this.store.rollRepeats();
		return this.getTask(task.id);
	}

	async updateTask(id: string, fields: TaskFields): Promise<TaskView> {
		const task = this.task(id);
		const title = fields.title === undefined ? undefined : Names.task(fields.title);
		if (fields.listId !== undefined && fields.listId !== task.listId) {
			this.requireMovable(task.listId, fields.listId);
		}
		if (Object.keys(fields).length > 0) {
			this.store.updateTask(id, { ...fields, ...(title !== undefined && { title }) });
		}
		return this.getTask(id);
	}

	async deleteTask(id: string): Promise<void> {
		this.task(id);
		this.store.deleteTask(id);
	}

	async listLists(): Promise<ListView[]> {
		return this.store.orderedLists().map((list) => StoreTaskBackend.listView(list));
	}

	async createList(name: string): Promise<ListView> {
		return StoreTaskBackend.listView(this.list(this.store.createList(Names.list(name))!));
	}

	async renameList(id: string, name: string): Promise<ListView> {
		if (!this.list(id).owned) {
			throw new ForbiddenError("Only the owner can change a shared list");
		}
		this.store.renameList(id, Names.list(name));
		return StoreTaskBackend.listView(this.list(id));
	}

	async deleteList(id: string): Promise<void> {
		this.list(id);
		this.store.deleteList(id);
	}

	private requireMovable(from: string | null, to: string | null): void {
		const source = from === null ? null : this.list(from);
		const target = to === null ? null : this.targetList(to);
		if (source?.owned === false || target?.owned === false) {
			throw new ValidationError("A task cannot move between lists with different owners");
		}
	}

	private task(id: string): Task {
		const task = this.store.get().tasks.find((candidate) => candidate.id === id);
		if (task === undefined) {
			throw new NotFoundError(`Task ${id} not found`);
		}
		return task;
	}

	private list(id: string): TodoList {
		const list = this.store.get().lists.find((candidate) => candidate.id === id);
		if (list === undefined) {
			throw new NotFoundError(`List ${id} not found`);
		}
		return list;
	}

	private targetList(id: string): TodoList {
		const list = this.store.get().lists.find((candidate) => candidate.id === id);
		if (list === undefined) {
			throw new ValidationError(`List ${id} does not exist`);
		}
		return list;
	}

	private static taskView({ data }: Task): TaskView {
		const { providers: _providers, ...view } = data;
		return view;
	}

	private static listView({ data }: TodoList): ListView {
		const { providers: _providers, ...view } = data;
		return view;
	}
}
