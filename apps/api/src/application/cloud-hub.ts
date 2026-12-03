import {
	DueDay,
	TaskSteps,
	type HubList,
	type HubTask,
	type IdGenerator,
	type MirrorHub,
	type NewHubList,
	type ProviderLinks,
	type RemoteTaskChanges,
} from "@atd/core";
import type { Task } from "../domain/task";
import type { TaskRepository } from "../domain/task-repository";
import type { TodoList } from "../domain/todo-list";
import type { TodoListRepository } from "../domain/todo-list-repository";
import type { ListService } from "./list-service";
import type { TaskInput } from "./task-changes";
import type { TaskService } from "./task-service";

export interface CloudHubDependencies {
	readonly taskService: TaskService;
	readonly listService: ListService;
	readonly tasks: TaskRepository;
	readonly lists: TodoListRepository;
	readonly ids: IdGenerator;
}

export class CloudHub implements MirrorHub {
	private listCache: Map<string, TodoList> | null = null;
	private taskCache: Map<string, Task> | null = null;
	private written = false;

	constructor(
		private readonly ownerId: string,
		private readonly dependencies: CloudHubDependencies,
	) {}

	get changed(): boolean {
		return this.written;
	}

	async advanceRepeats(): Promise<void> {
		for (const task of [...(await this.loadedTasks()).values()]) {
			const advance = await this.dependencies.taskService.advance(task);
			if (advance !== null) {
				this.keepTask(advance.completed);
				this.keepTask(advance.next);
			}
		}
	}

	async lists(): Promise<readonly HubList[]> {
		return [...(await this.loadedLists()).values()].map(CloudHub.toList);
	}

	async tasks(): Promise<readonly HubTask[]> {
		return [...(await this.loadedTasks()).values()].map(CloudHub.toTask);
	}

	async list(id: string): Promise<HubList | undefined> {
		const found = (await this.loadedLists()).get(id);
		return found && CloudHub.toList(found);
	}

	async task(id: string): Promise<HubTask | undefined> {
		const found = (await this.loadedTasks()).get(id);
		return found && CloudHub.toTask(found);
	}

	async createList({ id, name, links }: NewHubList): Promise<void> {
		this.keepList(
			await this.dependencies.listService.create(this.ownerId, { id, name, providers: links }),
		);
	}

	async renameList(id: string, name: string): Promise<void> {
		this.keepList(await this.dependencies.listService.update(this.ownerId, id, { name }));
	}

	async linkList(id: string, links: ProviderLinks): Promise<void> {
		this.keepList(
			await this.dependencies.listService.update(this.ownerId, id, { providers: links }),
		);
	}

	async deleteList(id: string): Promise<void> {
		if ((await this.loadedLists()).has(id)) {
			await this.dependencies.listService.delete(this.ownerId, id);
			this.listCache = null;
			this.taskCache = null;
			this.written = true;
		}
	}

	async createTask(task: HubTask): Promise<void> {
		const { id, title, listId, links } = task;
		this.keepTask(
			await this.dependencies.taskService.create(this.ownerId, {
				...this.input(task, null),
				id,
				title,
				listId,
				providers: links,
			}),
		);
	}

	async updateTask(id: string, changes: RemoteTaskChanges): Promise<void> {
		const current = (await this.loadedTasks()).get(id)!;
		await this.change(id, this.input(changes, current));
	}

	async linkTask(id: string, links: ProviderLinks): Promise<void> {
		await this.change(id, { providers: links });
	}

	async deleteTask(id: string): Promise<void> {
		await this.dependencies.taskService.delete(this.ownerId, id);
		this.taskCache?.delete(id);
		this.written = true;
	}

	private async change(id: string, input: TaskInput): Promise<void> {
		this.keepTask(await this.dependencies.taskService.update(this.ownerId, id, input));
	}

	private input(changes: RemoteTaskChanges, current: Task | null): TaskInput {
		const { title, completed, importance, note, dueDay, steps } = changes;
		return {
			...(title !== undefined && { title }),
			...(completed !== undefined && { completed }),
			...(importance !== undefined && { importance }),
			...(note !== undefined && { note }),
			...(dueDay !== undefined && {
				dueDate: dueDay === null ? null : DueDay.toIso(dueDay),
			}),
			...(steps !== undefined && {
				steps: TaskSteps.identify(steps, current?.steps ?? [], this.dependencies.ids),
			}),
		};
	}

	private async loadedLists(): Promise<Map<string, TodoList>> {
		this.listCache ??= new Map(
			(await this.dependencies.lists.list(this.ownerId)).map((list) => [list.id, list]),
		);
		return this.listCache;
	}

	private async loadedTasks(): Promise<Map<string, Task>> {
		this.taskCache ??= new Map(
			(await this.dependencies.tasks.list(this.ownerId)).map((task) => [task.id, task]),
		);
		return this.taskCache;
	}

	private keepList(list: TodoList): void {
		this.listCache?.set(list.id, list);
		this.written = true;
	}

	private keepTask(task: Task): void {
		this.taskCache?.set(task.id, task);
		this.written = true;
	}

	private static toList(list: TodoList): HubList {
		return { id: list.id, name: list.name, owned: true, links: list.providers.values };
	}

	private static toTask(task: Task): HubTask {
		return {
			id: task.id,
			listId: task.listId,
			title: task.title,
			completed: task.completed,
			importance: task.importance,
			dueDay: task.dueDay,
			note: task.note,
			steps: task.steps.map(({ title, completed }) => ({ title, completed })),
			links: task.providers.values,
		};
	}
}
