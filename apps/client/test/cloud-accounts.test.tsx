import type { ProviderCredentials } from "@atd/core";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountDirection } from "../src/accounts/account-registry";
import { ApiError, NetworkError } from "../src/api/errors";
import { AuthorizedHttp } from "../src/api/authorized-http";
import type { CloudAccount, CloudAccountGateway } from "../src/cloud/cloud-account-gateway";
import { HttpCloudAccountGateway } from "../src/cloud/http-cloud-account-gateway";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { renderApp } from "./support/render-app";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const gateway = new FakeCloudGateway();
	const app = await renderApp({ config: { cloudSync: true }, cloudGateway: gateway, ...options });
	stop = app.stop;
	return { app, gateway };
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

describe("HttpCloudAccountGateway", () => {
	it("calls the server's account routes", async () => {
		const calls: string[] = [];
		const gateway = new HttpCloudAccountGateway(
			new AuthorizedHttp(
				"https://api.test",
				{ getAccessToken: async () => "t" },
				async (url, init) => {
					calls.push(`${init!.method} ${url} ${init!.body ?? ""}`.trim());
					return init!.method === "DELETE"
						? new Response(null, { status: 204 })
						: new Response(JSON.stringify({ accounts: [] }));
				},
			),
		);
		await gateway.list();
		await gateway.connect("a", { kind: "todoist", token: "x" }, { receive: true, send: false });
		await gateway.change("a b", { send: true });
		await gateway.disconnect("a");
		await gateway.sync();
		expect(calls).toEqual([
			"GET https://api.test/accounts",
			'POST https://api.test/accounts {"id":"a","credentials":{"kind":"todoist","token":"x"},"receive":true,"send":false}',
			'PATCH https://api.test/accounts/a%20b {"send":true}',
			"DELETE https://api.test/accounts/a",
			"POST https://api.test/accounts/sync",
		]);
	});
});

async function addAccount(settings: ReturnType<typeof within>, name: string) {
	await press(settings.getByLabelText("Add an account"));
	await press(settings.getByLabelText(`Add ${name}`, { selector: "[role=menuitem]" }));
}

