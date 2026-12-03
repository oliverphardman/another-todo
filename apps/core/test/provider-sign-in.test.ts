import { describe, expect, it } from "vitest";
import { AuthRequiredError } from "../src/errors";
import { MirrorFailures } from "../src/mirror/mirror-failure";
import type { ProviderCredentials } from "../src/providers/provider-credentials";
import { ProviderSignIn, type ProviderSource } from "../src/providers/provider-sign-in";
import { InMemoryProvider } from "./support/in-memory-provider";

const credentials: ProviderCredentials = { kind: "todoist", token: "old" };

describe("ProviderSignIn", () => {
	it("tells which account the credentials belong to", async () => {
		const provider = new InMemoryProvider();
		const signedIn = await ProviderSignIn.verify({ create: () => provider }, credentials);
		expect(signedIn).toEqual({ providerId: await provider.identify(), credentials });
	});

	it("keeps credentials renewed while checking them", async () => {
		const renewed: ProviderCredentials = { kind: "todoist", token: "new" };
		const source: ProviderSource = {
			create: (_credentials, persist) => {
				const provider = new InMemoryProvider();
				const identify = provider.identify.bind(provider);
				provider.identify = async () => {
					await persist!(renewed);
					return identify();
				};
				return provider;
			},
		};
		expect((await ProviderSignIn.verify(source, credentials)).credentials).toBe(renewed);
	});
});

describe("MirrorFailures", () => {
	it("separates an expired sign-in from any other failure", () => {
		expect(MirrorFailures.of(new AuthRequiredError())).toBe("signInRequired");
		expect(MirrorFailures.of(new Error("offline"))).toBe("failed");
	});
});
