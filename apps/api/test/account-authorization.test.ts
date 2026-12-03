import { afterEach, describe, expect, it, vi } from "vitest";
import { readRegistrations, readSignInKinds } from "../src/composition/oauth-settings";
import { Settings } from "../src/composition/env";
import { bearer, login, startLocalApp, type LocalApp } from "./support/local-app";

const REAL_FETCH = globalThis.fetch;
const ENV = {
	AZURE_CLIENT_ID: "ms-id",
	AZURE_CLIENT_SECRET: "ms-secret",
	GOOGLE_CLIENT_ID: "google-id",
	GOOGLE_CLIENT_SECRET: "google-secret",
};
const VERIFIER = "v".repeat(64);
const CHALLENGE = "c".repeat(43);
const CALLBACK = "http://localhost:3000/auth/callback";

function fakeGoogle(token: { status?: number; offline?: boolean } = {}) {
	const forms: URLSearchParams[] = [];
	vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
		const url = String(input);
		if (url.startsWith("https://oauth2.googleapis.com/")) {
			if (token.offline) {
				throw new Error("offline");
			}
			forms.push(new URLSearchParams(String(init?.body)));
			return new Response(
				JSON.stringify({ access_token: "access", refresh_token: "refresh", expires_in: 3600 }),
				{ status: token.status ?? 200 },
			);
		}
		if (url.startsWith("https://tasks.googleapis.com/")) {
			return new Response(JSON.stringify({ id: "default-list" }));
		}
		return REAL_FETCH(input, init);
	});
	return forms;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

function start(app: LocalApp, kind: string, redirect = CALLBACK, challenge = CHALLENGE) {
	const query = new URLSearchParams({ redirect_uri: redirect, code_challenge: challenge });
	return REAL_FETCH(`${app.base}/auth/accounts/${kind}/start?${query}`, { redirect: "manual" });
}

function callback(app: LocalApp, query: Record<string, string>, kind = "google") {
	return REAL_FETCH(`${app.base}/auth/accounts/${kind}/callback?${new URLSearchParams(query)}`, {
		redirect: "manual",
	});
}

async function connect(app: LocalApp, body: unknown) {
	const reply = await REAL_FETCH(`${app.base}/accounts`, {
		method: "POST",
		headers: bearer(await login(app), { "content-type": "application/json" }),
		body: JSON.stringify(body),
	});
	return { status: reply.status, body: (await reply.json()) as Record<string, unknown> };
}

const authorization = { kind: "google", code: "the-code", codeVerifier: VERIFIER };