describe("accounts kept by the server", () => {
	it("are listed with their state, steered and removed", async () => {
		const { gateway } = await start();
		gateway.accounts = [
			FakeCloudGateway.account("one", "google", { status: "signInRequired" }),
			FakeCloudGateway.account("two", "google", { status: "failed" }),
		];
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Remove Google Tasks (2) on the server"));
		settings.getByText("Sign-in has expired. Remove this account and add it again.");
		settings.getByText("The last sync did not finish. It will be tried again.");
		await press(
			settings.getByLabelText("Send tasks and updates to Google Tasks (1) on the server"),
		);
		await press(
			settings.getByLabelText("Receive tasks and updates from Google Tasks (1) on the server"),
		);
		await press(settings.getByLabelText("Sync server accounts now"));
		await press(settings.getByLabelText("Remove Google Tasks (2) on the server"));
		await press(screen.getByLabelText("Remove account"));
		expect(gateway.calls).toContain('change:one:{"send":false}');
		expect(gateway.calls.some((call) => call.startsWith('change:one:{"receive"'))).toBe(true);
		expect(gateway.calls).toContain("sync");
		expect(gateway.calls).toContain("disconnect:two");
	});

	it("can be added straight to the server", async () => {
		const { app, gateway } = await start();
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks to the server"));
		await vi.waitFor(() => expect(gateway.accounts).toHaveLength(1));
		await press(settings.getByLabelText("Add Todoist to the server"));
		fireEvent.change(screen.getByLabelText("API token"), { target: { value: "secret" } });
		await press(screen.getByLabelText("Connect"));
		await vi.waitFor(() => expect(gateway.accounts).toHaveLength(2));
		expect(app.container.registry.get()).toEqual([]);
		app.oauth.result = null;
		await press(settings.getByLabelText("Add Google Tasks to the server"));
		await vi.waitFor(() => settings.getByText("Google Tasks could not be connected. Try again."));
	});

	it("takes over an account from the device", async () => {
		const { app, gateway } = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => settings.getByLabelText("Move Google Tasks to the server"));
		const { id } = app.container.registry.get()[0]!;
		gateway.failure = new ApiError(400, "The provider refused these credentials.");
		await press(settings.getByLabelText("Move Google Tasks to the server"));
		await vi.waitFor(() => settings.getByText("The provider refused these credentials."));
		expect(app.container.registry.get()).toHaveLength(1);
		gateway.failure = null;
		await press(settings.getByLabelText("Move Google Tasks to the server"));
		await vi.waitFor(() => expect(app.container.registry.get()).toEqual([]));
		expect(gateway.accounts.map((account) => account.id)).toEqual([id]);
		expect(await app.container.accounts.move("gone", app.container.cloud)).toBe(false);
	});

	it("says when the server cannot be reached", async () => {
		const { gateway } = await start();
		gateway.failure = new NetworkError();
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByText("The server could not be reached. Try again."));
		await press(screen.getByLabelText("Close settings"));
	});

	it("do not offer Microsoft To Do from a browser", async () => {
		await start();
		const settings = await openSettings();
		expect(settings.queryByLabelText("Add Microsoft To Do to the server")).toBeNull();
		await press(settings.getByLabelText("Add an account"));
		expect(settings.getByLabelText("Add Microsoft To Do")).toBeTruthy();
	});

	it("do offer Microsoft To Do from an app", async () => {
		await start({ platform: "android" });
		const settings = await openSettings();
		expect(settings.getByLabelText("Add Microsoft To Do to the server")).toBeTruthy();
	});

	it("are left out where the server cannot keep them", async () => {
		const { app, gateway } = await start({ config: { cloudSync: false } });
		app.container.cloud.start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => settings.getByLabelText("Google Tasks"));
		expect(settings.queryByLabelText("Move Google Tasks to the server")).toBeNull();
		expect(settings.queryByLabelText("Add Google Tasks to the server")).toBeNull();
		expect(gateway.calls).toEqual([]);
		app.container.cloud.stop();
	});

	it("are read when signing in and forgotten when signing out", async () => {
		const { app, gateway } = await start({ signedIn: false });
		gateway.accounts = [FakeCloudGateway.account("one", "todoist")];
		app.container.cloud.start();
		expect(app.container.cloud.get().accounts).toEqual([]);
		await act(() => app.container.auth.signIn());
		await vi.waitFor(() => expect(app.container.cloud.get().accounts).toHaveLength(1));
		await act(() => app.container.auth.signOut());
		expect(app.container.cloud.get().accounts).toEqual([]);
		gateway.failure = new Error("boom");
		await act(() => app.container.cloud.syncNow());
		expect(app.container.cloud.get().error).toEqual({ key: "cloud.unreachable" });
		app.container.cloud.stop();
		app.container.cloud.stop();
	});

	it("appear in the macOS settings window too", async () => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		let change!: (value: { key: string; value: string }) => void;
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (change = resolve)),
		};
		const keys = () =>
			models
				.at(-1)!
				.sections.find((section) => section.key === "accounts")!
				.rows.map((row) => row.key);
		const send = async (key: string) => {
			await act(async () => change({ key, value: "" }));
		};
		const { app, gateway } = await start();
		const device = () =>
			models
				.at(-1)!
				.sections.find((section) => section.key === "accounts")!
				.rows.find((row) => row.key === "accounts")!.accounts!;
		await send("accounts.add.google");
		await vi.waitFor(() => expect(device()[0]?.moveLabel).toBe("Move Google Tasks to the server"));
		await send(`accounts.move.${device()[0]!.id}`);
		await vi.waitFor(() => expect(keys()).toContain("cloud.sync"));
		await send("cloud.add.google");
		await vi.waitFor(() => expect(gateway.accounts).toHaveLength(2));
		await send("cloud.sync");
		const hosted = gateway.accounts[0]!.id;
		gateway.accounts[0] = { ...gateway.accounts[0]!, status: "failed" };
		await send("cloud.sync");
		await vi.waitFor(() => expect(keys()).toContain(`account.${hosted}.note`));
		await send(`account.${hosted}.receive`);
		await send(`account.${hosted}.send`);
		await vi.waitFor(() =>
			expect(gateway.calls.filter((call) => call.startsWith("change:")).length).toBe(2),
		);
		gateway.failure = new NetworkError();
		await send("cloud.sync");
		await vi.waitFor(() => expect(keys()).toContain("cloud.error"));
		expect(app.container.registry.get()).toEqual([]);
		stop?.();
		stop = undefined;
		cleanup();
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});

	it("keeps the chosen direction when connecting", async () => {
		const gateway = new FakeCloudGateway();
		const credentials: ProviderCredentials = { kind: "todoist", token: "t" };
		const direction: AccountDirection = { receive: false, send: true };
		const connect = vi.spyOn(gateway, "connect");
		const app = await renderApp({ config: { cloudSync: true }, cloudGateway: gateway });
		stop = app.stop;
		await act(() => app.container.cloud.connect(credentials, direction));
		expect(connect).toHaveBeenCalledWith(expect.any(String), credentials, direction);
		const listed: CloudAccount[] = await gateway.list();
		const typed: CloudAccountGateway = gateway;
		expect([listed.length, typed]).toHaveLength(2);
	});
});
