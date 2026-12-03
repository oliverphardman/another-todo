import {
	OAUTH_KINDS,
	type OAuthKind,
	type OAuthRegistrations,
} from "../application/oauth-registrations";
import type { Settings } from "./env";

const VARIABLES: Readonly<Record<OAuthKind, readonly [string, string]>> = {
	microsoft: ["AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET"],
	google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
};

const DEFAULT_SIGN_IN = ["microsoft"];

export function readRegistrations(settings: Settings): OAuthRegistrations {
	return Object.fromEntries(
		OAUTH_KINDS.flatMap((kind) => {
			const [clientId, clientSecret] = VARIABLES[kind].map((name) => settings.optional(name));
			return clientId && clientSecret ? [[kind, { clientId, clientSecret }]] : [];
		}),
	);
}

export function readSignInKinds(settings: Settings): OAuthKind[] {
	const named = settings.list("SIGN_IN_PROVIDERS").map((entry) => entry.toLowerCase());
	const wanted = named.length === 0 ? DEFAULT_SIGN_IN : named.filter((entry) => entry !== "none");
	const unknown = wanted.filter((entry) => !OAUTH_KINDS.some((kind) => kind === entry));
	if (unknown.length > 0) {
		throw new Error(`SIGN_IN_PROVIDERS does not know ${unknown.join(", ")}`);
	}
	const registrations = readRegistrations(settings);
	return OAUTH_KINDS.filter((kind) => wanted.includes(kind) && registrations[kind] !== undefined);
}
