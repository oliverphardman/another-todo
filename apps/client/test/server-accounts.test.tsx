import { ProviderIds, type SignedIn } from "@atd/core";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/errors";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { microsoftAccessToken } from "./support/fake-accounts";
import { FakeEncryptionGateway } from "./support/fake-encryption-gateway";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import { renderApp } from "./support/render-app";

const GOOGLE = ProviderIds.derive("google", "primary");
const both = { receive: true, send: true };
const google: SignedIn = {
	providerId: GOOGLE,
	credentials: {
		kind: "google",
		clientId: "google-client",
		tokens: { accessToken: "a", refreshToken: "r", expiresAt: 9e12 },
	},
};
const todoist: SignedIn = {
	providerId: "todoist-user",
	credentials: { kind: "todoist", token: "t" },
};
const microsoft: SignedIn = {
	providerId: "microsoft-user",
	credentials: {
		kind: "microsoft",
		clientId: "ms-client",
		tokens: { accessToken: "a", refreshToken: "r", expiresAt: 9e12 },
	},
};
const WAITING = "Not syncing until it is moved to the server.";
const UNSYNCED = "Not syncing, because this server cannot sync accounts.";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
	vi.restoreAllMocks();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const gateway = new FakeCloudGateway();
	const app = await renderApp({
		...options,
		config: { cloudSync: true, ...options.config },
		cloudGateway: gateway,
	});
	stop = app.stop;
	const home = app.container.serverAccounts;
	const watch = () => act(async () => app.container.accountHome.start());
	const resync = () => act(() => app.container.sync.syncNow());
	const reconnect = () => act(async () => app.connectivity.setOnline(true));
	const held = () => app.container.registry.get();
	const add = (signedIn: SignedIn) => act(() => app.container.registry.add(signedIn, both));
	return { app, gateway, home, watch, resync, reconnect, held, add };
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

const hosted = (changes: Parameters<typeof FakeCloudGateway.account>[2] = {}) =>
	FakeCloudGateway.account("server-one", "google", { providerId: GOOGLE, ...changes });

