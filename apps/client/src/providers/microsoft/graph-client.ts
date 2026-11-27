import { AuthRequiredError, ProviderRejectedError, ProviderUnavailableError } from "../errors";

export interface GraphTokenProvider {
	accessToken(): Promise<string>;
}

export type GraphFetcher = (url: string, init?: RequestInit) => Promise<Response>;

interface Page<T> {
	readonly value: readonly T[];
	readonly "@odata.nextLink"?: string;
}

export const GRAPH_LISTS = "https://graph.microsoft.com/v1.0/me/todo/lists";

export class GraphError extends Error {
	constructor(readonly status: number) {
		super(`Microsoft Graph returned ${status}`);
		this.name = "GraphError";
	}
}

export class GraphClient {
	constructor(
		private readonly tokens: GraphTokenProvider,
		private readonly fetcher: GraphFetcher = (url, init) => fetch(url, init),
	) {}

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

	async send<T>(method: string, url: string, body?: unknown): Promise<T> {
		const token = await this.tokens.accessToken();
		let response: Response;
		try {
			response = await this.fetcher(url, {
				method,
				headers: {
					authorization: `Bearer ${token}`,
					...(body === undefined ? {} : { "content-type": "application/json" }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
		} catch (error) {
			throw new ProviderUnavailableError("Microsoft Graph could not be reached", { cause: error });
		}
		if (!response.ok) {
			throw GraphClient.failure(new GraphError(response.status));
		}
		const text = await response.text();
		return (text === "" ? undefined : JSON.parse(text)) as T;
	}

	private static failure(error: GraphError): Error {
		const { status, message } = error;
		if (status === 401) {
			return new AuthRequiredError(message);
		}
		return status === 408 || status === 429 || status >= 500
			? new ProviderUnavailableError(message, { cause: error })
			: new ProviderRejectedError(message, { cause: error });
	}
}
