import { describe, expect, it } from "vitest";
import { AuthRequiredError } from "../src/errors";
import { MirrorFailures } from "../src/mirror/mirror-failure";
import type { ProviderCredentials } from "../src/providers/provider-credentials";
import { ProviderSignIn, type ProviderSource } from "../src/providers/provider-sign-in";
import { ProviderFactory } from "../src/providers/provider-factory";
import { SERVICES_BY_PROVIDER } from "../src/providers/provider-services";
import { FakeTodoistServer } from "./support/fake-todoist-server";
import { FixedClock } from "./support/fakes";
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

describe("account addresses", () => {
	it("records the address of a provider that tells it", async () => {
		const server = new FakeTodoistServer();
		server.email = "me@example.com";
		const source = new ProviderFactory(new FixedClock(), server.fetcher);
		expect((await ProviderSignIn.verify(source, credentials)).upn).toBe("me@example.com");
		server.email = undefined;
		expect(await ProviderSignIn.verify(source, credentials)).not.toHaveProperty("upn");
	});

	it("lists what each provider offers", () => {
		expect(SERVICES_BY_PROVIDER).toEqual({
			microsoft: ["authentication", "tasks"],
			google: ["authentication", "tasks"],
			todoist: ["tasks"],
		});
	});
});

describe("MirrorFailures", () => {
	it("separates an expired sign-in from any other failure", () => {
		expect(MirrorFailures.of(new AuthRequiredError())).toBe("signInRequired");
		expect(MirrorFailures.of(new Error("offline"))).toBe("failed");
	});
});
