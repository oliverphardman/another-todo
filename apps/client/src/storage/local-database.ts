import type { GroupData } from "../domain/group";
import type { TaskData } from "../domain/task";
import type { TodoListData } from "../domain/todo-list";
import type { ViewSettingsData } from "../domain/view-settings";
import { Observable } from "../state/observable";
import type { Operation } from "../sync/operation";
import type { KeyValueStore } from "./key-value-store";

export interface Snapshot {
	readonly version: 1;
	readonly lists: readonly TodoListData[];
	readonly groups: readonly GroupData[];
	readonly tasks: readonly TaskData[];
	readonly settings: readonly ViewSettingsData[];
	readonly outbox: readonly Operation[];
}

const STORAGE_KEY = "atd.snapshot";

export const EMPTY_SNAPSHOT: Snapshot = {
	version: 1,
	lists: [],
	groups: [],
	tasks: [],
	settings: [],
	outbox: [],
};

export class LocalDatabase extends Observable<Snapshot> {
	private writes: Promise<void> = Promise.resolve();
	private waiting: Promise<void> | null = null;

	constructor(private readonly store: KeyValueStore) {
		super(EMPTY_SNAPSHOT);
	}

	async load(): Promise<void> {
		const stored = await this.store.get(STORAGE_KEY);
		if (stored === null) {
			return;
		}
		try {
			const parsed = JSON.parse(stored) as Snapshot;
			if (parsed.version === 1) {
				this.set({ ...EMPTY_SNAPSHOT, ...parsed });
			}
		} catch {
			await this.store.remove(STORAGE_KEY);
		}
	}

	apply(mutation: (snapshot: Snapshot) => Snapshot): Promise<void> {
		this.set(mutation(this.get()));
		this.waiting ??= this.queue(() => {
			this.waiting = null;
			return this.store.set(STORAGE_KEY, JSON.stringify(this.get()));
		});
		return this.waiting;
	}

	async clear(): Promise<void> {
		this.set(EMPTY_SNAPSHOT);
		this.waiting = null;
		await this.queue(() => this.store.remove(STORAGE_KEY));
	}

	private queue(write: () => Promise<void>): Promise<void> {
		this.writes = this.writes.catch(() => undefined).then(write);
		return this.writes;
	}
}
