import type { GroupData } from "../../domain/group";
import type { components } from "../../generated/api";
import type { GroupRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";
import type { AnotherToDoLinks } from "./another-todo-links";

export class AnotherToDoGroupRepository implements GroupRepository {
	constructor(
		private readonly client: AnotherToDoClient,
		private readonly links: AnotherToDoLinks,
	) {}

	async all(): Promise<GroupData[]> {
		const body = await this.client.request<components["schemas"]["GroupCollection"]>(
			"GET",
			"/groups",
		);
		return body.groups.map((group) => this.links.incoming(group));
	}

	async create(group: GroupData): Promise<string> {
		const providers = this.links.outgoing(group.providers);
		await this.client.request("POST", "/groups", {
			id: group.id,
			name: group.name,
			...(providers && { providers }),
		});
		return group.id;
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
