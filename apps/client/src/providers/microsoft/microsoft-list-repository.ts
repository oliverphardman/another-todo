import type { TodoListData } from "../../domain/todo-list";
import { ProviderUnavailableError } from "../errors";
import type { ListRepository } from "../todo-provider";
import { GRAPH_LISTS, type GraphClient } from "./graph-client";

interface GraphList {
	readonly id: string;
	readonly displayName: string;
	readonly wellknownListName?: string;
}

export class MicrosoftListRepository implements ListRepository {
	private known: readonly GraphList[] | null = null;

	constructor(private readonly client: GraphClient) {}

	async all(): Promise<TodoListData[]> {
		return (await this.refresh())
			.filter((list) => !MicrosoftListRepository.isDefault(list))
			.map((list) => ({ id: list.id, name: list.displayName, createdAt: "" }));
	}

	async create(list: TodoListData): Promise<string> {
		const created = await this.client.send<GraphList>("POST", GRAPH_LISTS, {
			displayName: list.name,
		});
		this.known = this.known && [...this.known, created];
		return created.id;
	}

	async rename(id: string, name: string): Promise<void> {
		await this.client.send("PATCH", MicrosoftListRepository.path(id), { displayName: name });
	}

	async delete(id: string): Promise<void> {
		await this.client.send("DELETE", MicrosoftListRepository.path(id));
		this.known = null;
	}

	async defaultId(): Promise<string> {
		return MicrosoftListRepository.defaultOf(await this.cached());
	}

	async refreshedDefaultId(): Promise<string> {
		return MicrosoftListRepository.defaultOf(await this.refresh());
	}

	async ids(): Promise<readonly string[]> {
		return (await this.cached()).map((list) => list.id);
	}

	static path(id: string): string {
		return `${GRAPH_LISTS}/${encodeURIComponent(id)}`;
	}

	private async cached(): Promise<readonly GraphList[]> {
		return this.known ?? this.refresh();
	}

	private async refresh(): Promise<readonly GraphList[]> {
		this.known = await this.client.pages<GraphList>(GRAPH_LISTS);
		return this.known;
	}

	private static defaultOf(lists: readonly GraphList[]): string {
		const found = lists.find((list) => MicrosoftListRepository.isDefault(list));
		if (found === undefined) {
			throw new ProviderUnavailableError("Microsoft To Do returned no default list");
		}
		return found.id;
	}

	private static isDefault(list: GraphList): boolean {
		return list.wellknownListName === "defaultList";
	}
}
