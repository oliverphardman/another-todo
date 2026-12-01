import { AuthRequiredError, ProviderUnavailableError } from "../errors";
import { GLOBAL_FETCHER, type Clock, type Fetcher } from "../ports";
import type { OAuthTokens, TokenRefresher } from "./access-token";

export interface OAuthClient {
	readonly tokenUrl: string;
	readonly clientId: string;
	readonly clientSecret?: string;
	readonly scope?: string;
}

interface TokenResponse {
	readonly access_token?: unknown;
	readonly refresh_token?: unknown;
	readonly expires_in?: unknown;
}

const DEFAULT_LIFETIME_SECONDS = 3600;

export class OAuthTokenRefresher implements TokenRefresher {
	constructor(
		private readonly client: OAuthClient,
		private readonly clock: Clock,
		private readonly fetcher: Fetcher = GLOBAL_FETCHER,
	) {}

	async refresh(refreshToken: string): Promise<OAuthTokens> {
		const response = await this.post(refreshToken);
		if (response.status === 408 || response.status === 429 || response.status >= 500) {
			throw new ProviderUnavailableError(`The sign-in service returned ${response.status}`);
		}
		const body = response.ok ? ((await response.json()) as TokenResponse) : {};
		if (typeof body.access_token !== "string") {
			throw new AuthRequiredError(`The sign-in service returned ${response.status}`);
		}
		const lifetime =
			typeof body.expires_in === "number" ? body.expires_in : DEFAULT_LIFETIME_SECONDS;
		return {
			accessToken: body.access_token,
			refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
			expiresAt: this.clock.now().getTime() + lifetime * 1000,
		};
	}

	private async post(refreshToken: string): Promise<Response> {
		const { tokenUrl, clientId, clientSecret, scope } = this.client;
		const form = new URLSearchParams({
			grant_type: "refresh_token",
			client_id: clientId,
			refresh_token: refreshToken,
			...(clientSecret !== undefined && { client_secret: clientSecret }),
			...(scope !== undefined && { scope }),
		});
		try {
			return await this.fetcher(tokenUrl, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: form.toString(),
			});
		} catch (error) {
			throw new ProviderUnavailableError("The sign-in service could not be reached", {
				cause: error,
			});
		}
	}
}
