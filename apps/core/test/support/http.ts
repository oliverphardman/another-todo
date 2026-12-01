import type { Fetcher } from "../../src/ports";

export class NotFound extends Error {
	static unless<T extends { id: string }>(entries: readonly T[], id: string): T {
		const found = entries.find((entry) => entry.id === id);
		if (found === undefined) {
			throw new NotFound();
		}
		return found;
	}
}

export interface Call {
	readonly method: string;
	readonly url: string;
	readonly body: unknown;
	readonly headers: Headers;
}

export type Route = (method: string, url: URL, body: Record<string, unknown>) => unknown;

export function serve(route: Route): Fetcher {
	return async (address, init) => {
		const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
		try {
			const result = route(init?.method ?? "GET", new URL(address), body);
			return result === undefined
				? new Response(null, { status: 204 })
				: new Response(JSON.stringify(result), { status: 200 });
		} catch (error) {
			if (error instanceof NotFound) {
				return new Response("{}", { status: 404 });
			}
			throw error;
		}
	};
}

export function recording(fetcher: Fetcher): { calls: Call[]; fetcher: Fetcher } {
	const calls: Call[] = [];
	return {
		calls,
		fetcher: (url, init) => {
			calls.push({
				method: init?.method ?? "GET",
				url,
				body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
				headers: new Headers(init?.headers),
			});
			return fetcher(url, init);
		},
	};
}

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
