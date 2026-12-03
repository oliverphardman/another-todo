import type { TokenSet } from "./token-set";

export const IDENTITY_PROVIDERS = ["Microsoft", "Google"] as const;

export type IdentityProvider = (typeof IDENTITY_PROVIDERS)[number];

export interface PasswordCredentials {
	readonly username: string;
	readonly password: string;
	readonly create?: boolean;
}

export interface AuthorizationServer {
	authorize(
		provider?: IdentityProvider,
		credentials?: PasswordCredentials,
	): Promise<TokenSet | null>;
	refresh(refreshToken: string): Promise<TokenSet>;
	revoke(refreshToken: string): Promise<void>;
}
