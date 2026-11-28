import type { AuthorizedHttp } from "../../api/authorized-http";
import { ApiError, NetworkError } from "../../api/errors";
import { AuthRequiredError, ProviderRejectedError, ProviderUnavailableError } from "@atd/core";

const LOCKED = 423;

export class AnotherToDoClient {
	constructor(private readonly http: AuthorizedHttp) {}

	async request<T>(method: string, path: string, body?: unknown): Promise<T> {
		try {
			return await this.http.request<T>(method, path, body);
		} catch (error) {
			throw AnotherToDoClient.translate(error);
		}
	}

	private static translate(error: unknown): unknown {
		if (error instanceof NetworkError) {
			return new ProviderUnavailableError(error.message, { cause: error });
		}
		if (!(error instanceof ApiError)) {
			return error;
		}
		if (error.status === 401) {
			return new AuthRequiredError(error.message);
		}
		return error.isPermanent && error.status !== LOCKED
			? new ProviderRejectedError(error.message, { cause: error })
			: new ProviderUnavailableError(error.message, { cause: error });
	}
}
