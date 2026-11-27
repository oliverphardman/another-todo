import type { GroupData } from "../../domain/group";
import type { components } from "../../generated/api";
import type { GroupRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";

export class AnotherToDoGroupRepository implements GroupRepository {
	constructor(private readonly client: AnotherToDoClient) {}

	async all(): Promise<GroupData[]> {
		const body = await this.client.request<components["schemas"]["GroupCollection"]>(
			"GET",
			"/groups",
		);
		return body.groups.map((group) => ({ ...group }));
	}

	async create(group: GroupData): Promise<void> {
		await this.client.request("POST", "/groups", { id: group.id, name: group.name });
	}

	async rename(id: string, name: string): Promise<void> {
		await this.client.request("PATCH", AnotherToDoGroupRepository.path(id), { name });
	}

	async delete(id: string): Promise<void> {
		await this.client.request("DELETE", AnotherToDoGroupRepository.path(id));
	}

	private static path(id: string): string {
		return `/groups/${encodeURIComponent(id)}`;
	}
}
