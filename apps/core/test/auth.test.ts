import { afterEach, describe, expect, it, vi } from "vitest";
import {
	RefreshingAccessToken,
	StaticAccessToken,
	type OAuthTokens,
} from "../src/auth/access-token";
import { OAuthTokenRefresher } from "../src/auth/oauth-token-refresher";
import { AuthRequiredError, ProviderUnavailableError } from "../src/errors";
import { FixedClock } from "./support/fakes";
import { json, recording } from "./support/http";

const clock = new FixedClock();
const now = clock.now().getTime();

const session = (tokens: Partial<OAuthTokens>, renewed: Partial<OAuthTokens> = {}) => {
	const saved: OAuthTokens[] = [];
	const refresh = vi.fn(async () => ({
		accessToken: "new",
		refreshToken: null,
		expiresAt: now + 3_600_000,
		...renewed,
	}));
	const source = new RefreshingAccessToken(
		{ accessToken: "old", refreshToken: "r1", expiresAt: now, ...tokens },
		{ refresh },
		clock,
		async (next) => {
			saved.push(next);
		},
	);
	return { source, refresh, saved };
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("access tokens", () => {
	it("hands out a fixed token", async () => {
		expect(await new StaticAccessToken("fixed").accessToken()).toBe("fixed");
	});

	it("uses a token until shortly before it expires", async () => {
		const { source, refresh } = session({ expiresAt: now + 61_000 });
		expect(await source.accessToken()).toBe("old");
		expect(refresh).not.toHaveBeenCalled();
	});

	it("renews an expiring token once, keeping the refresh token when none is returned", async () => {
		const { source, refresh, saved } = session({});
		expect(await Promise.all([source.accessToken(), source.accessToken()])).toEqual(["new", "new"]);
		expect(await source.accessToken()).toBe("new");
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(saved).toEqual([{ accessToken: "new", refreshToken: "r1", expiresAt: now + 3_600_000 }]);
	});

	it("keeps a rotated refresh token", async () => {
		const { source, saved } = session({}, { refreshToken: "r2" });
		await source.accessToken();
		expect(saved[0]!.refreshToken).toBe("r2");
	});

	it("asks for sign-in when there is nothing to renew with, and again next time", async () => {
		const { source } = session({ refreshToken: null });
		await expect(source.accessToken()).rejects.toBeInstanceOf(AuthRequiredError);
		await expect(source.accessToken()).rejects.toBeInstanceOf(AuthRequiredError);
	});
});

describe("OAuthTokenRefresher", () => {
	const client = { tokenUrl: "https://auth.test/token", clientId: "app" };

	it("posts a refresh grant and reads the tokens", async () => {
		const { calls, fetcher } = recording(async () =>
			json({ access_token: "a", refresh_token: "r", expires_in: 60 }),
		);
		const bodies: string[] = [];
		const refresher = new OAuthTokenRefresher(
			{ ...client, clientSecret: "s", scope: "one two" },
			clock,
			(url, init) => {
				bodies.push(init!.body as string);
				return fetcher(url);
			},
		);
		expect(await refresher.refresh("old")).toEqual({
			accessToken: "a",
			refreshToken: "r",
			expiresAt: now + 60_000,
		});
		expect(calls[0]!.url).toBe(client.tokenUrl);
		expect(Object.fromEntries(new URLSearchParams(bodies[0]))).toEqual({
			grant_type: "refresh_token",
			client_id: "app",
			refresh_token: "old",
			client_secret: "s",
			scope: "one two",
		});
	});

	it("assumes an hour and no new refresh token when told neither", async () => {
		vi.stubGlobal("fetch", async () => json({ access_token: "a" }));
		expect(await new OAuthTokenRefresher(client, clock).refresh("old")).toEqual({
			accessToken: "a",
			refreshToken: null,
			expiresAt: now + 3_600_000,
		});
	});

	it.each([
		[400, AuthRequiredError],
		[401, AuthRequiredError],
		[408, ProviderUnavailableError],
		[429, ProviderUnavailableError],
		[502, ProviderUnavailableError],
		[200, AuthRequiredError],
	])("translates a %i answer without tokens", async (status, expected) => {
		const refresher = new OAuthTokenRefresher(client, clock, async () => json({}, status));
		await expect(refresher.refresh("old")).rejects.toBeInstanceOf(expected);
	});

	it("treats a connection failure as temporary", async () => {
		const refresher = new OAuthTokenRefresher(client, clock, async () => {
			throw new TypeError("offline");
		});
		await expect(refresher.refresh("old")).rejects.toBeInstanceOf(ProviderUnavailableError);
	});
});

describe("OAuthTokenRefresher redeeming a code", () => {
	it("sends the code, its verifier and the client secret", async () => {
		const bodies: string[] = [];
		const refresher = new OAuthTokenRefresher(
			{ tokenUrl: "https://token.test", clientId: "id", clientSecret: "secret", scope: "all" },
			{ now: () => new Date(0) },
			async (_url, init) => {
				bodies.push(String(init?.body));
				return new Response(
					JSON.stringify({ access_token: "a", refresh_token: "r", id_token: "who" }),
				);
			},
		);
		expect(
			await refresher.redeem({ code: "c", codeVerifier: "v", redirectUri: "https://back.test" }),
		).toEqual({
			tokens: { accessToken: "a", refreshToken: "r", expiresAt: 3_600_000 },
			idToken: "who",
		});
		expect(Object.fromEntries(new URLSearchParams(bodies[0]))).toEqual({
			grant_type: "authorization_code",
			client_id: "id",
			client_secret: "secret",
			code: "c",
			code_verifier: "v",
			redirect_uri: "https://back.test",
		});
	});
});
