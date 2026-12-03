import { describe, expect, it } from "vitest";
import { ProviderFactory } from "../src/providers/provider-factory";
import {
	CredentialsReader,
	PROVIDER_KINDS,
	type ProviderCredentials,
} from "../src/providers/provider-credentials";
import { FixedClock, credentials } from "./support/fakes";
import { FakeGoogleServer } from "./support/fake-google-server";
import { FakeGraphServer } from "./support/fake-graph-server";
import { json } from "./support/http";

const expired = { accessToken: "old", refreshToken: "refresh", expiresAt: 0 };

describe("ProviderFactory", () => {
	it.each([
		["microsoft", "login.microsoftonline.com", new FakeGraphServer().fetcher, true],
		["google", "oauth2.googleapis.com", new FakeGoogleServer().fetcher, false],
	] as const)("renews %s tokens and saves them", async (kind, host, service, scoped) => {
		const saved: ProviderCredentials[] = [];
		const forms: URLSearchParams[] = [];
		const authorizations: string[] = [];
		const factory = new ProviderFactory(new FixedClock(), async (url, init) => {
			if (new URL(url).host === host) {
				forms.push(new URLSearchParams(init!.body as string));
				return json({ access_token: "new", expires_in: 3600 });
			}
			authorizations.push(new Headers(init?.headers).get("authorization")!);
			return service(url, init);
		});
		const subject = factory.create(
			{ kind, clientId: "app", clientSecret: "secret", tokens: expired },
			async (next) => {
				saved.push(next);
			},
		);
		await subject.lists.all();
		expect(forms).toHaveLength(1);
		expect(forms[0]!.get("client_secret")).toBe("secret");
		expect(forms[0]!.has("scope")).toBe(scoped);
		expect(new Set(authorizations)).toEqual(new Set(["Bearer new"]));
		expect(saved).toMatchObject([
			{ kind, clientId: "app", tokens: { accessToken: "new", refreshToken: "refresh" } },
		]);
	});

	it("renews without anywhere to save", async () => {
		const server = new FakeGoogleServer();
		const factory = new ProviderFactory(new FixedClock(), async (url, init) =>
			url.includes("oauth2") ? json({ access_token: "new" }) : server.fetcher(url, init),
		);
		const subject = factory.create({ kind: "google", clientId: "app", tokens: expired });
		expect(await subject.lists.all()).toEqual([]);
	});

	it("asks where a client secret comes from without storing the answer", async () => {
		const saved: ProviderCredentials[] = [];
		const forms: URLSearchParams[] = [];
		const server = new FakeGoogleServer();
		const factory = new ProviderFactory(
			new FixedClock(),
			async (url, init) => {
				if (url.includes("oauth2")) {
					forms.push(new URLSearchParams(init!.body as string));
					return json({ access_token: "new" });
				}
				return server.fetcher(url, init);
			},
			(asked) => (asked.registered ? "held-elsewhere" : undefined),
		);
		await factory
			.create(
				{ kind: "google", clientId: "app", registered: true, tokens: expired },
				async (next) => {
					saved.push(next);
				},
			)
			.lists.all();
		expect(forms[0]!.get("client_secret")).toBe("held-elsewhere");
		expect(saved[0]).not.toHaveProperty("clientSecret");
	});

	it("uses the global fetch by default", () => {
		for (const kind of PROVIDER_KINDS) {
			const subject = new ProviderFactory(new FixedClock()).create(credentials[kind]);
			expect(subject.taskFields).toContain("title");
		}
	});
});

describe("CredentialsReader", () => {
	it("reads each kind of credential, dropping anything extra", () => {
		for (const kind of PROVIDER_KINDS) {
			expect(CredentialsReader.read({ ...credentials[kind], extra: 1 })).toEqual(credentials[kind]);
		}
		const full = {
			kind: "google",
			clientId: "app",
			clientSecret: "secret",
			registered: true,
			tokens: { accessToken: "", refreshToken: null, expiresAt: 0 },
		};
		expect(CredentialsReader.read(full)).toEqual(full);
	});

	it.each([
		null,
		"todoist",
		{ kind: "todoist" },
		{ kind: "todoist", token: "" },
		{ kind: "other", token: "x" },
		{ kind: "google", tokens: { accessToken: "a", expiresAt: 1 } },
		{ kind: "google", clientId: "app" },
		{ kind: "google", clientId: "app", tokens: { accessToken: "a" } },
		{ kind: "microsoft", clientId: "app", tokens: { expiresAt: 1 } },
	])("refuses %j", (value) => {
		expect(CredentialsReader.read(value)).toBeNull();
	});
});
