import type { ListRepository, RemoteList } from "../../todo-provider";
import type { GoogleClient } from "./google-client";

interface GoogleList {
	readonly id: string;
	readonly title: string;
}

const LISTS = "/users/@me/lists";

export class GoogleListRepository implements ListRepository {
	private known: readonly GoogleList[] | null = null;

	constructor(private readonly client: GoogleClient) {}

	async all(): Promise<RemoteList[]> {
		const defaultId = await this.defaultId();
		return (await this.refresh())
			.filter((list) => list.id !== defaultId)
			.map((list) => ({ id: list.id, name: list.title }));
	}

	async create(name: string): Promise<string> {
		const created = await this.client.send<GoogleList>("POST", LISTS, { title: name });
		this.known = null;
		return created.id;
	}

	async rename(id: string, name: string): Promise<void> {
		await this.client.send("PATCH", GoogleListRepository.path(id), { title: name });
	}

	async delete(id: string): Promise<void> {
		await this.client.send("DELETE", GoogleListRepository.path(id));
		this.known = null;
	}

	async defaultId(): Promise<string> {
		return (await this.client.send<GoogleList>("GET", GoogleListRepository.path("@default"))).id;
	}

	async ids(): Promise<readonly string[]> {
		return (this.known ?? (await this.refresh())).map((list) => list.id);
	}

	private async refresh(): Promise<readonly GoogleList[]> {
		this.known = await this.client.pages<GoogleList>(LISTS);
		return this.known;
	}

	private static path(id: string): string {
		return `${LISTS}/${id === "@default" ? id : encodeURIComponent(id)}`;
	}
}
