import type { AccessTokenSource } from "../auth/access-token";
import { AuthRequiredError, ProviderRejectedError, ProviderUnavailableError } from "../errors";
import { GLOBAL_FETCHER, type Fetcher } from "../ports";

export class ProviderStatusError extends Error {
	constructor(
		readonly service: string,
		readonly status: number,
	) {
		super(`${service} returned ${status}`);
		this.name = "ProviderStatusError";
	}
}

export class ProviderHttp {
	constructor(
		private readonly service: string,
		private readonly tokens: AccessTokenSource,
		private readonly fetcher: Fetcher = GLOBAL_FETCHER,
	) {}

	async send<T>(method: string, url: string, body?: unknown): Promise<T> {
		const token = await this.tokens.accessToken();
		let response: Response;
		let text: string;
		try {
			response = await this.fetcher(url, {
				method,
				headers: {
					authorization: `Bearer ${token}`,
					...(body === undefined ? {} : { "content-type": "application/json" }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			text = await response.text();
		} catch (error) {
			throw new ProviderUnavailableError(`${this.service} could not be reached`, { cause: error });
		}
		if (!response.ok) {
			throw this.failure(response.status);
		}
		return (text === "" ? undefined : JSON.parse(text)) as T;
	}

	private failure(status: number): Error {
		const cause = new ProviderStatusError(this.service, status);
		if (status === 401) {
			return new AuthRequiredError(cause.message, { cause });
		}
		return status === 408 || status === 429 || status >= 500
			? new ProviderUnavailableError(cause.message, { cause })
			: new ProviderRejectedError(cause.message, { cause });
	}
}
