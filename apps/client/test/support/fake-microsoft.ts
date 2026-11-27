import type {
	MicrosoftAuthorizer,
	MicrosoftTokens,
} from "../../src/providers/microsoft/microsoft-authorizer";

export class FakeMicrosoftAuthorizer implements MicrosoftAuthorizer {
	available = true;
	result: MicrosoftTokens | null = {
		accessToken: "ms-access",
		refreshToken: "ms-refresh",
		expiresAt: Date.now() + 3_600_000,
	};
	refreshed: MicrosoftTokens | Error = {
		accessToken: "ms-access-2",
		refreshToken: null,
		expiresAt: Date.now() + 3_600_000,
	};
	authorizeCalls = 0;
	refreshCalls: string[] = [];

	async authorize(): Promise<MicrosoftTokens | null> {
		this.authorizeCalls += 1;
		return this.result;
	}

	async refresh(refreshToken: string): Promise<MicrosoftTokens> {
		this.refreshCalls.push(refreshToken);
		if (this.refreshed instanceof Error) {
			throw this.refreshed;
		}
		return this.refreshed;
	}
}

export function microsoftAccessToken(username = "Microsoft_abc123"): string {
	const encode = (value: unknown) =>
		btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	return `${encode({ alg: "none" })}.${encode({ username })}.signature`;
}
