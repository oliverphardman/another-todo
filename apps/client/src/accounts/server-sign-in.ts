import type { ProviderKind } from "@atd/core";
import type { BrowserSession } from "../auth/browser-session";
import { Pkce } from "../auth/pkce";
import type { RandomSource } from "../domain/random";
import type { OAuthKind } from "./oauth-kind";

export interface ServerAuthorization {
	readonly kind: OAuthKind;
	readonly code: string;
	readonly codeVerifier: string;
}

export interface ServerSignInOptions {
	readonly apiUrl: string;
	readonly kinds: readonly OAuthKind[];
	readonly browser: BrowserSession;
	readonly random: RandomSource;
}

export class ServerSignIn {
	constructor(private readonly options: ServerSignInOptions) {}

	offers(kind: ProviderKind): kind is OAuthKind {
		return this.options.kinds.some((offered) => offered === kind);
	}

	async authorize(kind: OAuthKind, upn?: string): Promise<ServerAuthorization | null> {
		const { apiUrl, browser, random } = this.options;
		const { verifier, challenge } = Pkce.create(random);
		const query = new URLSearchParams({
			redirect_uri: browser.redirectUri,
			code_challenge: challenge,
			...(upn !== undefined && { login_hint: upn }),
		});
		const returned = await browser.authorize(
			`${apiUrl}/auth/accounts/${kind}/start?${query.toString()}`,
		);
		if (returned === null) {
			return null;
		}
		const code = new URLSearchParams(new URL(returned).hash.slice(1)).get("code");
		return code === null ? null : { kind, code, codeVerifier: verifier };
	}
}
