import type { ProviderLinks } from "@atd/core";
import type { GroupData } from "../domain/group";
import type { TaskChanges, TaskData } from "../domain/task";
import type { TodoListData } from "../domain/todo-list";
import type {
	CompleteTodoProvider,
	GroupRepository,
	ListRepository,
	TaskRepository,
	ViewSettingsRepository,
} from "../providers/todo-provider";
import { AnotherToDoClient } from "../providers/another-todo/another-todo-client";
import type { EncryptionService } from "./encryption-service";

type Sealer = Pick<EncryptionService, "seal" | "open" | "prepare">;

class EncryptedTaskRepository implements TaskRepository {
	constructor(
		private readonly inner: TaskRepository,
		private readonly sealer: Sealer,
	) {}

	async all(): Promise<TaskData[]> {
		return (await this.inner.all()).map((task) => ({
			...task,
			title: this.sealer.open(task.title),
			note: this.sealer.open(task.note),
			steps: task.steps.map((step) => ({ ...step, title: this.sealer.open(step.title) })),
		}));
	}

	async create(task: TaskData): Promise<string> {
		return this.inner.create({ ...task, ...this.sealed(task) } as TaskData);
	}

	async update(id: string, changes: TaskChanges): Promise<void> {
		await this.inner.update(id, { ...changes, ...this.sealed(changes) });
	}

	delete(id: string): Promise<void> {
		return this.inner.delete(id);
	}

	private sealed({ title, note, steps }: TaskChanges): TaskChanges {
		return {
			...(title !== undefined && { title: this.sealer.seal(title) }),
			...(note !== undefined && { note: this.sealer.seal(note) }),
			...(steps !== undefined && {
				steps: steps.map((step) => ({ ...step, title: this.sealer.seal(step.title) })),
			}),
		};
	}
}

class EncryptedListRepository implements ListRepository {
	constructor(
		private readonly inner: ListRepository,
		private readonly sealer: Sealer,
	) {}

	async all(): Promise<TodoListData[]> {
		return (await this.inner.all()).map((list) => ({
			...list,
			name: this.sealer.open(list.name),
		}));
	}

	async create(list: TodoListData): Promise<string> {
		return this.inner.create({ ...list, name: this.sealer.seal(list.name) });
	}

	async rename(id: string, name: string): Promise<void> {
		await this.inner.rename(id, this.sealer.seal(name));
	}

	move(id: string, position: number): Promise<void> {
		return this.inner.move(id, position);
	}

	setGroup(id: string, groupId: string | null): Promise<void> {
		return this.inner.setGroup(id, groupId);
	}

	link(id: string, providers: ProviderLinks): Promise<void> {
		return this.inner.link(id, providers);
	}

	delete(id: string): Promise<void> {
		return this.inner.delete(id);
	}
}

class EncryptedGroupRepository implements GroupRepository {
	constructor(
		private readonly inner: GroupRepository,
		private readonly sealer: Sealer,
	) {}

	async all(): Promise<GroupData[]> {
		return (await this.inner.all()).map((group) => ({
			...group,
			name: this.sealer.open(group.name),
		}));
	}

	async create(group: GroupData): Promise<string> {
		return this.inner.create({ ...group, name: this.sealer.seal(group.name) });
	}

	async rename(id: string, name: string): Promise<void> {
		await this.inner.rename(id, this.sealer.seal(name));
	}

	delete(id: string): Promise<void> {
		return this.inner.delete(id);
	}
}

export class EncryptedProvider implements CompleteTodoProvider {
	readonly tasks: TaskRepository;
	readonly lists: ListRepository;
	readonly groups: GroupRepository;
	readonly viewSettings: ViewSettingsRepository;

	constructor(
		inner: CompleteTodoProvider,
		private readonly sealer: Sealer,
	) {
		this.tasks = new EncryptedTaskRepository(inner.tasks, sealer);
		this.lists = new EncryptedListRepository(inner.lists, sealer);
		this.groups = new EncryptedGroupRepository(inner.groups, sealer);
		this.viewSettings = inner.viewSettings;
	}

	async prepare(): Promise<void> {
		try {
			await this.sealer.prepare();
		} catch (error) {
			throw AnotherToDoClient.translate(error);
		}
	}
}
