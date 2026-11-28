import { ConflictError } from "../domain/errors";
import type { Group } from "../domain/group";
import type { Task } from "../domain/task";
import type { TodoList } from "../domain/todo-list";
import type { DataStore } from "./data-store";
import type { EncryptionState } from "./encryption-service";

interface Stored {
	readonly ownerId: string;
	readonly id: string;
}

interface Repository<E extends Stored> {
	save(entity: E): Promise<void>;
	findById(ownerId: string, id: string): Promise<E | null>;
	list(ownerId: string): Promise<E[]>;
	delete(ownerId: string, id: string): Promise<void>;
}

class SealedRepository<E extends Stored> implements Repository<E> {
	constructor(
		private readonly inner: Repository<E>,
		private readonly encryption: EncryptionState,
		private readonly content: (entity: E) => readonly string[],
	) {}

	async save(entity: E): Promise<void> {
		const profile = await this.encryption.profile(entity.ownerId);
		if (profile !== null) {
			const readable = this.content(entity).filter((value) => !profile.accepts(value));
			if (readable.length > 0) {
				const stored = await this.inner.findById(entity.ownerId, entity.id);
				const kept = new Set(stored === null ? [] : this.content(stored));
				if (!readable.every((value) => kept.has(value))) {
					throw new ConflictError("This account is end-to-end encrypted: send encrypted content");
				}
			}
		}
		await this.inner.save(entity);
	}

	findById(ownerId: string, id: string): Promise<E | null> {
		return this.inner.findById(ownerId, id);
	}

	list(ownerId: string): Promise<E[]> {
		return this.inner.list(ownerId);
	}

	delete(ownerId: string, id: string): Promise<void> {
		return this.inner.delete(ownerId, id);
	}
}

export class SealedDataStore {
	static wrap(data: DataStore, encryption: EncryptionState): DataStore {
		return {
			...data,
			tasks: new SealedRepository<Task>(data.tasks, encryption, (task) => [
				task.title,
				task.note,
				...task.steps.map((step) => step.title),
			]),
			lists: new SealedRepository<TodoList>(data.lists, encryption, (list) => [list.name]),
			groups: new SealedRepository<Group>(data.groups, encryption, (group) => [group.name]),
		};
	}
}
