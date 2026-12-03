import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfiguredUsers } from "../src/application/configured-users";
import { IdToken } from "../src/application/id-token";
import { Settings } from "../src/composition/env";
import { readSelfRegistration } from "../src/composition/user-settings";
import { CognitoSignUpGate } from "../src/infrastructure/aws/cognito-sign-up-gate";
import { SignUpEntry, handle } from "../src/signup/main";
import { bearer, login, startLocalApp, type LocalApp } from "./support/local-app";

const REAL_FETCH = globalThis.fetch;
const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad";
const REGISTRATIONS = {
	AZURE_CLIENT_ID: "ms-id",
	AZURE_CLIENT_SECRET: "ms-secret",
	GOOGLE_CLIENT_ID: "google-id",
	GOOGLE_CLIENT_SECRET: "google-secret",
};
const USERS = JSON.stringify([
	{
		username: "sam",
		initialPassword: "first-password",
		connectedAccounts: [
			{ provider: "google", upn: "Sam@gmail.com" },
			{ provider: "todoist", upn: "sam@todo.example" },
		],
	},
	{
		username: "lee",
		email: "lee@example.com",
		connectedAccounts: [{ provider: "microsoft", upn: "lee@contoso.com" }],
	},
	{
		username: "kim",
		initialPassword: "another-password",
		connectedAccounts: [{ provider: "google", upn: "kim@gmail.com", services: ["tasks"] }],
	},
]);

function idToken(claims: Record<string, unknown>): string {
	return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

async function post(app: LocalApp, path: string, body: unknown, token?: string) {
	const reply = await REAL_FETCH(`${app.base}${path}`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(token !== undefined && bearer(token)),
		},
		body: JSON.stringify(body),
	});
	return { status: reply.status, body: (await reply.json()) as Record<string, unknown> };
}

async function config(app: LocalApp) {
	return (await (await REAL_FETCH(`${app.base}/config`)).json()) as Record<string, unknown>;
}

async function externalSignIn(app: LocalApp, kind: string, claims: Record<string, unknown>) {
	vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
		/googleapis|microsoftonline/.test(String(input))
			? Promise.resolve(new Response(JSON.stringify({ id_token: idToken(claims) })))
			: REAL_FETCH(input, init),
	);
	const redirect = encodeURIComponent("http://localhost:3000/auth/callback");
	const begun = await REAL_FETCH(`${app.base}/auth/${kind}/start?redirect_uri=${redirect}`, {
		redirect: "manual",
	});
	const state = new URL(begun.headers.get("location")!).searchParams.get("state")!;
	const done = await REAL_FETCH(
		`${app.base}/auth/${kind}/callback?code=c&state=${encodeURIComponent(state)}`,
		{ redirect: "manual" },
	);
	return new URLSearchParams(done.headers.get("location")!.split("#")[1]);
}

const signedInAs = (fragment: URLSearchParams) =>
	IdToken.claims(fragment.get("access_token")).sub ?? fragment.get("error");

const google = (email: string, sub = "g-1") => ({
	aud: "google-id",
	sub,
	email,
	email_verified: true,
});

const microsoft = (name: string, tid: string, oid = "m-1") => ({
	aud: "ms-id",
	oid,
	tid,
	preferred_username: name,
});

describe("self-service registration", () => {
	it("is off unless turned on", async () => {
		const app = await startLocalApp(REGISTRATIONS);
		expect((await config(app)).registration).toBe(false);
		const refused = await post(app, "/auth/register", {
			username: "new",
			password: "long-enough",
		});
		expect(refused).toMatchObject({
			status: 403,
			body: { error: "This server does not accept new accounts" },
		});
		expect(signedInAs(await externalSignIn(app, "google", google("new@gmail.com")))).toBe(
			"registration_closed",
		);
	});

	it("lets people create their own accounts once on", async () => {
		const app = await startLocalApp({ ...REGISTRATIONS, SELF_SERVICE_REGISTRATION: "TRUE" });
		expect((await config(app)).registration).toBe(true);
		const created = await post(app, "/auth/register", {
			username: "new",
			password: "long-enough",
		});
		expect(created.status).toBe(201);
		const tasks = await REAL_FETCH(`${app.base}/tasks`, {
			headers: bearer(created.body.accessToken as string),
		});
		expect(tasks.status).toBe(200);
		expect(await login(app, "new", "long-enough")).toBeTruthy();
		const attempt = async (username: string, password = "long-enough") =>
			(await post(app, "/auth/register", { username, password })).status;
		expect(await attempt("new")).toBe(400);
		expect(await attempt("victim@example.com")).toBe(400);
		expect(await attempt("other", "short")).toBe(400);
		expect(signedInAs(await externalSignIn(app, "google", google("x@gmail.com")))).toBe(
			"google:g-1",
		);
	});

	it("keeps people who already have an account after being turned off", async () => {
		const open = await startLocalApp({ ...REGISTRATIONS, SELF_SERVICE_REGISTRATION: "true" });
		await externalSignIn(open, "google", google("x@gmail.com"));
		await open.close();
		const closed = await startLocalApp({ ...REGISTRATIONS, DATA_DIR: open.directory });
		expect(signedInAs(await externalSignIn(closed, "google", google("x@gmail.com")))).toBe(
			"google:g-1",
		);
	});

	it("accepts only true or false", () => {
		expect(() => readSelfRegistration(new Settings({ SELF_SERVICE_REGISTRATION: "yes" }))).toThrow(
			"must be true or false",
		);
	});
});

