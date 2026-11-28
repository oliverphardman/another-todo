import type {
	HubList,
	HubTask,
	MirrorHub,
	NewHubList,
	ProviderLinks,
	RemoteTaskChanges,
} from "@atd/core";
import { DueDay } from "../domain/due-day";
import type { Clock, IdGenerator } from "../domain/ports";
import { Task, type TaskChanges } from "../domain/task";
import type { TodoList } from "../domain/todo-list";
import type { TodoStore } from "../state/todo-store";

export class TodoStoreHub implements MirrorHub {
	constructor(
		private readonly store: TodoStore,
		private readonly ids: IdGenerator,
		private readonly clock: Clock,
	) {}

	async lists(): Promise<readonly HubList[]> {
		return this.store.get().lists.map(TodoStoreHub.toList);
	}

	async tasks(): Promise<readonly HubTask[]> {
		return this.store.get().tasks.map(TodoStoreHub.toTask);
	}

	async list(id: string): Promise<HubList | undefined> {
		const found = this.store.get().lists.find((list) => list.id === id);
		return found && TodoStoreHub.toList(found);
	}

	async task(id: string): Promise<HubTask | undefined> {
		const found = this.find(id);
		return found && TodoStoreHub.toTask(found);
	}

	async createList({ id, name, links }: NewHubList): Promise<void> {
		this.store.importList(id, name, links);
	}

	async renameList(id: string, name: string): Promise<void> {
		this.store.renameList(id, name);
	}

	async linkList(id: string, links: ProviderLinks): Promise<void> {
		this.store.linkList(id, links);
	}

	async deleteList(id: string): Promise<void> {
		this.store.deleteList(id);
	}

	async createTask(task: HubTask): Promise<void> {
		const blank = Task.create(task.id, task.title, this.clock.now().toISOString(), task.listId);
		this.store.importTask(blank.with({ ...this.changes(task, blank), providers: task.links }));
	}

	async updateTask(id: string, changes: RemoteTaskChanges): Promise<void> {
		const current = this.find(id);
		if (current !== undefined) {
			this.store.updateTask(id, this.changes(changes, current));
		}
	}

	async linkTask(id: string, links: ProviderLinks): Promise<void> {
		this.store.linkTask(id, links);
	}

	async deleteTask(id: string): Promise<void> {
		this.store.deleteTask(id);
	}

	private find(id: string): Task | undefined {
		return this.store.get().tasks.find((task) => task.id === id);
	}

	private changes(source: RemoteTaskChanges, target: Task): TaskChanges {
		const { title, completed, importance, note, dueDay, steps } = source;
		return {
			title,
			completed,
			importance,
			note,
			...(dueDay !== undefined && { dueDate: dueDay === null ? null : DueDay.toIso(dueDay) }),
			...(steps !== undefined && {
				steps: steps.map((step, index) => ({
					id: target.steps[index]?.id ?? this.ids.next(),
					title: step.title,
					completed: step.completed,
				})),
			}),
		};
	}

	private static toList(list: TodoList): HubList {
		return { id: list.id, name: list.name, owned: list.owned, links: list.providers };
	}

	private static toTask(task: Task): HubTask {
		return {
			id: task.id,
			listId: task.listId,
			title: task.title,
			completed: task.completed,
			importance: task.data.importance,
			dueDay: task.dueDay,
			note: task.note,
			steps: task.steps.map(({ title, completed }) => ({ title, completed })),
			links: task.providers,
		};
	}
}
