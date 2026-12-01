import type { ProviderHttp } from "../../http/provider-http";

export const GOOGLE_TASKS_API = "https://tasks.googleapis.com/tasks/v1";

interface Page<T> {
	readonly items?: readonly T[];
	readonly nextPageToken?: string;
}

export class GoogleClient {
	constructor(private readonly http: ProviderHttp) {}

	async pages<T>(path: string, query: Readonly<Record<string, string>> = {}): Promise<T[]> {
		const found: T[] = [];
		let pageToken: string | undefined;
		do {
			const parameters: URLSearchParams = new URLSearchParams({
				...query,
				maxResults: "100",
				...(pageToken !== undefined && { pageToken }),
			});
			const page: Page<T> = await this.send<Page<T>>("GET", `${path}?${parameters.toString()}`);
			found.push(...(page.items ?? []));
			pageToken = page.nextPageToken;
		} while (pageToken !== undefined);
		return found;
	}

	send<T>(method: string, path: string, body?: unknown): Promise<T> {
		return this.http.send<T>(method, `${GOOGLE_TASKS_API}${path}`, body);
	}
}