describe("configured users", () => {
	it("creates them, with a password only to start with", async () => {
		const first = await startLocalApp({ ...REGISTRATIONS, USERS });
		expect(await login(first, "sam", "first-password")).toBeTruthy();
		expect(await login(first, "lee", "")).toBeUndefined();
		expect(await first.platform.identity.directory.findByEmail("lee@example.com")).toMatchObject({
			sub: "lee",
		});
		expect(await first.platform.identity.directory.findByEmail("Sam@gmail.com")).toMatchObject({
			sub: "sam",
		});
		await first.close();
		const changed = USERS.replace("first-password", "changed-password");
		const second = await startLocalApp({
			...REGISTRATIONS,
			USERS: changed,
			DATA_DIR: first.directory,
		});
		expect(await login(second, "sam", "first-password")).toBeTruthy();
		expect(await login(second, "sam", "changed-password")).toBeUndefined();
	});

	it("makes the configured administrator an administrator", async () => {
		const app = await startLocalApp({
			ADMIN_PASSWORD: "",
			USERS: JSON.stringify([{ username: "admin", initialPassword: "chosen-password" }]),
		});
		const token = await login(app, "admin", "chosen-password");
		const made = await post(app, "/auth/users", { username: "b", password: "long-enough" }, token);
		expect(made.status).toBe(201);
	});

	it("signs a connected identity in as its user while registration is off", async () => {
		const app = await startLocalApp({ ...REGISTRATIONS, USERS });
		expect(signedInAs(await externalSignIn(app, "google", google("sam@GMAIL.com")))).toBe("sam");
		expect(signedInAs(await externalSignIn(app, "google", google("kim@gmail.com")))).toBe(
			"registration_closed",
		);
		const unverified = { aud: "google-id", sub: "g-2", email: "sam@gmail.com" };
		expect(signedInAs(await externalSignIn(app, "google", unverified))).toBe("registration_closed");
	});

	it.each([
		["common", PERSONAL, "lee"],
		["common", "someone-elses-tenant", "registration_closed"],
		["organizations", "someone-elses-tenant", "registration_closed"],
		["contoso.onmicrosoft.com", "contoso-tenant", "lee"],
	])("with tenant %s, trusts a Microsoft name from %s as %s", async (tenant, tid, expected) => {
		const app = await startLocalApp({ ...REGISTRATIONS, USERS, AZURE_TENANT_ID: tenant });
		const claims = microsoft("lee@contoso.com", tid);
		expect(signedInAs(await externalSignIn(app, "microsoft", claims))).toBe(expected);
	});

	it("refuses to start when a user signs in with something that is not set up", async () => {
		await expect(startLocalApp({ USERS })).rejects.toThrow(
			"USERS signs people in with microsoft, google, which is not set up",
		);
	});

	it.each([
		["not json", "must be valid JSON"],
		["{}", "USERS must be a list"],
		["[1]", "USERS[0] must be an object"],
		['[{"username":"a b"}]', "username must be"],
		['[{"username":"a","initialPassword":"short"}]', "at least 8"],
		['[{"username":"a"}]', "needs an initialPassword or a connected account"],
		['[{"username":"a","password":"x"}]', "USERS[0].password is not a setting"],
		['[{"username":"a","email":" ","initialPassword":"long-enough"}]', "email must be text"],
		['[{"username":"a","connectedAccounts":{}}]', "connectedAccounts must be a list"],
		['[{"username":"a","connectedAccounts":[{"provider":"x","upn":"u"}]}]', "provider must be"],
		['[{"username":"a","connectedAccounts":[{"provider":"google","upn":1}]}]', "upn must be text"],
		[
			'[{"username":"a","connectedAccounts":[{"provider":"todoist","upn":"u","services":["authentication"]}]}]',
			"services can only list tasks",
		],
		[
			'[{"username":"a","connectedAccounts":[{"provider":"google","upn":"u","services":[]}]}]',
			"services can only list",
		],
		[
			'[{"username":"a","initialPassword":"long-enough"},{"username":"A","initialPassword":"long-enough"}]',
			"repeats the username a",
		],
		[
			'[{"username":"a","connectedAccounts":[{"provider":"google","upn":"u"}]},{"username":"b","connectedAccounts":[{"provider":"google","upn":"U"}]}]',
			"repeats the sign-in google u",
		],
	])("refuses %s", (json, message) => {
		expect(() => ConfiguredUsers.parse(json)).toThrow(message);
	});

	it("lists the task accounts a user is expected to connect, until they are", async () => {
		const app = await startLocalApp({ ...REGISTRATIONS, USERS });
		const token = await login(app, "sam", "first-password");
		const accounts = async () =>
			(await (await REAL_FETCH(`${app.base}/accounts`, { headers: bearer(token) })).json()) as {
				accounts: { upn?: string }[];
				expected: unknown[];
			};
		expect((await accounts()).expected).toEqual([
			{ kind: "google", upn: "Sam@gmail.com" },
			{ kind: "todoist", upn: "sam@todo.example" },
		]);
		const todoist: { email?: string } = {};
		vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
			const url = String(input);
			if (url.startsWith("https://oauth2.googleapis.com/")) {
				return new Response(
					JSON.stringify({
						access_token: "a",
						refresh_token: "r",
						id_token: idToken({ email: "sam@gmail.com" }),
					}),
				);
			}
			if (url.startsWith("https://tasks.googleapis.com/")) {
				return new Response(JSON.stringify({ id: "default-list" }));
			}
			if (url.startsWith("https://api.todoist.com/")) {
				return new Response(JSON.stringify({ id: "t", email: todoist.email }));
			}
			return REAL_FETCH(input, init);
		});
		const authorization = { kind: "google", code: "c", codeVerifier: "v".repeat(64) };
		expect((await post(app, "/accounts", { authorization }, token)).body.upn).toBe("sam@gmail.com");
		expect((await accounts()).expected).toEqual([{ kind: "todoist", upn: "sam@todo.example" }]);
		const credentials = { kind: "todoist", token: "t" };
		await post(app, "/accounts", { id: "t", credentials }, token);
		expect((await accounts()).expected).toHaveLength(1);
		todoist.email = "sam@todo.example";
		await post(app, "/accounts", { id: "t", credentials }, token);
		expect((await accounts()).expected).toEqual([]);
	});

	it("preselects an address when starting an account sign-in", async () => {
		const app = await startLocalApp(REGISTRATIONS);
		const query = new URLSearchParams({
			redirect_uri: "http://localhost:3000/auth/callback",
			code_challenge: "c".repeat(43),
			login_hint: "sam@gmail.com",
		});
		const reply = await REAL_FETCH(`${app.base}/auth/accounts/google/start?${query}`, {
			redirect: "manual",
		});
		const url = new URL(reply.headers.get("location")!);
		expect(url.searchParams.get("login_hint")).toBe("sam@gmail.com");
		expect(url.searchParams.get("scope")).toContain("openid email");
	});

	it("reads no claims from something that is not a token", () => {
		expect(IdToken.claims(null)).toEqual({});
		expect(IdToken.claims(`a.${Buffer.from("1").toString("base64url")}.b`)).toEqual({});
	});
});

