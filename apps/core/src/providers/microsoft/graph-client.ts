import type { ProviderHttp } from "../../http/provider-http";

interface Page<T> {
	readonly value: readonly T[];
	readonly "@odata.nextLink"?: string;
}

export class GraphClient {
	constructor(private readonly http: ProviderHttp) {}

	async pages<T>(first: string): Promise<T[]> {
		const items: T[] = [];
		let next: string | undefined = first;
		while (next !== undefined) {
			const page: Page<T> = await this.send<Page<T>>("GET", next);
			items.push(...page.value);
			next = page["@odata.nextLink"];
		}
		return items;
	}

	send<T>(method: string, url: string, body?: unknown): Promise<T> {
		return this.http.send<T>(method, url, body);
	}
}
