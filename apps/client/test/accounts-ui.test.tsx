import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { microsoftAccessToken } from "./support/fake-accounts";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import { renderApp } from "./support/render-app";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const app = await renderApp({ ...options, config: { hosted: false, ...options.config } });
	stop = app.stop;
	return app;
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

const checked = (element: HTMLElement) => element.getAttribute("aria-checked");

async function addAccount(settings: ReturnType<typeof within>, name: string) {
	await press(settings.getByLabelText("Add an account"));
	await press(settings.getByLabelText(`Add ${name}`, { selector: "[role=menuitem]" }));
}

const tokenField = () => screen.getByLabelText("API token") as HTMLInputElement;

describe("accounts in settings", () => {
	it("adds a Todoist account from its API token", async () => {
		const app = await start();
		const settings = await openSettings();
		expect(settings.queryByLabelText("Minutes between syncs")).toBeNull();
		await addAccount(settings, "Todoist");
		await press(screen.getByLabelText("Connect"));
		fireEvent.keyDown(window, { key: "Enter" });
		expect(app.container.registry.get()).toEqual([]);
		fireEvent.change(tokenField(), { target: { value: "secret" } });
		await press(screen.getByLabelText("Connect"));
		await vi.waitFor(() => expect(settings.getByLabelText("Todoist")).toBeTruthy());
		expect(screen.queryByLabelText("API token")).toBeNull();
	});

	it("submits or dismisses the token prompt from the keyboard, button or backdrop", async () => {
		const app = await start();
		const settings = await openSettings();
		const open = () => addAccount(settings, "Todoist");
		await open();
		await press(screen.getByLabelText("Close without adding"));
		expect(screen.queryByLabelText("API token")).toBeNull();
		await open();
		await press(screen.getAllByLabelText("Dismiss dialog").at(-1)!);
		expect(screen.queryByLabelText("API token")).toBeNull();
		await open();
		fireEvent.keyDown(tokenField(), { key: "Escape" });
		expect(screen.queryByLabelText("API token")).toBeNull();
		await open();
		fireEvent.change(tokenField(), { target: { value: "secret" } });
		await act(async () => {
			fireEvent.keyDown(tokenField(), { key: "Enter" });
		});
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
	});

	it("says when an account could not be connected", async () => {
		const app = await start();
		app.services.status = 401;
		const settings = await openSettings();
		await addAccount(settings, "Todoist");
		fireEvent.change(tokenField(), { target: { value: "wrong" } });
		await press(screen.getByLabelText("Connect"));
		await vi.waitFor(() =>
			expect(settings.getByRole("alert").textContent).toBe(
				"Todoist could not be connected. Try again.",
			),
		);
	});

	it("numbers accounts of one kind and steers each on its own", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		app.services.googleUser = "second";
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(settings.getByLabelText("Google Tasks (2)")).toBeTruthy());
		const send = () => settings.getByLabelText("Send tasks and updates to Google Tasks (1)");
		await press(send());
		await press(settings.getByLabelText("Google Tasks (2)"));
		await press(settings.getByLabelText("Receive tasks and updates from Google Tasks (2)"));
		await press(settings.getByLabelText("Google Tasks (1)"));
		await vi.waitFor(() => expect(checked(send())).toBe("false"));
		expect(
			app.container.registry.get().map(({ receive, send: sends }) => [receive, sends]),
		).toEqual([
			[true, false],
			[false, true],
		]);
	});

	it("takes a whole number of minutes between syncs, separately for each account", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		app.services.googleUser = "second";
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(2));
		const field = () => settings.getByLabelText("Minutes between syncs") as HTMLInputElement;
		const enter = (value: string) => {
			fireEvent.change(field(), { target: { value } });
			fireEvent.keyDown(field(), { key: "Enter" });
		};
		expect(field().value).toBe("2");
		enter("1x5");
		await vi.waitFor(() =>
			expect(app.container.registry.get().map((account) => account.intervalMinutes)).toEqual([
				15,
				undefined,
			]),
		);
		enter("");
		expect(field().value).toBe("15");
		fireEvent.change(field(), { target: { value: "0" } });
		fireEvent.blur(field());
		await vi.waitFor(() => expect(field().value).toBe("1"));
		enter("99999");
		await vi.waitFor(() => expect(field().value).toBe("1440"));
		await press(settings.getByLabelText("Google Tasks (2)"));
		expect(field().value).toBe("2");
	});

	it("syncs one account on request and shows Syncing with a spinner while it runs", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => settings.getByLabelText("Sync now"));
		expect(settings.queryByRole("progressbar")).toBeNull();
		let release!: () => void;
		app.services.hold(new Promise<void>((resolve) => (release = resolve)));
		await press(settings.getByLabelText("Sync now"));
		await vi.waitFor(() => settings.getByLabelText("Syncing"));
		expect(settings.getByLabelText("Syncing").getAttribute("aria-disabled")).toBe("true");
		expect(settings.getByRole("progressbar")).toBeTruthy();
		release();
		await vi.waitFor(() => settings.getByLabelText("Sync now"));
		expect(settings.queryByRole("progressbar")).toBeNull();
	});

	it("starts with an empty list and a minus button that does nothing", async () => {
		const app = await start();
		const settings = await openSettings();
		settings.getByText("No accounts yet. Use the plus button to add one.");
		expect(settings.getByLabelText("Remove selected account").getAttribute("aria-disabled")).toBe(
			"true",
		);
		await press(settings.getByLabelText("Remove selected account"));
		expect(app.container.registry.get()).toEqual([]);
		await press(settings.getByLabelText("Add an account"));
		expect(settings.getAllByRole("menuitem").length).toBeGreaterThan(1);
		await press(settings.getByLabelText("Add an account"));
		expect(settings.queryByRole("menu")).toBeNull();
	});

	it("removes an account only after asking", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => settings.getByLabelText("Google Tasks"));
		await press(settings.getByLabelText("Remove selected account"));
		await press(screen.getByLabelText("Cancel"));
		expect(app.container.registry.get()).toHaveLength(1);
		await press(settings.getByLabelText("Remove selected account"));
		await press(screen.getByLabelText("Remove account"));
		await vi.waitFor(() => expect(app.container.registry.get()).toEqual([]));
	});

	it("shows why an account is not syncing", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		app.services.status = 401;
		await act(() => app.container.accounts.syncNow());
		await vi.waitFor(() =>
			settings.getByText("Sign-in has expired. Sign in again to keep syncing."),
		);
	});

	it("signs an expired account in again, keeping its place and settings", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		const [before] = app.container.registry.get();
		app.services.status = 401;
		await act(() => app.container.accounts.syncNow());
		const again = () => settings.getByLabelText("Sign in to Google Tasks again");
		await vi.waitFor(again);
		app.services.status = 200;
		app.services.googleUser = "someone else";
		await press(again());
		await vi.waitFor(() =>
			settings.getByText(
				"That is a different Google Tasks account. Sign in to the one you are reconnecting.",
			),
		);
		app.services.googleUser = "primary";
		await press(again());
		await vi.waitFor(() =>
			expect(settings.queryByLabelText("Sign in to Google Tasks again")).toBeNull(),
		);
		expect(app.container.registry.get()).toEqual([before]);
	});

	it("keeps one connection when the same account is added twice", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		app.oauth.requests.length = 0;
		await addAccount(settings, "Google Tasks");
		await vi.waitFor(() => expect(app.oauth.requests).toHaveLength(1));
		await act(() => app.container.accounts.syncNow());
		expect(app.container.registry.get()).toHaveLength(1);
	});

	it("explains which accounts cannot be added here", async () => {
		await start({ config: { googleClientId: "" } });
		const settings = await openSettings();
		await press(settings.getByLabelText("Add an account"));
		expect(settings.queryByLabelText("Add Google Tasks")).toBeNull();
		expect(
			settings.getByText(
				"Google Tasks cannot be added here. Try a desktop or mobile app, or set up a client ID.",
			),
		).toBeTruthy();
	});

	it("turns syncing with the server on and off in each direction", async () => {
		const app = await start({ config: { hosted: true } });
		const settings = await openSettings();
		await press(settings.getByLabelText("Receive tasks and updates from the server"));
		await press(settings.getByLabelText("Send tasks and updates to the server"));
		expect(app.container.settings.get().server).toEqual({ receive: false, send: false });
	});

	it("steers accounts from the macOS settings window", async () => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		let change!: (value: { key: string; value: string }) => void;
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (change = resolve)),
		};
		const send = async (key: string, value = "") => {
			await act(async () => change({ key, value }));
		};
		const app = await start();
		const device = () =>
			models
				.at(-1)!
				.sections.find((section) => section.key === "accounts")!
				.rows.find((row) => row.key === "accounts")!.accounts!;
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
		await send(`accounts.send.${id}`, "false");
		await vi.waitFor(() => expect(device()[0]!.send).toBe(false));
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});

	it("accepts the token with Enter outside the field", async () => {
		const app = await start();
		const settings = await openSettings();
		await addAccount(settings, "Todoist");
		fireEvent.change(tokenField(), { target: { value: "secret" } });
		await act(async () => {
			fireEvent.keyDown(window, { key: "Enter" });
		});
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
	});
});

describe("the Microsoft To Do offer", () => {
	const microsoft = {
		accessToken: microsoftAccessToken(),
		platform: "android",
		config: { hosted: true, cloudSync: true },
	};

	it("adds the account to the server when accepted", async () => {
		const gateway = new FakeCloudGateway();
		const app = await start({ ...microsoft, cloudGateway: gateway });
		await vi.waitFor(() => screen.getByLabelText("Sync"));
		await press(screen.getByLabelText("Sync"));
		await vi.waitFor(() => expect(gateway.accounts.map(({ kind }) => kind)).toEqual(["microsoft"]));
		expect(app.container.registry.get()).toEqual([]);
	});

	it("is not repeated once declined", async () => {
		const app = await start({ ...microsoft, cloudGateway: new FakeCloudGateway() });
		await vi.waitFor(() => screen.getByLabelText("Not now"));
		await press(screen.getByLabelText("Not now"));
		expect(app.container.registry.get()).toEqual([]);
		expect(await app.dataStore.get("atd.msPrefs")).toBe("declined");
	});
});
