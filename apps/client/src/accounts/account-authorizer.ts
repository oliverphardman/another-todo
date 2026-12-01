import {
	OAUTH_ENDPOINTS,
	type ProviderCredentials,
	type ProviderFactory,
	type ProviderKind,
} from "@atd/core";
import type { OAuthSignIn } from "./oauth-sign-in";

export interface AccountAuthorizer {
	readonly available: boolean;
	authorize(secret?: string): Promise<ProviderCredentials | null>;
}

export class BrowserAccountAuthorizer implements AccountAuthorizer {
	readonly available = true;

	constructor(
		private readonly kind: "microsoft" | "google",
		private readonly client: { readonly clientId: string; readonly clientSecret?: string },
		private readonly signIn: OAuthSignIn,
	) {}

	async authorize(): Promise<ProviderCredentials | null> {
		const tokens = await this.signIn.authorize({
			...OAUTH_ENDPOINTS[this.kind],
			...this.client,
			redirectPath: `auth/${this.kind}`,
			parameters:
				this.kind === "microsoft"
					? { prompt: "select_account" }
					: { access_type: "offline", prompt: "consent" },
		});
		return tokens === null ? null : { kind: this.kind, ...this.client, tokens };
	}
}

export class TodoistAccountAuthorizer implements AccountAuthorizer {
	readonly available = true;

	constructor(private readonly factory: ProviderFactory) {}

	async authorize(secret = ""): Promise<ProviderCredentials | null> {
		const token = secret.trim();
		if (token === "") {
			return null;
		}
		const credentials = { kind: "todoist", token } as const;
		await this.factory.create(credentials).identify();
		return credentials;
	}
}

export class UnavailableAccountAuthorizer implements AccountAuthorizer {
	readonly available = false;

	async authorize(): Promise<ProviderCredentials | null> {
		return null;
	}
}

export class AccountAuthorizers {
	constructor(private readonly byKind: Readonly<Record<ProviderKind, AccountAuthorizer>>) {}

	for(kind: ProviderKind): AccountAuthorizer {
		return this.byKind[kind];
	}
}
