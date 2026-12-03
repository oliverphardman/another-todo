import { randomBytes } from "node:crypto";
import express, { Router } from "express";
import { ConfiguredUsers, MINIMUM_PASSWORD, USERNAME } from "../../application/configured-users";
import type { DirectoryUser, UserDirectory } from "../../application/user-directory";
import { ForbiddenError, UnauthorizedError, ValidationError } from "../../domain/errors";
import { BearerAuthenticator, type TokenVerifier } from "../../http/authenticator";
import { RouteSupport } from "../../http/route-support";
import type { IdentitySubject } from "./external-sign-in";
import { Jwt } from "./jwt";
import { PasswordHasher } from "./password-hasher";
import { UserRepository, type UserAccount } from "./user-repository";

export const ACCESS_AUDIENCE = "access";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const NO_PASSWORD = "!";
const CHOSEN_USERNAME = /^[A-Za-z0-9._-]{3,64}$/;
const CLOSED = "This server does not accept new accounts";

export interface AccountClock {
	now(): Date;
}

export interface AccessGrant {
	readonly accessToken: string;
	readonly expiresIn: number;
}

export class LocalAccounts {
	constructor(
		private readonly users: UserRepository,
		private readonly hasher: PasswordHasher,
		private readonly jwt: Jwt,
		private readonly clock: AccountClock,
		private readonly configured: ConfiguredUsers = new ConfiguredUsers(),
		readonly selfRegistration = false,
	) {}

	ensureConfiguredUsers(): void {
		for (const { username, initialPassword, email, connectedAccounts } of this.configured.all) {
			if (this.users.findByUsername(username) === null) {
				this.users.save({
					username,
					email:
						email ?? connectedAccounts.find((account) => account.upn.includes("@"))?.upn ?? null,
					passwordHash: initialPassword === null ? NO_PASSWORD : this.hasher.hash(initialPassword),
					admin: false,
				});
			}
		}
	}

	ensureAdmin(
		username: string,
		password: string | null,
		announce: (message: string) => void,
	): void {
		const existing = this.users.findByUsername(username);
		if (existing !== null && password === null) {
			this.users.save({ ...existing, admin: true });
			return;
		}
		const secret = password ?? randomBytes(12).toString("base64url");
		this.users.save({
			username,
			email: existing?.email ?? null,
			passwordHash: this.hasher.hash(secret),
			admin: true,
		});
		if (password === null) {
			announce(`Created the ${username} account with the password ${secret}`);
		}
	}

	login(username: unknown, password: unknown): AccessGrant {
		const user =
			typeof username === "string" && typeof password === "string"
				? this.users.findByUsername(username)
				: null;
		if (user === null || !this.hasher.matches(password as string, user.passwordHash)) {
			throw new UnauthorizedError("Invalid username or password");
		}
		return this.issue(user.username);
	}

	register(username: unknown, password: unknown): AccessGrant {
		if (!this.selfRegistration) {
			throw new ForbiddenError(CLOSED);
		}
		if (typeof username !== "string" || !CHOSEN_USERNAME.test(username)) {
			throw new ValidationError("username must be 3 to 64 letters, digits or . _ -");
		}
		return this.issue(this.add(username, password, null).username);
	}

	external(provider: string, { subject, email, upn }: IdentitySubject): AccessGrant | null {
		const invited = this.configured.signingIn(provider, upn);
		if (invited !== null) {
			return this.issue(invited.username);
		}
		const username = `${provider}:${subject}`;
		if (this.users.findByUsername(username) === null) {
			if (!this.selfRegistration) {
				return null;
			}
			this.users.save({ username, email, passwordHash: NO_PASSWORD, admin: false });
		}
		return this.issue(username);
	}

	private issue(username: string): AccessGrant {
		const exp = Math.floor(this.clock.now().getTime() / 1000) + SESSION_SECONDS;
		return {
			accessToken: this.jwt.sign({ aud: ACCESS_AUDIENCE, sub: username, exp }),
			expiresIn: SESSION_SECONDS,
		};
	}

	create(requester: UserAccount | null, input: Record<string, unknown>): UserAccount {
		if (requester === null || !requester.admin) {
			throw new ForbiddenError("Only an administrator can create accounts");
		}
		const { username, password, email } = input;
		if (typeof username !== "string" || !USERNAME.test(username)) {
			throw new ValidationError("username must be 1 to 64 letters, digits or . _ @ + -");
		}
		if (email !== undefined && typeof email !== "string") {
			throw new ValidationError("email must be a string");
		}
		return this.add(username, password, email ?? null);
	}

	private add(username: string, password: unknown, email: string | null): UserAccount {
		if (typeof password !== "string" || password.length < MINIMUM_PASSWORD) {
			throw new ValidationError(`password must be at least ${MINIMUM_PASSWORD} characters`);
		}
		if (this.users.findByUsername(username) !== null) {
			throw new ValidationError(`${username} already exists`);
		}
		const account = { username, email, passwordHash: this.hasher.hash(password), admin: false };
		this.users.save(account);
		return account;
	}

	userFor(authorization: string | undefined): UserAccount | null {
		const token = /^Bearer (\S+)$/i.exec(authorization ?? "")?.[1];
		const claims =
			token === undefined ? null : this.jwt.verify(token, ACCESS_AUDIENCE, this.clock.now());
		return claims === null ? null : this.users.findByUsername(claims.sub as string);
	}

	verifier(): TokenVerifier {
		return {
			verify: async (token) => {
				const claims = this.jwt.verify(token, ACCESS_AUDIENCE, this.clock.now());
				const user = claims === null ? null : this.users.findByUsername(claims.sub as string);
				if (user === null) {
					throw new UnauthorizedError("Invalid or expired token");
				}
				return { sub: user.username };
			},
		};
	}
}

export class LocalUserDirectory implements UserDirectory {
	constructor(private readonly users: UserRepository) {}

	async findByEmail(email: string): Promise<DirectoryUser | null> {
		const user = this.users.findByEmail(email);
		return user === null ? null : { sub: user.username, email };
	}
}

export class AccountRoutes {
	constructor(private readonly accounts: LocalAccounts) {}

	router(): Router {
		const router = Router();
		router.use("/auth", express.json());
		router.post(
			"/auth/login",
			RouteSupport.wrap(async (request, response) => {
				const { username, password } = request.body as Record<string, unknown>;
				response.json({ tokenType: "Bearer", ...this.accounts.login(username, password) });
			}),
		);
		router.post(
			"/auth/register",
			RouteSupport.wrap(async (request, response) => {
				const { username, password } = request.body as Record<string, unknown>;
				response
					.status(201)
					.json({ tokenType: "Bearer", ...this.accounts.register(username, password) });
			}),
		);
		router.post(
			"/auth/users",
			RouteSupport.wrap(async (request, response) => {
				const created = this.accounts.create(
					this.accounts.userFor(request.header("authorization")),
					request.body as Record<string, unknown>,
				);
				response.status(201).json({ username: created.username, email: created.email });
			}),
		);
		return router;
	}
}

export function authenticatorFor(accounts: LocalAccounts): BearerAuthenticator {
	return new BearerAuthenticator(accounts.verifier());
}
