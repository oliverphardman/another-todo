import { AuthRequiredError } from "../errors";
import type { Clock } from "../ports";

export interface AccessTokenSource {
	accessToken(): Promise<string>;
}

export interface OAuthTokens {
	readonly accessToken: string;
	readonly refreshToken: string | null;
	readonly expiresAt: number;
}

export interface TokenRefresher {
	refresh(refreshToken: string): Promise<OAuthTokens>;
}

export class StaticAccessToken implements AccessTokenSource {
	constructor(private readonly token: string) {}

	async accessToken(): Promise<string> {
		return this.token;
	}
}

const SKEW_MS = 60_000;

export class RefreshingAccessToken implements AccessTokenSource {
	private pending: Promise<string> | null = null;

	constructor(
		private tokens: OAuthTokens,
		private readonly refresher: TokenRefresher,
		private readonly clock: Clock,
		private readonly persist: (tokens: OAuthTokens) => Promise<void>,
	) {}

	accessToken(): Promise<string> {
		if (this.tokens.expiresAt - SKEW_MS > this.clock.now().getTime()) {
			return Promise.resolve(this.tokens.accessToken);
		}
		this.pending ??= this.renew().finally(() => {
			this.pending = null;
		});
		return this.pending;
	}

	private async renew(): Promise<string> {
		const { refreshToken } = this.tokens;
		if (refreshToken === null) {
			throw new AuthRequiredError("The session has expired");
		}
		const renewed = await this.refresher.refresh(refreshToken);
		this.tokens = { ...renewed, refreshToken: renewed.refreshToken ?? refreshToken };
		await this.persist(this.tokens);
		return this.tokens.accessToken;
	}
}
