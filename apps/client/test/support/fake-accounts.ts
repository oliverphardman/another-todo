import type { Fetcher, OAuthTokens } from "@atd/core";
import type { OAuthSignIn, OAuthSignInRequest } from "../../src/accounts/oauth-sign-in";

export class FakeOAuthSignIn implements OAuthSignIn {
	result: OAuthTokens | null = {
		accessToken: "provider-access",
		refreshToken: "provider-refresh",
		expiresAt: Date.parse("2030-01-01T00:00:00Z"),
	};
	requests: OAuthSignInRequest[] = [];

	async authorize(request: OAuthSignInRequest): Promise<OAuthTokens | null> {
		this.requests.push(request);
		return this.result;
	}
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

export class FakeProviderServices {
	requests: string[] = [];
	status = 200;
	googleUser = "primary";
	private gate: Promise<void> | null = null;

	hold(gate: Promise<void>): void {
		this.gate = gate;
	}

	readonly fetcher: Fetcher = async (url, init) => {
		this.requests.push(`${init?.method ?? "GET"} ${url}`);
		await this.gate;
		if (this.status !== 200) {
			return json({}, this.status);
		}
		if (url.startsWith("https://graph.microsoft.com")) {
			return json({
				value: url.endsWith("/lists")
					? [{ id: "default", displayName: "Tasks", wellknownListName: "defaultList" }]
					: [],
			});
		}
		if (url.startsWith("https://api.todoist.com")) {
			if (url.endsWith("/user")) {
				return json({ id: "todoist-user" });
			}
			return url.includes("/projects")
				? json({ results: [{ id: "inbox", name: "Inbox", inbox_project: true }] })
				: json({ results: [], items: [] });
		}
		return json({ id: this.googleUser, items: [] });
	};
}

export function microsoftAccessToken(username = "Microsoft_abc123"): string {
	const encode = (value: unknown) =>
		btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	return `${encode({ alg: "none" })}.${encode({ username })}.signature`;
}
