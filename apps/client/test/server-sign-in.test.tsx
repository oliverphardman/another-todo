import { Base64Url, Sha256 } from "@atd/core";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerLinker } from "../src/accounts/account-linker";
import { AccountLinking } from "../src/accounts/account-linking";
import { ServerSignIn } from "../src/accounts/server-sign-in";
import type { AuthorizedHttp } from "../src/api/authorized-http";
import { ApiError } from "../src/api/errors";
import { HttpCloudAccountGateway } from "../src/cloud/http-cloud-account-gateway";
import { SystemRandom } from "../src/domain/random";
import { microsoftAccessToken } from "./support/fake-accounts";
import { FakeBrowserSession } from "./support/fake-browser-session";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import { renderApp, type RenderOptions } from "./support/render-app";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

function serverSignIn(browser = new FakeBrowserSession()) {
	return new ServerSignIn({
		apiUrl: "https://api.test",
		kinds: ["microsoft"],
		browser,
		random: new SystemRandom(),
	});
}

async function start(options: RenderOptions = {}) {
	const gateway = new FakeCloudGateway();
	const browser = new FakeBrowserSession();
	const app = await renderApp({
		platform: "web",
		...options,
		config: { cloudSync: true, accountSignIn: ["microsoft", "google"], googleClientId: "" },
		cloudGateway: gateway,
		browser,
	});
	stop = app.stop;
	return { app, gateway, browser };
}

const press = async (element: HTMLElement) => {
	await act(async () => {
		fireEvent.click(element);
	});
};

async function openSettings() {
	await press(screen.getByLabelText("Settings", { selector: "[role=button]" }));
	return within(screen.getByRole("dialog", { name: "Settings" }));
}

describe("ServerSignIn", () => {
	it("opens the server's sign-in with a challenge only this app can answer", async () => {
		const browser = new FakeBrowserSession();
		const subject = serverSignIn(browser);
		expect(subject.offers("microsoft")).toBe(true);
		expect(subject.offers("google")).toBe(false);
		const authorization = (await subject.authorize("microsoft"))!;
		expect(authorization).toMatchObject({ kind: "microsoft", code: "granted" });
		const url = new URL(browser.visited[0]!);
		expect(url.origin + url.pathname).toBe("https://api.test/auth/accounts/microsoft/start");
		expect(url.searchParams.get("redirect_uri")).toBe(browser.redirectUri);
		expect(url.searchParams.get("code_challenge")).toBe(
			Base64Url.encode(Sha256.digest(new TextEncoder().encode(authorization.codeVerifier))),
		);
		expect(browser.visited[0]).not.toContain(authorization.codeVerifier);
	});

	it("fails a link nobody can make", async () => {
		const linking = new AccountLinking([], { holds: async () => false });
		expect(linking.available("microsoft")).toBe(false);
		expect(await linking.link({ kind: "microsoft" })).toBe("failed");
	});

	it.each([null, "error=sign_in_failed"])("gives up when the browser returns %s", async (back) => {
		const browser = new FakeBrowserSession();
		browser.fragment = back;
		expect(await serverSignIn(browser).authorize("microsoft")).toBeNull();
	});

	it("fails a link the server does not offer or the browser cannot make", async () => {
		const browser = new FakeBrowserSession();
		const adopt = vi.fn(async () => "done" as const);
		const linker = new ServerLinker(serverSignIn(browser), { adopt });
		expect(await linker.link({ kind: "todoist" })).toBe("failed");
		browser.failure = new Error("blocked");
		expect(await linker.link({ kind: "microsoft" })).toBe("failed");
		browser.failure = null;
		browser.fragment = null;
		expect(await linker.link({ kind: "microsoft" })).toBe("failed");
		expect(adopt).not.toHaveBeenCalled();
	});
});

describe("adding accounts through the server's sign-in", () => {
	it("hands the server the code, and removes the copy waiting on this device", async () => {
		const { app, gateway } = await start();
		gateway.identity = "same-person";
		await act(() =>
			app.container.registry.add(
				{
					providerId: "same-person",
					credentials: {
						kind: "microsoft",
						clientId: "old",
						tokens: { accessToken: "a", refreshToken: "r", expiresAt: 9e12 },
					},
				},
				{ receive: true, send: true },
			),
		);
		const settings = await openSettings();
		settings.getByText("Not syncing. Add this account to the server again below.");
		expect(settings.queryByText(/from a mobile or desktop app/)).toBeNull();
		await press(settings.getByLabelText("Add Microsoft To Do to the server"));
		await vi.waitFor(() => expect(app.container.registry.get()).toEqual([]));
		expect(gateway.calls.some((call) => /^authorize:.+:microsoft:granted$/.test(call))).toBe(true);
		expect(app.container.cloud.get().accounts).toHaveLength(1);
	});

	it("signs an account on the server in again under its id and direction", async () => {
		const { app, gateway } = await start();
		gateway.accounts = [
			FakeCloudGateway.account("held", "google", { status: "signInRequired", send: false }),
		];
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Sign in to Google Tasks on the server again"));
		await press(settings.getByLabelText("Sign in to Google Tasks on the server again"));
		await vi.waitFor(() => expect(gateway.calls).toContain("authorize:held:google:granted"));
		expect(app.container.cloud.get().accounts).toMatchObject([{ id: "held", send: false }]);
	});

	it("reports what the server refused", async () => {
		const { app, gateway } = await start();
		gateway.failure = new ApiError(400, "The sign-in could not be completed. Try again.");
		expect(await act(() => app.container.linking.link({ kind: "google" }))).toBe("failed");
		expect(app.container.cloud.get().error).toEqual({
			message: "The sign-in could not be completed. Try again.",
		});
	});

	it("offers to sync the account someone signed in to the server with", async () => {
		const { app, gateway } = await start({ accessToken: microsoftAccessToken("Google_42") });
		await vi.waitFor(() => screen.getByText("Sync with Google Tasks?"));
		await press(screen.getByLabelText("Sync"));
		await vi.waitFor(() => expect(app.container.cloud.get().accounts).toHaveLength(1));
		expect(await app.dataStore.get("atd.googlePrefs")).toBe("enabled");
		expect(gateway.accounts[0]!.kind).toBe("google");
	});

	it("sends the code to the server's accounts", async () => {
		const request = vi.fn(async () => FakeCloudGateway.account("a", "google"));
		const gateway = new HttpCloudAccountGateway({ request } as unknown as AuthorizedHttp);
		const authorization = { kind: "google", code: "c", codeVerifier: "v" } as const;
		await gateway.authorize("a", authorization, { receive: true, send: false });
		expect(request).toHaveBeenCalledWith("POST", "/accounts", {
			id: "a",
			authorization,
			receive: true,
			send: false,
		});
	});
});
