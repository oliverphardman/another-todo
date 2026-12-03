import {
	CredentialsReader,
	OAUTH_ENDPOINTS,
	OAuthTokenRefresher,
	ProviderUnavailableError,
	type Clock,
	type Fetcher,
	type OAuthCredentials,
} from "@atd/core";
import { NotFoundError, UnavailableError, ValidationError } from "../domain/errors";
import { IdToken } from "./id-token";
import { OAUTH_KINDS, type OAuthKind, type OAuthRegistrations } from "./oauth-registrations";
import type { RedirectPolicy } from "./redirect-policy";

const CHALLENGE = /^[A-Za-z0-9_-]{43,128}$/;

const IDENTITY_SCOPES: Readonly<Record<OAuthKind, readonly string[]>> = {
	microsoft: ["email", "profile"],
	google: ["openid", "email"],
};

const ADDRESS_CLAIMS: Readonly<Record<OAuthKind, string>> = {
	microsoft: "preferred_username",
	google: "email",
};

export interface RedeemedAccount {
	readonly credentials: OAuthCredentials;
	readonly upn: string | null;
}

export interface AuthorizationGrant {
	readonly kind: string;
	readonly code: string;
	readonly codeVerifier: string;
}

export interface AccountAuthorizationOptions {
	readonly registrations: OAuthRegistrations;
	readonly publicUrl: string;
	readonly redirects: RedirectPolicy;
	readonly clock: Clock;
	readonly fetcher?: Fetcher;
}

export class AccountAuthorization {
	constructor(private readonly options: AccountAuthorizationOptions) {}

	get kinds(): OAuthKind[] {
		return OAUTH_KINDS.filter((kind) => this.options.registrations[kind] !== undefined);
	}

	secretFor(credentials: OAuthCredentials): string | undefined {
		const registration = this.options.registrations[credentials.kind];
		return credentials.registered === true && registration?.clientId === credentials.clientId
			? registration.clientSecret
			: credentials.clientSecret;
	}

	start(kind: string, redirect: string, challenge: string, loginHint = ""): string {
		const { name, registration } = this.registered(kind);
		this.requireAllowed(redirect);
		if (!CHALLENGE.test(challenge)) {
			throw new ValidationError("code_challenge must be an S256 PKCE challenge");
		}
		const { authorization, scopes, parameters } = OAUTH_ENDPOINTS[name];
		const query = new URLSearchParams({
			...parameters,
			...(loginHint !== "" && { login_hint: loginHint }),
			client_id: registration.clientId,
			response_type: "code",
			redirect_uri: this.callbackUrl(name),
			scope: [...scopes, ...IDENTITY_SCOPES[name]].join(" "),
			state: redirect,
			code_challenge: challenge,
			code_challenge_method: "S256",
		});
		return `${authorization}?${query.toString()}`;
	}

	returnTo(kind: string, redirect: string, code: string): string {
		this.registered(kind);
		this.requireAllowed(redirect);
		const result: Record<string, string> = code === "" ? { error: "sign_in_failed" } : { code };
		return `${redirect}#${new URLSearchParams(result).toString()}`;
	}

	async redeem({ kind, code, codeVerifier }: AuthorizationGrant): Promise<RedeemedAccount> {
		const { name, registration } = this.registered(kind);
		const { clientId, clientSecret } = registration;
		const endpoint = new OAuthTokenRefresher(
			{ tokenUrl: OAUTH_ENDPOINTS[name].token, clientId, clientSecret },
			this.options.clock,
			this.options.fetcher,
		);
		try {
			const { tokens, idToken } = await endpoint.redeem({
				code,
				codeVerifier,
				redirectUri: this.callbackUrl(name),
			});
			return {
				credentials: CredentialsReader.read({
					kind: name,
					clientId,
					registered: true,
					tokens,
				}) as OAuthCredentials,
				upn: IdToken.text(IdToken.claims(idToken)[ADDRESS_CLAIMS[name]]),
			};
		} catch (error) {
			if (error instanceof ProviderUnavailableError) {
				throw new UnavailableError("The provider could not be reached. Try again later.");
			}
			throw new ValidationError("The sign-in could not be completed. Try again.");
		}
	}

	private registered(kind: string) {
		const name = this.kinds.find((candidate) => candidate === kind);
		if (name === undefined) {
			throw new NotFoundError(`This server cannot sign in to ${kind}`);
		}
		return { name, registration: this.options.registrations[name]! };
	}

	private requireAllowed(redirect: string): void {
		if (!this.options.redirects.allows(redirect)) {
			throw new ValidationError("redirect_uri is not allowed");
		}
	}

	private callbackUrl(kind: OAuthKind): string {
		return `${this.options.publicUrl}/auth/accounts/${kind}/callback`;
	}
}
