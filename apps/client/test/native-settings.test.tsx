import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../src/i18n/i18n-context";
import { DesktopSettingsBridge } from "../src/ui/desktop-settings-bridge";
import {
	NativeSettings,
	type NativeSettingsBridge,
	type NativeSettingsChange,
	type NativeSettingsModel,
	type NativeSettingsRow,
} from "../src/ui/native-settings";
import { nativeSettingsBridge as defaultBridge } from "../src/ui/native-settings-bridge";
import { nativeSettingsBridge as macBridge } from "../src/ui/native-settings-bridge.macos";
import { NativeSettingsPlaceholder } from "../src/ui/native-settings-sync";
import { renderApp } from "./support/render-app";

class FakeWindow implements NativeSettingsBridge {
	models: NativeSettingsModel[] = [];
	private waiting: ((change: NativeSettingsChange | null) => void) | null = null;

	isAvailable(): boolean {
		return true;
	}

	show(model: NativeSettingsModel): void {
		this.models.push(model);
	}

	nextChange(): Promise<NativeSettingsChange | null> {
		return new Promise((resolve) => (this.waiting = resolve));
	}

	async change(key: string, value: string): Promise<void> {
		await act(async () => this.waiting!({ key, value }));
	}

	async nothing(): Promise<void> {
		await act(async () => this.waiting!(null));
	}

	get shown(): NativeSettingsModel {
		return this.models.at(-1)!;
	}

	row(key: string): NativeSettingsRow {
		return this.shown.sections.flatMap((section) => section.rows).find((row) => row.key === key)!;
	}
}

const originalBridge = NativeSettings.bridge;
const originalPlatform = Platform.OS;
let native: FakeWindow;
let stop: (() => void) | undefined;

beforeEach(() => {
	Platform.OS = "macos";
	native = new FakeWindow();
	NativeSettings.bridge = native;
});

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
	NativeSettings.bridge = originalBridge;
	Platform.OS = originalPlatform;
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const app = await renderApp(options);
	stop = app.stop;
	act(() => app.connectivity.setOnline(false));
	await act(async () => undefined);
	return app;
}

