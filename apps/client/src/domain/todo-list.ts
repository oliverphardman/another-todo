import type { ProviderLinks } from "./provider-links";
export interface TodoListData {
	readonly id: string;
	readonly name: string;
	readonly createdAt: string;
	readonly position?: number;
	readonly groupId?: string | null;
	readonly owned?: boolean;
	readonly shared?: boolean;
	readonly providers?: ProviderLinks;
}

export class TodoList {
	constructor(readonly data: TodoListData) {}

	static create(id: string, name: string, createdAt: string): TodoList {
		return new TodoList({ id, name, createdAt, position: TodoList.epoch(createdAt) });
	}

	get id(): string {
		return this.data.id;
	}

	get name(): string {
		return this.data.name;
	}

	private static epoch(createdAt: string): number {
		const parsed = Date.parse(createdAt);
		return Number.isNaN(parsed) ? 0 : parsed;
	}

	get owned(): boolean {
		return this.data.owned ?? true;
	}

	get shared(): boolean {
		return this.data.shared ?? false;
	}

	get groupId(): string | null {
		return this.data.groupId ?? null;
	}

	withGroup(groupId: string | null): TodoList {
		return new TodoList({ ...this.data, groupId });
	}

	get position(): number {
		return this.data.position ?? TodoList.epoch(this.data.createdAt);
	}

	moveTo(position: number): TodoList {
		return new TodoList({ ...this.data, position });
	}

	get providers(): ProviderLinks {
		return this.data.providers ?? {};
	}

	link(providers: ProviderLinks): TodoList {
		return new TodoList({ ...this.data, providers: { ...this.data.providers, ...providers } });
	}

	rename(name: string): TodoList {
		return new TodoList({ ...this.data, name });
	}
}
