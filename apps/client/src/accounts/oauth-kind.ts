import type { OAuthCredentials } from "@atd/core";

export type OAuthKind = OAuthCredentials["kind"];

export const OAUTH_KINDS: readonly OAuthKind[] = ["microsoft", "google"];
