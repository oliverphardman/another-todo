import type { OAuthTokens } from "@atd/core";

export interface OAuthSignInRequest {
	readonly authorization: string;
	readonly token: string;
	readonly scopes: readonly string[];
	readonly clientId: string;
	readonly clientSecret?: string;
	readonly redirectPath: string;
	readonly parameters: Readonly<Record<string, string>>;
}

export interface OAuthSignIn {
	authorize(request: OAuthSignInRequest): Promise<OAuthTokens | null>;
}