describe("the macOS settings window", () => {
	it("describes every section in order, ending with logging out", async () => {
		await start();
		expect(native.shown.sections.map((section) => section.title)).toEqual([
			"General",
			"Appearance",
			"Accounts",
			"ATD Server",
			"Lists",
			"My Day",
			"Export",
			"",
		]);
		expect(native.row("preview")).toMatchObject({
			label: "Example task",
			detail: "Tasks · Today",
			height: 52,
		});
		expect(native.row("serverUrl")).toMatchObject({
			value: "https://api.test",
			enabled: false,
		});
		expect(native.row("accounts")).toBeUndefined();
		expect(native.row("cloud.intro").label).toBe(
			"This server cannot sync accounts, and apps connected to a server do not sync them either.",
		);
		expect(native.row("server.send")).toMatchObject({ kind: "toggle", value: "true" });
		expect(native.shown.sections.at(-1)!.rows).toEqual([
			{ kind: "button", key: "account", label: "Log Out" },
		]);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("applies what is changed there and shows the result", async () => {
		const app = await start();
		const settings = app.container.settings;
		await native.change("completionSound", "false");
		await native.change("confirmDelete", "false");
		expect(settings.get()).toMatchObject({ completionSound: false, confirmDelete: false });
		expect(native.row("completionSound").value).toBe("false");
		expect(native.row("confirmDelete").value).toBe("false");
		await native.change("rowStyle", "compact");
		expect(native.row("preview").height).toBe(44);
		expect(native.row("menuPreview")).toMatchObject({ value: "compact", height: 28 });
		await native.change("menuStyle", "cozy");
		expect(native.row("menuStyle").value).toBe("cozy");
		expect(native.row("menuPreview")).toMatchObject({
			label: "My Day",
			value: "cozy",
			height: 44,
		});
		await native.change("addTaskPosition", "bottom");
		await native.change("list.planned", "false");
		await native.change("myDay.yesterday", "true");
		await native.change("myDay.dueToday", "false");
		expect(settings.get()).toMatchObject({
			rowStyle: "compact",
			menuStyle: "cozy",
			addTaskPosition: "bottom",
			lists: { planned: false },
			myDay: { yesterday: true, dueToday: false },
		});
		expect(native.row("list.planned").value).toBe("false");
		await native.change("rowStyle", "cozy");
		await native.change("menuStyle", "compact");
		await native.change("addTaskPosition", "top");
		expect(settings.get()).toMatchObject({
			rowStyle: "cozy",
			menuStyle: "compact",
			addTaskPosition: "top",
		});
	});

	it("ignores read only and unknown rows", async () => {
		const app = await start();
		const connect = vi.spyOn(app.container.linking, "link");
		await native.change("serverUrl", "https://elsewhere.test");
		await native.change("nothing", "true");
		await native.nothing();
		expect(connect).not.toHaveBeenCalled();
		expect(native.row("serverUrl").value).toBe("https://api.test");
	});

	it("turns syncing with the server on and off in each direction", async () => {
		const app = await start();
		await native.change("server.receive", "false");
		await native.change("server.send", "false");
		expect(app.container.settings.get().server).toEqual({ receive: false, send: false });
		expect(native.row("server.send").value).toBe("false");
	});

	it("adds an account, steers it and removes it", async () => {
		const app = await start({ config: { hosted: false, googleClientId: "" } });
		expect(native.row("accounts")).toMatchObject({
			kind: "accounts",
			label: "Accounts",
			detail: "No accounts yet. Use the plus button to add one.",
			accounts: [],
			strings: { add: "Add an account", remove: "Remove selected account", syncing: "Syncing" },
		});
		expect(native.row("accounts").offers).toContainEqual({
			kind: "todoist",
			label: "Add Todoist",
			note: null,
		});
		expect(native.row("accounts").offers).toContainEqual({
			kind: "google",
			label: "Add Google Tasks",
			note: "Google Tasks cannot be added here. Try a desktop or mobile app, or set up a client ID.",
		});
		await native.change("accounts.add.microsoft", "");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		const { id } = app.container.registry.get()[0]!;
		const listed = () => native.row("accounts").accounts![0]!;
		await vi.waitFor(() => expect(listed().title).toBe("Microsoft To Do"));
		expect(listed()).toMatchObject({
			receiveLabel: "Receive tasks and updates from Microsoft To Do",
			sendLabel: "Send tasks and updates to Microsoft To Do",
			reconnectLabel: null,
			receive: true,
			send: true,
			intervalMinutes: 2,
			syncing: false,
		});
		await native.change(`accounts.send.${id}`, "false");
		await native.change(`accounts.receive.${id}`, "false");
		await vi.waitFor(() => expect(listed().receive).toBe(false));
		await native.change(`accounts.receive.${id}`, "true");
		await native.change(`accounts.interval.${id}`, "30");
		await native.change(`accounts.interval.${id}`, "soon");
		await vi.waitFor(() => expect(listed().intervalMinutes).toBe(30));
		await act(async () => app.connectivity.setOnline(true));
		const requests = app.services.requests.length;
		await native.change(`accounts.sync.${id}`, "");
		await vi.waitFor(() => expect(app.services.requests.length).toBeGreaterThan(requests));
		await native.change("accounts.add.unknown", "");
		await native.change("accounts.unknown.nobody", "");
		await native.change(`accounts.unknown.${id}`, "");
		await native.change(`accounts.remove.${id}`, "");
		await act(async () => {
			screen.getByLabelText("Remove account").click();
		});
		await vi.waitFor(() => expect(app.container.registry.get()).toEqual([]));
	});

	it("reports an account that could not be connected or synced", async () => {
		const app = await start({ config: { hosted: false } });
		app.oauth.result = null;
		await native.change("accounts.add.microsoft", "");
		await vi.waitFor(() =>
			expect(native.row("accounts.failure").label).toBe(
				"Microsoft To Do could not be connected. Try again.",
			),
		);
		app.oauth.result = { accessToken: "a", refreshToken: null, expiresAt: 4_000_000_000_000 };
		await native.change("accounts.add.microsoft", "");
		await vi.waitFor(() => expect(app.container.registry.get()).toHaveLength(1));
		app.services.status = 503;
		await act(async () => app.connectivity.setOnline(true));
		await act(() => app.container.accounts.syncNow());
		await vi.waitFor(() =>
			expect(native.row("accounts").accounts![0]!.detail).toBe(
				"The last sync did not finish. It will be tried again.",
			),
		);
	});

	it("logs out, then asks to sign in again", async () => {
		const logOut = vi.fn(async () => undefined);
		const app = await start({
			server: {
				enforced: false,
				change: async () => undefined,
				connectServer: () => undefined,
				uploaded: async () => undefined,
				logOut,
			},
		});
		await native.change("account", "");
		await vi.waitFor(() => expect(logOut).toHaveBeenCalledTimes(1));
		expect(app.container.auth.get()).toBe("signedOut");
		expect(native.shown.sections[0]!.rows[0]!.label).toBe("Sign in to change settings");
	});

	it("has no account button where there is nothing to leave", async () => {
		await start({
			config: { authentication: "none" },
			server: {
				enforced: true,
				change: async () => undefined,
				connectServer: () => undefined,
				uploaded: async () => undefined,
				logOut: async () => undefined,
			},
		});
		expect(native.shown.sections.map((section) => section.key)).not.toContain("account");
	});

	it("stops listening if the native side fails", async () => {
		const failing = vi.fn(async () => {
			throw new Error("gone");
		});
		native.nextChange = failing;
		await start();
		expect(failing).toHaveBeenCalledTimes(1);
	});

	it("says why it is empty before anyone signs in", () => {
		render(
			<I18nProvider>
				<NativeSettingsPlaceholder />
			</I18nProvider>,
		);
		expect(native.shown.sections[0]!.rows[0]!.label).toBe("Sign in to change settings");
	});
});

describe("settings bridges", () => {
	it("are unavailable away from macOS or without the native module", async () => {
		expect(defaultBridge.isAvailable()).toBe(false);
		defaultBridge.show({ sections: [] });
		expect(await defaultBridge.nextChange()).toBeNull();
		expect(macBridge.isAvailable()).toBe(false);
		expect(new DesktopSettingsBridge(null).isAvailable()).toBe(false);
	});

	it("pass the window and its changes through the native module", async () => {
		const show = vi.fn();
		const bridge = new DesktopSettingsBridge({
			show,
			nextChange: async () => ({ key: "k", value: "v" }),
		});
		expect(bridge.isAvailable()).toBe(true);
		bridge.show({ sections: [] });
		expect(show).toHaveBeenCalledWith('{"sections":[]}');
		expect(await bridge.nextChange()).toEqual({ key: "k", value: "v" });
	});

	it("agree on names between the module and the SwiftUI window", () => {
		const read = (path: string) => readFileSync(resolve("macos", path), "utf8");
		const module = read("AnotherToDoSystem/AnotherToDoSettings.mm");
		const view = read("AnotherToDo-macOS/SettingsView.swift");
		for (const name of ["ATDSettingsModel", "ATDSettingsChange"]) {
			expect(module).toContain(`@"${name}"`);
			expect(view).toContain(`Notification.Name("${name}")`);
		}
		expect(read("AnotherToDo-macOS/AppDelegate.swift")).toContain(
			"Settings {\n      SettingsView()",
		);
		expect(read("AnotherToDo.xcodeproj/project.pbxproj")).toContain(
			"SettingsView.swift in Sources",
		);
	});
});