describe("signing in to accounts with the server's registration", () => {
	it("advertises the accounts it can sign in to", async () => {
		const accountSignIn = async (env: Record<string, string>) => {
			const app = await startLocalApp(env);
			return ((await (await fetch(`${app.base}/config`)).json()) as { accountSignIn: string[] })
				.accountSignIn;
		};
		expect(await accountSignIn(ENV)).toEqual(["microsoft", "google"]);
		expect(await accountSignIn({})).toEqual([]);
		expect(await accountSignIn({ ...ENV, CLOUD_SYNC_INTERVAL_MINUTES: "0" })).toEqual([]);
	});

	it.each([
		["microsoft", "login.microsoftonline.com", "ms-id", "Tasks.ReadWrite", "prompt"],
		["google", "accounts.google.com", "google-id", "auth/tasks", "access_type"],
	])(
		"sends the browser to %s for offline access to tasks",
		async (kind, host, id, scope, extra) => {
			const app = await startLocalApp(ENV);
			const reply = await start(app, kind);
			expect(reply.status).toBe(302);
			const url = new URL(reply.headers.get("location")!);
			expect(url.host).toBe(host);
			expect(url.searchParams.get("client_id")).toBe(id);
			expect(url.searchParams.get("scope")).toContain(scope);
			expect(url.searchParams.has(extra)).toBe(true);
			expect(url.searchParams.get("redirect_uri")).toBe(
				`http://localhost:3000/auth/accounts/${kind}/callback`,
			);
			expect(url.searchParams.get("code_challenge")).toBe(CHALLENGE);
			expect(url.searchParams.get("code_challenge_method")).toBe("S256");
			expect(url.searchParams.get("state")).toBe(CALLBACK);
			expect(url.toString()).not.toContain("secret");
		},
	);

	it("refuses other redirects, weak challenges and providers it has no registration for", async () => {
		const app = await startLocalApp(ENV);
		expect((await start(app, "google", "https://evil.example.com/auth/callback")).status).toBe(400);
		expect((await start(app, "google", CALLBACK, "short")).status).toBe(400);
		expect((await REAL_FETCH(`${app.base}/auth/accounts/google/start`)).status).toBe(400);
		expect((await start(app, "todoist")).status).toBe(404);
		expect((await start(await startLocalApp({}), "google")).status).toBe(404);
		expect(
			(await callback(app, { state: "https://evil.example.com/auth/callback", code: "c" })).status,
		).toBe(400);
		expect((await callback(app, {})).status).toBe(400);
	});

	it("passes only the code back to the app", async () => {
		const app = await startLocalApp(ENV);
		const done = await callback(app, { state: CALLBACK, code: "a b" });
		expect(done.headers.get("location")).toBe(`${CALLBACK}#code=a+b`);
		const refused = await callback(app, { state: CALLBACK, error: "access_denied" });
		expect(refused.headers.get("location")).toBe(`${CALLBACK}#error=sign_in_failed`);
	});

	it("redeems the code itself, and renews with a secret it never stores or returns", async () => {
		const forms = fakeGoogle();
		const app = await startLocalApp(ENV);
		const created = await connect(app, { id: "g", authorization });
		expect(created.status).toBe(201);
		expect(created.body).toMatchObject({ id: "g", kind: "google" });
		expect(forms.map((form) => form.get("grant_type"))).toEqual([
			"authorization_code",
			"refresh_token",
		]);
		expect(forms[0]!.get("code_verifier")).toBe(VERIFIER);
		expect(forms.every((form) => form.get("client_secret") === "google-secret")).toBe(true);
		expect(JSON.stringify(created.body)).not.toContain("secret");
		const stored = (await app.platform.data.accounts.list("admin"))[0]!;
		const plain = app.platform.vault!.open(stored.secret, JSON.stringify(["admin", "g"]));
		expect(JSON.parse(plain)).toMatchObject({ clientId: "google-id", registered: true });
		expect(plain).not.toContain("google-secret");
	});

	it("never adds its secret for credentials an app sent", async () => {
		const forms = fakeGoogle();
		const app = await startLocalApp(ENV);
		const tokens = { accessToken: "a", refreshToken: "r", expiresAt: 0 };
		const created = await connect(app, {
			credentials: { kind: "google", clientId: "google-id", tokens },
		});
		expect(created.status).toBe(201);
		expect(forms[0]!.has("client_secret")).toBe(false);
	});

	it("explains a code it cannot redeem", async () => {
		const app = await startLocalApp(ENV);
		fakeGoogle({ status: 400 });
		expect(await connect(app, { authorization })).toMatchObject({
			status: 400,
			body: { error: "The sign-in could not be completed. Try again." },
		});
		fakeGoogle({ offline: true });
		expect((await connect(app, { authorization })).status).toBe(503);
		const both = await connect(app, {
			authorization,
			credentials: { kind: "todoist", token: "t" },
		});
		expect(both.body.error).toBe("Send either credentials or an authorization");
		expect((await connect(app, {})).status).toBe(400);
	});
});

describe("OAuth settings", () => {
	const kinds = (env: Record<string, string>) => readSignInKinds(new Settings(env));

	it("registers a provider only when both its id and secret are set", () => {
		expect(readRegistrations(new Settings({ ...ENV, GOOGLE_CLIENT_SECRET: " " }))).toEqual({
			microsoft: { clientId: "ms-id", clientSecret: "ms-secret" },
		});
	});

	it("signs people in with Microsoft unless told otherwise", () => {
		expect(kinds(ENV)).toEqual(["microsoft"]);
		expect(kinds({ ...ENV, SIGN_IN_PROVIDERS: "google, Microsoft" })).toEqual([
			"microsoft",
			"google",
		]);
		expect(kinds({ ...ENV, SIGN_IN_PROVIDERS: "none" })).toEqual([]);
		expect(kinds({ SIGN_IN_PROVIDERS: "google" })).toEqual([]);
		expect(() => kinds({ SIGN_IN_PROVIDERS: "todoist" })).toThrow("does not know todoist");
	});
});
