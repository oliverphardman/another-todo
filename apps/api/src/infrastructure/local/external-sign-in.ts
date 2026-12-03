import { OAUTH_ENDPOINTS, type Clock } from "@atd/core";
import { IdToken, type IdentityClaims } from "../../application/id-token";
import type { RedirectPolicy } from "../../application/redirect-policy";
import { Router, type Response as ExpressResponse } from "express";
import { ValidationError } from "../../domain/errors";
import { RouteSupport } from "../../http/route-support";
import { Jwt } from "./jwt";
import type { LocalAccounts } from "./password-identity";

const STATE_SECONDS = 600;

export interface IdentitySubject {
	readonly subject: string;
	readonly email: string | null;
	readonly upn: string | null;
}

const SHARED_TENANTS = ["common", "organizations", "consumers"];
const PERSONAL_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

export interface IdentityService {
	readonly name: string;
	readonly authorization: string;
	readonly token: string;
	readonly parameters: Readonly<Record<string, string>>;
	read(claims: IdentityClaims): IdentitySubject | null;
}

export class IdentityServices {
	static microsoft(tenant: string): IdentityService {
		const endpoint = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`;
		return {
			name: "Microsoft",
			authorization: `${endpoint}/authorize`,
			token: `${endpoint}/token`,
			parameters: { response_mode: "query" },
			read: (claims) => {
				const trusted = claims.tid === PERSONAL_TENANT || !SHARED_TENANTS.includes(tenant);
				return IdentityServices.subject(
					claims.oid ?? claims.sub,
					claims.email ?? claims.preferred_username,
					trusted ? claims.preferred_username : null,
				);
			},
		};
	}

	static google(): IdentityService {
		return {
			name: "Google",
			authorization: OAUTH_ENDPOINTS.google.authorization,
			token: OAUTH_ENDPOINTS.google.token,
			parameters: {},
			read: (claims) => {
				const verified = claims.email_verified === true ? claims.email : null;
				return IdentityServices.subject(claims.sub, verified, verified);
			},
		};
	}

	private static subject(subject: unknown, email: unknown, upn: unknown): IdentitySubject | null {
		const id = IdToken.text(subject);
		return id === null ? null : { subject: id, email: IdToken.text(email), upn: IdToken.text(upn) };
	}
}

export interface ExternalSignInConfig {
	readonly clientId: string;
	readonly clientSecret: string;
	readonly publicUrl: string;
}

export class ExternalSignIn {
	constructor(
		private readonly service: IdentityService,
		private readonly config: ExternalSignInConfig,
		private readonly redirects: RedirectPolicy,
		private readonly accounts: LocalAccounts,
		private readonly jwt: Jwt,
		private readonly clock: Clock,
		private readonly fetcher: (input: string, init?: RequestInit) => Promise<Response> = (
			input,
			init,
		) => fetch(input, init),
	) {}

	get name(): string {
		return this.service.name;
	}

	private get slug(): string {
		return this.service.name.toLowerCase();
	}

	private get audience(): string {
		return `${this.slug}-state`;
	}

	router(): Router {
		const router = Router();
		router.get(
			`/auth/${this.slug}/start`,
			RouteSupport.wrap(async (request, response) => {
				const redirect = String(request.query.redirect_uri ?? "");
				if (!this.redirects.allows(redirect)) {
					throw new ValidationError("redirect_uri is not allowed");
				}
				const state = this.jwt.sign({
					aud: this.audience,
					exp: this.expiry(),
					redirect,
				});
				response.redirect(this.authorizeUrl(state));
			}),
		);
		router.get(
			`/auth/${this.slug}/callback`,
			RouteSupport.wrap(async (request, response) => {
				const claims = this.jwt.verify(
					String(request.query.state ?? ""),
					this.audience,
					this.clock.now(),
				);
				if (claims === null) {
					throw new ValidationError("The sign-in request has expired");
				}
				await this.complete(claims.redirect as string, String(request.query.code ?? ""), response);
			}),
		);
		return router;
	}

	private async complete(redirect: string, code: string, response: ExpressResponse): Promise<void> {
		const identity = code === "" ? null : await this.exchange(code);
		if (identity === null) {
			response.redirect(`${redirect}#error=sign_in_failed`);
			return;
		}
		const grant = this.accounts.external(this.slug, identity);
		if (grant === null) {
			response.redirect(`${redirect}#error=registration_closed`);
			return;
		}
		response.redirect(
			`${redirect}#access_token=${encodeURIComponent(grant.accessToken)}&expires_in=${grant.expiresIn}`,
		);
	}

	private async exchange(code: string): Promise<IdentitySubject | null> {
		try {
			const reply = await this.fetcher(this.service.token, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({
					client_id: this.config.clientId,
					client_secret: this.config.clientSecret,
					code,
					grant_type: "authorization_code",
					redirect_uri: this.callbackUrl(),
				}),
			});
			const body = (await reply.json()) as { id_token?: string };
			const claims = IdToken.claims(body.id_token);
			return reply.ok && claims.aud === this.config.clientId ? this.service.read(claims) : null;
		} catch {
			return null;
		}
	}

	private authorizeUrl(state: string): string {
		const query = new URLSearchParams({
			client_id: this.config.clientId,
			response_type: "code",
			redirect_uri: this.callbackUrl(),
			...this.service.parameters,
			scope: "openid email profile",
			state,
		});
		return `${this.service.authorization}?${query.toString()}`;
	}

	private callbackUrl(): string {
		return `${this.config.publicUrl}/auth/${this.slug}/callback`;
	}

	private expiry(): number {
		return Math.floor(this.clock.now().getTime() / 1000) + STATE_SECONDS;
	}
}
