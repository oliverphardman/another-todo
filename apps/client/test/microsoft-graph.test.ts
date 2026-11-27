import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => {
	const state = {
		promptResult: { type: "success", params: { code: "code-1" } } as {
			type: string;
			params?: { code: string };
		},
		requests: [] as Record<string, unknown>[],
	};
	class AuthRequest {
		codeVerifier = "verifier-1";
		constructor(config: Record<string, unknown>) {
			state.requests.push(config);
		}
		async promptAsync() {
			return state.promptResult;
		}
	}
	return {
		state,
		AuthRequest,
		ResponseType: { Code: "code" },
		makeRedirectUri: vi.fn(() => "anothertodo://auth/microsoft"),
		exchangeCodeAsync: vi.fn(async () => ({
			accessToken: "a1",
			refreshToken: "r1",
			expiresIn: 100,
		})),
		refreshAsync: vi.fn(async () => ({
			accessToken: "a2",
			refreshToken: undefined,
			expiresIn: undefined,
		})),
	};
});

vi.mock("expo-auth-session", () => session);

import { DesktopMicrosoftAuthorizer } from "../src/providers/microsoft/desktop-microsoft-authorizer";
import { ExpoMicrosoftAuthorizer } from "../src/providers/microsoft/expo-microsoft-authorizer";
import { ExpoMicrosoftAuthorizer as MacAuthorizer } from "../src/providers/microsoft/expo-microsoft-authorizer.macos";
import { ExpoMicrosoftAuthorizer as WindowsAuthorizer } from "../src/providers/microsoft/expo-microsoft-authorizer.windows";
import { MicrosoftIdentity } from "../src/providers/microsoft/microsoft-identity";
import { MicrosoftSession } from "../src/providers/microsoft/microsoft-session";
import { UnavailableMicrosoftAuthorizer } from "../src/providers/microsoft/unavailable-microsoft-authorizer";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { FakeMicrosoftAuthorizer, microsoftAccessToken } from "./support/fake-microsoft";
import { FixedClock } from "./support/fakes";

describe("MicrosoftIdentity", () => {
	it("recognizes Cognito users that signed in through Microsoft", () => {
		expect(MicrosoftIdentity.isMicrosoftAccount(microsoftAccessToken())).toBe(true);
		expect(MicrosoftIdentity.isMicrosoftAccount(microsoftAccessToken("Google_1"))).toBe(false);
		expect(MicrosoftIdentity.isMicrosoftAccount(microsoftAccessToken("local-user"))).toBe(false);
		expect(MicrosoftIdentity.isMicrosoftAccount("access-1")).toBe(false);
		expect(MicrosoftIdentity.isMicrosoftAccount("a.b.c")).toBe(false);
		const numeric = `x.${btoa(JSON.stringify({ username: 4 }))}.y`;
		expect(MicrosoftIdentity.isMicrosoftAccount(numeric)).toBe(false);
	});
});

describe("MicrosoftSession", () => {
	function make() {
		const storage = new MemoryKeyValueStore();
		const authorizer = new FakeMicrosoftAuthorizer();
		const clock = new FixedClock();
		return {
			storage,
			authorizer,
			clock,
			session: new MicrosoftSession(storage, authorizer, clock),
		};
	}

	it("has nothing to restore until tokens are adopted", async () => {
		const { session, storage } = make();
		expect(await session.restore()).toBe(false);
		await expect(session.accessToken()).rejects.toThrow("Not connected");
		await session.adopt({ accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 1e9 });
		const fresh = new MicrosoftSession(storage, new FakeMicrosoftAuthorizer(), new FixedClock());
		expect(await fresh.restore()).toBe(true);
		await storage.set("atd.msTokens", JSON.stringify({ accessToken: "a", expiresAt: 5 }));
		expect(await fresh.restore()).toBe(true);
		await storage.set("atd.msTokens", "{}");
		const other = new MicrosoftSession(storage, new FakeMicrosoftAuthorizer(), new FixedClock());
		expect(await other.restore()).toBe(false);
		await storage.set("atd.msTokens", "oops");
		expect(await other.restore()).toBe(false);
	});

	it("returns a valid token, refreshes an expired one and keeps the old refresh token", async () => {
		const { session, authorizer, clock } = make();
		await session.adopt({
			accessToken: "a",
			refreshToken: "r",
			expiresAt: clock.now().getTime() + 600_000,
		});
		expect(await session.accessToken()).toBe("a");
		authorizer.refreshed = {
			accessToken: "ms-access-2",
			refreshToken: null,
			expiresAt: clock.now().getTime() + 700_000,
		};
		clock.advance(600_000);
		expect(await session.accessToken()).toBe("ms-access-2");
		expect(authorizer.refreshCalls).toEqual(["r"]);
		clock.advance(10_000_000);
		await session.accessToken();
		expect(authorizer.refreshCalls).toEqual(["r", "r"]);
	});

	it("fails when expired without a refresh token and can be cleared", async () => {
		const { session, clock, storage } = make();
		await session.adopt({
			accessToken: "a",
			refreshToken: null,
			expiresAt: clock.now().getTime() - 1,
		});
		await expect(session.accessToken()).rejects.toThrow("expired");
		await session.clear();
		expect(await storage.get("atd.msTokens")).toBeNull();
	});
});

describe("Microsoft authorizers", () => {
	beforeEach(() => {
		session.state.promptResult = { type: "success", params: { code: "code-1" } };
		session.state.requests.length = 0;
	});

	const authorizer = () =>
		new ExpoMicrosoftAuthorizer(
			{ clientId: "ms-client", scheme: "anothertodo" },
			{ now: () => new Date(1_000) },
		);

	it("asks for the To Do permission with PKCE and exchanges the code", async () => {
		const tokens = await authorizer().authorize();
		expect(session.state.requests[0]).toMatchObject({
			clientId: "ms-client",
			scopes: ["openid", "offline_access", "Tasks.ReadWrite"],
			usePKCE: true,
		});
		expect(tokens).toEqual({ accessToken: "a1", refreshToken: "r1", expiresAt: 1_000 + 100_000 });
		expect(authorizer().available).toBe(true);
	});

	it("returns null when the user cancels and refreshes with defaults", async () => {
		session.state.promptResult = { type: "dismiss" };
		expect(await authorizer().authorize()).toBeNull();
		expect(await authorizer().refresh("r")).toEqual({
			accessToken: "a2",
			refreshToken: null,
			expiresAt: 1_000 + 3_600_000,
		});
	});

	it("signs in through the system browser on desktop", () => {
		expect(MacAuthorizer).toBe(DesktopMicrosoftAuthorizer);
		expect(WindowsAuthorizer).toBe(DesktopMicrosoftAuthorizer);
	});

	it("can be unavailable", async () => {
		const unavailable = new UnavailableMicrosoftAuthorizer();
		expect(unavailable.available).toBe(false);
		expect(await unavailable.authorize()).toBeNull();
		await expect(unavailable.refresh()).rejects.toThrow("not available");
	});
});
