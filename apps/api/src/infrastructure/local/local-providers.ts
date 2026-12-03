import { SystemClock } from "@atd/core";
import { join } from "node:path";
import { publicUrlOf } from "../../listen-address";
import { RedirectPolicy } from "../../application/redirect-policy";
import { Settings } from "../../composition/env";
import { readRegistrations, readSignInKinds } from "../../composition/oauth-settings";
import { readSelfRegistration, readUsers } from "../../composition/user-settings";
import { MediaAddress } from "../../composition/media-address";
import type { Env, Identity, Media, Realtime } from "../../composition/platform";
import type { ProviderRegistry } from "../../composition/provider-registry";
import { DiskMediaRoutes, DiskMediaStorage } from "./disk-media";
import { Jwt } from "./jwt";
import {
	AccountRoutes,
	LocalAccounts,
	LocalUserDirectory,
	authenticatorFor,
} from "./password-identity";
import { ExternalSignIn, IdentityServices } from "./external-sign-in";
import { PasswordHasher } from "./password-hasher";
import { AesCredentialVault } from "../shared/aes-credential-vault";
import { SecretKey } from "./secret-key";
import { SqliteDataStore } from "./sqlite-data-store";
import { SqliteDatabase } from "./sqlite-database";
import { UserRepository } from "./user-repository";
import { WebSocketRealtime } from "./websocket-realtime";

export const DEFAULT_DATA_DIRECTORY = "./data";

export function directoryOf(env: Env): string {
	return new Settings(env).optional("DATA_DIR") ?? DEFAULT_DATA_DIRECTORY;
}

function jwtOf(env: Env): Jwt {
	return new Jwt(SecretKey.load(directoryOf(env), new Settings(env).optional("SECRET_KEY")));
}

function sqlite(env: Env): SqliteDataStore {
	return new SqliteDataStore(SqliteDatabase.in(directoryOf(env)));
}

function disk(env: Env, publicUrl: string): Media {
	const jwt = jwtOf(env);
	const clock = new SystemClock();
	const storage = new DiskMediaStorage(
		join(directoryOf(env), "media"),
		MediaAddress.from(env)?.href.replace(/\/+$/, "") ?? publicUrl,
		jwt,
		clock,
	);
	return { storage, router: new DiskMediaRoutes(storage, jwt, clock).router() };
}

function externalSignIns(env: Env, accounts: LocalAccounts): ExternalSignIn[] {
	const settings = new Settings(env);
	const registrations = readRegistrations(settings);
	const kinds = readSignInKinds(settings);
	if (kinds.length === 0) {
		return [];
	}
	const publicUrl = publicUrlOf(env);
	const redirects = new RedirectPolicy(publicUrl, settings.list("CORS_ORIGINS"));
	const services = {
		microsoft: () => IdentityServices.microsoft(settings.optional("AZURE_TENANT_ID") ?? "common"),
		google: () => IdentityServices.google(),
	};
	return kinds.map(
		(kind) =>
			new ExternalSignIn(
				services[kind](),
				{ ...registrations[kind]!, publicUrl },
				redirects,
				accounts,
				jwtOf(env),
				new SystemClock(),
			),
	);
}

function password(env: Env): Identity {
	const settings = new Settings(env);
	const users = new UserRepository(SqliteDatabase.in(directoryOf(env)).connection);
	const configured = readUsers(settings);
	const accounts = new LocalAccounts(
		users,
		new PasswordHasher(),
		jwtOf(env),
		new SystemClock(),
		configured,
		readSelfRegistration(settings),
	);
	accounts.ensureConfiguredUsers();
	accounts.ensureAdmin(
		settings.optional("ADMIN_USERNAME") ?? "admin",
		settings.optional("ADMIN_PASSWORD"),
		(message) => process.stdout.write(`${message}\n`),
	);
	const router = new AccountRoutes(accounts).router();
	const external = externalSignIns(env, accounts);
	const missing = configured.signInProviders.filter(
		(kind) => !external.some((signIn) => signIn.name.toLowerCase() === kind),
	);
	if (missing.length > 0) {
		throw new Error(`USERS signs people in with ${missing.join(", ")}, which is not set up`);
	}
	for (const signIn of external) {
		router.use(signIn.router());
	}
	return {
		mode: "password",
		providers: external.map((signIn) => signIn.name),
		registration: accounts.selfRegistration,
		roster: configured,
		authenticator: authenticatorFor(accounts),
		directory: new LocalUserDirectory(users),
		issuer: null,
		signIn: null,
		router,
	};
}

function websocket(_env: Env, identity: Identity): Realtime {
	return new WebSocketRealtime(identity.authenticator);
}

function keyFile(env: Env): AesCredentialVault {
	return new AesCredentialVault(
		SecretKey.load(directoryOf(env), new Settings(env).optional("SECRET_KEY")),
	);
}

export const localProviders: ProviderRegistry = {
	data: { sqlite },
	media: { disk },
	identity: { password },
	realtime: { websocket },
	secrets: { "key-file": keyFile },
};

export const LOCAL_DEFAULTS = {
	data: "sqlite",
	media: "disk",
	identity: "password",
	realtime: "websocket",
	secrets: "key-file",
} as const;