describe("Cognito sign-up", () => {
	const event = (triggerSource: string, userName = "Google_1", email = "sam@gmail.com") => ({
		triggerSource,
		userName,
		request: { userAttributes: { email } },
	});
	const closed = new CognitoSignUpGate(false, ConfiguredUsers.parse(USERS));

	it("admits invited identities and accounts an administrator creates", () => {
		for (const admitted of [
			event("PreSignUp_ExternalProvider"),
			event("PreSignUp_AdminCreateUser", "someone"),
		]) {
			expect(closed.admit(admitted)).toBe(admitted);
		}
	});

	it("refuses anyone else while registration is off", () => {
		for (const refused of [
			event("PreSignUp_ExternalProvider", "Google_1", "new@gmail.com"),
			event("PreSignUp_ExternalProvider", "Microsoft_1"),
			event("PreSignUp_SignUp", "Google_1"),
			{
				triggerSource: "PreSignUp_ExternalProvider",
				userName: "Google_1",
				request: { userAttributes: {} },
			},
		]) {
			expect(() => closed.admit(refused)).toThrow("does not accept new accounts");
		}
	});

	it("is set up from the environment", async () => {
		const stranger = event("PreSignUp_SignUp", "new");
		expect(SignUpEntry.create({ SELF_SERVICE_REGISTRATION: "true" }).admit(stranger)).toBe(
			stranger,
		);
		vi.stubEnv("SELF_SERVICE_REGISTRATION", "true");
		expect(await handle(stranger)).toBe(stranger);
		expect(await handle(stranger)).toBe(stranger);
	});
});
