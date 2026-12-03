import type { OAuthTokens } from "../auth/access-token";

export const PROVIDER_KINDS = ["microsoft", "todoist", "google"] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export interface OAuthCredentials {
	readonly kind: "microsoft" | "google";
	readonly clientId: string;
	readonly clientSecret?: string;
	readonly registered?: boolean;
	readonly tokens: OAuthTokens;
}

export interface TokenCredentials {
	readonly kind: "todoist";
	readonly token: string;
}

export type ProviderCredentials = OAuthCredentials | TokenCredentials;

type Fields = Readonly<Record<string, unknown>>;

export class CredentialsReader {
	static read(value: unknown): ProviderCredentials | null {
		const fields = CredentialsReader.fields(value);
		if (fields.kind === "todoist") {
			return CredentialsReader.filled(fields.token)
				? { kind: "todoist", token: fields.token }
				: null;
		}
		if (fields.kind !== "microsoft" && fields.kind !== "google") {
			return null;
		}
		const tokens = CredentialsReader.fields(fields.tokens);
		if (
			!CredentialsReader.filled(fields.clientId) ||
			typeof tokens.accessToken !== "string" ||
			typeof tokens.expiresAt !== "number"
		) {
			return null;
		}
		return {
			kind: fields.kind,
			clientId: fields.clientId,
			...(CredentialsReader.filled(fields.clientSecret) && { clientSecret: fields.clientSecret }),
			...(fields.registered === true && { registered: true }),
			tokens: {
				accessToken: tokens.accessToken,
				refreshToken: CredentialsReader.filled(tokens.refreshToken) ? tokens.refreshToken : null,
				expiresAt: tokens.expiresAt,
			},
		};
	}

	private static fields(value: unknown): Fields {
		return typeof value === "object" && value !== null ? (value as Fields) : {};
	}

	private static filled(value: unknown): value is string {
		return typeof value === "string" && value !== "";
	}
}
