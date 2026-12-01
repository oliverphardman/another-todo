import type { ProviderHttp } from "../../http/provider-http";

export const TODOIST_API = "https://api.todoist.com/api/v1";

const PAGE_SIZE = "200";

interface Page<T> {
	readonly results?: readonly T[];
	readonly items?: readonly T[];
	readonly next_cursor?: string | null;
}

export class TodoistClient {
	constructor(private readonly http: ProviderHttp) {}

	async pages<T>(path: string, query: Readonly<Record<string, string>> = {}): Promise<T[]> {
		const found: T[] = [];
		let cursor: string | null = null;
		do {
			const parameters: URLSearchParams = new URLSearchParams({
				...query,
				limit: PAGE_SIZE,
				...(cursor !== null && { cursor }),
			});
			const page: Page<T> = await this.send<Page<T>>("GET", `${path}?${parameters.toString()}`);
			found.push(...(page.results ?? page.items ?? []));
			cursor = page.next_cursor ?? null;
		} while (cursor !== null);
		return found;
	}

	send<T>(method: string, path: string, body?: unknown): Promise<T> {
		return this.http.send<T>(method, `${TODOIST_API}${path}`, body);
	}
}
