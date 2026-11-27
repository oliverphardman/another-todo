import type { ProviderLinks } from "../../domain/provider-links";
import type { TodoListData } from "../../domain/todo-list";
import type { components } from "../../generated/api";
import type { CompleteListRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";
import type { AnotherToDoLinks } from "./another-todo-links";

export class AnotherToDoListRepository implements CompleteListRepository {
	constructor(
		private readonly client: AnotherToDoClient,
		private readonly links: AnotherToDoLinks,
	) {}

	async all(): Promise<TodoListData[]> {
		const body = await this.client.request<components["schemas"]["TodoListCollection"]>(
			"GET",
			"/lists",
		);
		return body.lists.map((list) => this.links.incoming(list));
	}

	async create(list: TodoListData): Promise<string> {
		const providers = this.links.outgoing(list.providers);
		await this.client.request("POST", "/lists", {
			id: list.id,
			name: list.name,
			...(providers && { providers }),
		});
		return list.id;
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

	async link(id: string, linked: ProviderLinks): Promise<void> {
		const providers = this.links.outgoing(linked);
		if (providers !== undefined) {
			await this.patch(id, { providers });
		}
	}

	async delete(id: string): Promise<void> {
		await this.client.request("DELETE", AnotherToDoListRepository.path(id));
	}

	private async patch(id: string, changes: components["schemas"]["UpdateList"]): Promise<void> {
		await this.client.request("PATCH", AnotherToDoListRepository.path(id), changes);
	}

	private static path(id: string): string {
		return `/lists/${encodeURIComponent(id)}`;
	}
}
