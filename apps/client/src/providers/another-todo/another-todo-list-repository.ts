import type { TodoListData } from "../../domain/todo-list";
import type { components } from "../../generated/api";
import type { ListRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";

export class AnotherToDoListRepository implements ListRepository {
	constructor(private readonly client: AnotherToDoClient) {}

	async all(): Promise<TodoListData[]> {
		const body = await this.client.request<components["schemas"]["TodoListCollection"]>(
			"GET",
			"/lists",
		);
		return body.lists.map((list) => ({ ...list }));
	}

	async create(list: TodoListData): Promise<void> {
		await this.client.request("POST", "/lists", { id: list.id, name: list.name });
	}

	async rename(id: string, name: string): Promise<void> {
		await this.patch(id, { name });
	}

	async move(id: string, position: number): Promise<void> {
		await this.patch(id, { position });
	}

	async setGroup(id: string, groupId: string | null): Promise<void> {
		await this.patch(id, { groupId });
	}

	async delete(id: string): Promise<void> {
		await this.client.request("DELETE", AnotherToDoListRepository.path(id));
	}

	private async patch(
		id: string,
		changes: { name?: string; position?: number; groupId?: string | null },
	): Promise<void> {
		await this.client.request("PATCH", AnotherToDoListRepository.path(id), changes);
	}

	private static path(id: string): string {
		return `/lists/${encodeURIComponent(id)}`;
	}
}
