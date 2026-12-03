import { ProviderIds } from "@atd/core";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { microsoftAccessToken } from "./support/fake-accounts";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import { renderApp } from "./support/render-app";

const GOOGLE = ProviderIds.derive("google", "primary");

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const gateway = new FakeCloudGateway();
	const app = await renderApp({
		...options,
		config: { cloudSync: true, ...options.config },
		cloudGateway: gateway,
	});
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

async function addToDevice(settings: ReturnType<typeof within>) {
	await press(settings.getByLabelText("Add an account"));
	await press(settings.getByLabelText("Add Google Tasks", { selector: "[role=menuitem]" }));
}

const hosted = (changes: Parameters<typeof FakeCloudGateway.account>[2] = {}) =>
	FakeCloudGateway.account("server-one", "google", { providerId: GOOGLE, ...changes });

describe("one connection for each account", () => {
	it("does not sign a device in to what the server already syncs", async () => {
		const { app, gateway } = await start();
		gateway.accounts = [hosted()];
		const settings = await openSettings();
		await addToDevice(settings);
		await vi.waitFor(() =>
			settings.getByText(
				"The server already syncs this Google Tasks account, so this device does not need to sign in to it.",
			),
		);
		expect(app.container.registry.get()).toEqual([]);
	});

	it("points out a device account the server also syncs", async () => {
		const { app, gateway } = await start();
		const settings = await openSettings();
		await addToDevice(settings);
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		gateway.accounts = [hosted()];
		await act(() => app.container.cloud.refresh());
		settings.getByText("The server also syncs this account, so this device does not need it.");
	});

	it("takes the device's copy away once the account is added to the server", async () => {
		const { app, gateway } = await start();
		const settings = await openSettings();
		await addToDevice(settings);
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		await press(settings.getByLabelText("Add Google Tasks to the server"));
		await vi.waitFor(() => expect(app.container.registry.get()).toEqual([]));
		expect(gateway.accounts).toHaveLength(1);
	});

	it("keeps the device's copy when the server cannot take the account", async () => {
		const { app, gateway } = await start();
		const settings = await openSettings();
		await addToDevice(settings);
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		vi.spyOn(gateway, "connect").mockRejectedValue(new Error("refused"));
		await press(settings.getByLabelText("Add Google Tasks to the server"));
		await vi.waitFor(() => settings.getByText("The server could not be reached. Try again."));
		expect(app.container.registry.get()).toHaveLength(1);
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

	it("does not offer Microsoft To Do when the server already syncs it", async () => {
		const gateway = new FakeCloudGateway();
		gateway.accounts = [FakeCloudGateway.account("ms", "microsoft")];
		const app = await renderApp({
			config: { cloudSync: true },
			cloudGateway: gateway,
			accessToken: microsoftAccessToken(),
		});
		stop = app.stop;
		await vi.waitFor(() => expect(gateway.calls).toContain("list"));
		await act(() => new Promise((resolve) => setTimeout(resolve)));
		expect(app.container.microsoftOffer.get()).toBe(false);
	});

	it("signs accounts in again from the macOS settings window", async () => {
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
		const { app, gateway } = await start();
		const rows = () => models.at(-1)!.sections.find((section) => section.key === "accounts")!.rows;
		const device = () => rows().find((row) => row.key === "accounts")!.accounts!;
		await send("accounts.add.google");
		await vi.waitFor(() => expect(device()).toHaveLength(1));
		const { id } = device()[0]!;
		app.services.status = 401;
		await act(() => app.container.accounts.syncNow());
		await vi.waitFor(() =>
			expect(device()[0]!.reconnectLabel).toBe("Sign in to Google Tasks again"),
		);
		app.services.status = 200;
		await send(`accounts.reconnect.${id}`);
		await vi.waitFor(() => expect(device()[0]!.reconnectLabel).toBeNull());
		gateway.accounts = [hosted({ status: "signInRequired" })];
		await act(() => app.container.cloud.refresh());
		const connect = vi.spyOn(gateway, "connect");
		await send("account.server-one.reconnect");
		await vi.waitFor(() => expect(connect).toHaveBeenCalled());
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});
});