describe("accounts left on a device that connects to a server", () => {
	it("are handed to the server, which then syncs them alone", async () => {
		const { app, gateway, watch, held, add } = await start();
		const { id } = await add(google);
		await app.dataStore.set(`atd.links.${id}`, "{}");
		await watch();
		await vi.waitFor(() => expect(held()).toEqual([]));
		expect(gateway.accounts.map((account) => account.id)).toEqual([id]);
		expect(await app.dataStore.get(`atd.links.${id}`)).toBeNull();
		expect(await app.tokenStore.get(`atd.account.${id}`)).toBeNull();
		expect(app.services.requests).toEqual([]);
	});

	it("are only removed from the device when the server already holds them", async () => {
		const { gateway, watch, held, add } = await start();
		gateway.accounts = [hosted({ send: false })];
		await add(google);
		await watch();
		await vi.waitFor(() => expect(held()).toEqual([]));
		expect(gateway.accounts).toEqual([hosted({ send: false })]);
		expect(gateway.calls.some((call) => call.startsWith("connect:"))).toBe(false);
	});

	it("wait until the device's tasks have reached the server", async () => {
		let refusing = true;
		const { app, gateway, watch, resync, held, add } = await start({
			respond: (method) =>
				method !== "GET" && refusing
					? new Response(null, { status: 503 })
					: new Response(JSON.stringify({ tasks: [], lists: [], groups: [], settings: [] })),
		});
		await act(async () => void app.container.store.addTask("Mine"));
		await add(google);
		await watch();
		await resync();
		expect(gateway.accounts).toEqual([]);
		refusing = false;
		await resync();
		await vi.waitFor(() => expect(held()).toEqual([]));
		expect(app.container.database.get().outbox).toEqual([]);
	});

	it("wait until the server's accounts can be read", async () => {
		const { gateway, home, watch, resync, held, add } = await start();
		gateway.failure = new Error("down");
		await add(google);
		await watch();
		await act(() => home.handOver());
		expect(held()).toHaveLength(1);
		gateway.failure = null;
		await resync();
		await vi.waitFor(() => expect(held()).toEqual([]));
	});

	it("stay when refused, until moved by hand or the connection returns", async () => {
		const { gateway, home, watch, resync, reconnect, held, add } = await start();
		const refusal = vi
			.spyOn(gateway, "connect")
			.mockRejectedValue(new ApiError(400, "The provider refused these credentials."));
		await add(google);
		await watch();
		await vi.waitFor(() => expect(refusal).toHaveBeenCalledTimes(1));
		await resync();
		await act(() => home.handOver());
		expect(refusal).toHaveBeenCalledTimes(1);
		const settings = await openSettings();
		settings.getByText(WAITING);
		await press(settings.getByLabelText("Move Google Tasks to the server"));
		await vi.waitFor(() => expect(refusal).toHaveBeenCalledTimes(2));
		expect(held()).toHaveLength(1);
		refusal.mockRestore();
		await reconnect();
		await vi.waitFor(() => expect(held()).toEqual([]));
		expect(gateway.accounts).toHaveLength(1);
	});

	it("are left alone once watching stops", async () => {
		const { app, gateway, watch, resync, reconnect, add } = await start();
		await watch();
		await watch();
		await act(async () => app.container.accountHome.stop());
		await add(google);
		await resync();
		await reconnect();
		expect(gateway.accounts).toEqual([]);
	});

	it("cannot be moved without a record and a sign-in", async () => {
		const { app, home, held, add } = await start();
		const { id } = await add(google);
		await app.tokenStore.remove(`atd.account.${id}`);
		expect(await home.move(id)).toBe(false);
		expect(await home.move("gone")).toBe(false);
		expect(held()).toHaveLength(1);
	});

	it("are not synced by the app when the server cannot sync accounts, and can be removed", async () => {
		const { app, gateway, watch, resync, held, add } = await start({
			config: { cloudSync: false },
		});
		await add(google);
		await watch();
		await resync();
		const settings = await openSettings();
		settings.getByText(UNSYNCED);
		expect(settings.queryByLabelText("Move Google Tasks to the server")).toBeNull();
		expect(settings.queryByLabelText("Sync now")).toBeNull();
		expect(app.services.requests).toEqual([]);
		expect(gateway.calls).toEqual([]);
		await press(settings.getByLabelText("Remove Google Tasks"));
		await press(screen.getByLabelText("Remove account"));
		await vi.waitFor(() => expect(held()).toEqual([]));
	});

	it("are not synced by anyone while end-to-end encryption is on", async () => {
		const encryption = new FakeEncryptionGateway();
		const { app, gateway, home, watch, add } = await start({
			config: { encryption: true },
			encryptionGateway: encryption,
		});
		await act(() => app.container.encryption.enable());
		expect(app.container.encryption.get().phase).toBe("on");
		await add(google);
		await watch();
		await act(() => home.handOver());
		expect(home.syncs).toBe(false);
		expect(gateway.accounts).toEqual([]);
		expect(app.services.requests).toEqual([]);
	});

	it("cannot hand over a Microsoft sign-in made in a browser", async () => {
		const { gateway, watch, held, add } = await start();
		await add(microsoft);
		await add(todoist);
		await watch();
		await vi.waitFor(() => expect(held().map(({ kind }) => kind)).toEqual(["microsoft"]));
		expect(gateway.accounts.map(({ kind }) => kind)).toEqual(["todoist"]);
		const settings = await openSettings();
		settings.getByText("Not syncing. Add this account to the server from a mobile or desktop app.");
		expect(settings.queryByLabelText("Move Microsoft To Do to the server")).toBeNull();
	});
});

