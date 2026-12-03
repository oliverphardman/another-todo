import type { OAuthCredentials } from "@atd/core";

export type OAuthKind = OAuthCredentials["kind"];

export const OAUTH_KINDS: readonly OAuthKind[] = ["microsoft", "google"];

export interface OAuthRegistration {
	readonly clientId: string;
	readonly clientSecret: string;
}

export type OAuthRegistrations = Readonly<Partial<Record<OAuthKind, OAuthRegistration>>>;