describe("signing in while connected to a server", () => {
	it("takes the device's copy away once the account is added to the server", async () => {
		const { gateway, held, add } = await start();
		await add(google);
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks to the server"));
		await vi.waitFor(() => expect(held()).toEqual([]));
		expect(gateway.accounts).toHaveLength(1);
	});

	it("keeps the device's copy when the server cannot take the account", async () => {
		const { gateway, held, add } = await start();
		await add(google);
		vi.spyOn(gateway, "connect").mockRejectedValue(new Error("refused"));
		const settings = await openSettings();
		await press(settings.getByLabelText("Add Google Tasks to the server"));
		await vi.waitFor(() => settings.getByText("Google Tasks could not be connected. Try again."));
		settings.getByText("The server could not be reached. Try again.");
		expect(held()).toHaveLength(1);
	});

	it("signs a server account in again under its id and direction", async () => {
		const { gateway } = await start();
		gateway.accounts = [hosted({ status: "signInRequired", send: false })];
		const connect = vi.spyOn(gateway, "connect");
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Sign in to Google Tasks on the server again"));
		await press(settings.getByLabelText("Sign in to Google Tasks on the server again"));
		await vi.waitFor(() => expect(connect).toHaveBeenCalled());
		expect(connect.mock.calls[0]![0]).toBe("server-one");
		expect(connect.mock.calls[0]![2]).toMatchObject({ receive: true, send: false });
	});

	it("sends someone elsewhere for a sign-in this app cannot make", async () => {
		const { gateway } = await start({ config: { googleClientId: "" } });
		gateway.accounts = [hosted({ status: "signInRequired" })];
		const settings = await openSettings();
		await vi.waitFor(() =>
			settings.getByText("Sign-in has expired. Sign in to it again from an app that can add it."),
		);
		expect(settings.queryByLabelText("Sign in to Google Tasks on the server again")).toBeNull();
	});

	it.each([
		["the server already syncs it", true],
		["the device still holds it", false],
	])("does not offer Microsoft To Do when %s", async (_case, onServer) => {
		const gateway = new FakeCloudGateway();
		gateway.accounts = onServer ? [FakeCloudGateway.account("ms", "microsoft")] : [];
		const app = await renderApp({
			config: { cloudSync: true },
			platform: "android",
			cloudGateway: gateway,
			accessToken: microsoftAccessToken(),
			saved: onServer
				? {}
				: {
						"atd.accounts": JSON.stringify([
							{ id: "ms", kind: "microsoft", receive: true, send: true },
						]),
					},
		});
		stop = app.stop;
		await vi.waitFor(() => expect(gateway.calls).toContain("list"));
		await act(() => new Promise((resolve) => setTimeout(resolve)));
		expect(app.container.microsoftOffer.get()).toBe(false);
	});

	it.each([
		["offers to move what the server can take", true],
		["only offers to remove what it cannot", false],
	])("in the macOS app, %s", async (_case, cloudSync) => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise(() => undefined),
		};
		const { add } = await start({
			platform: "macos",
			config: { cloudSync },
			saved: { "atd.settings": JSON.stringify({ rowStyle: "cozy" }) },
		});
		const { id } = await add(microsoft);
		const keys = () =>
			models
				.at(-1)!
				.sections.find((section) => section.key === "accounts")!
				.rows.map((row) => row.key);
		await vi.waitFor(() => expect(keys()).toContain(`waiting.${id}.remove`));
		expect(keys().includes(`waiting.${id}.move`)).toBe(cloudSync);
		expect(keys()).not.toContain("cloud.note");
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});

	it("steers server and waiting accounts from the macOS settings window", async () => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		let change!: (value: { key: string; value: string }) => void;
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (change = resolve)),
		};
		const send = async (key: string) => {
			await act(async () => change({ key, value: "" }));
		};
		const { gateway, held, add, app } = await start();
		const keys = () =>
			models
				.at(-1)!
				.sections.find((section) => section.key === "accounts")!
				.rows.map((row) => row.key);
		const first = await add(google);
		const second = await add(todoist);
		await vi.waitFor(() => expect(keys()).toContain(`waiting.${second.id}.move`));
		await send(`waiting.${first.id}.move`);
		await vi.waitFor(() => expect(held()).toHaveLength(1));
		await send(`waiting.${second.id}.remove`);
		await press(screen.getByLabelText("Remove account"));
		await vi.waitFor(() => expect(held()).toEqual([]));
		gateway.accounts = [hosted({ status: "signInRequired" })];
		await act(() => app.container.cloud.refresh());
		const connect = vi.spyOn(gateway, "connect");
		await send("account.server-one.reconnect");
		await vi.waitFor(() => expect(connect).toHaveBeenCalled());
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});
});
