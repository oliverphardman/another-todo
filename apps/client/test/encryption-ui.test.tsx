import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkError } from "../src/api/errors";
import { FilledRandom } from "../src/encryption/filled-random";
import { RecoveryKey } from "../src/encryption/recovery-key";
import { TextCipher } from "../src/encryption/text-cipher";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import { FakeEncryptionGateway } from "./support/fake-encryption-gateway";
import { renderApp } from "./support/render-app";

const random = new FilledRandom((array) => void array.set(randomBytes(array.length)));
let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
});

function lockedGateway() {
	const key = new Uint8Array(32).fill(1);
	const cipher = new TextCipher(key, random);
	const gateway = new FakeEncryptionGateway();
	gateway.current = { enabled: true, keyId: cipher.keyId, check: cipher.check() };
	return { gateway, key: RecoveryKey.format(key) };
}

async function start(
	gateway = new FakeEncryptionGateway(),
	options: Parameters<typeof renderApp>[0] = {},
) {
	const app = await renderApp({
		config: { encryption: true, cloudSync: true },
		encryptionGateway: gateway,
		cloudGateway: new FakeCloudGateway(),
		...options,
	});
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

describe("end-to-end encryption in settings", () => {
	it("turns on after a warning, shows the recovery key and hides what stops working", async () => {
		const gateway = new FakeEncryptionGateway();
		const app = await start(gateway);
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(screen.getByLabelText("Cancel"));
		expect(gateway.current.enabled).toBe(false);
		await press(settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(screen.getByLabelText("Turn on"));
		await vi.waitFor(() => screen.getByLabelText("Recovery key"));
		const shown = screen.getByLabelText("Recovery key").textContent;
		expect(shown).toBe(app.container.encryption.recoveryKey());
		expect(RecoveryKey.parse(shown)).not.toBeNull();
		await press(screen.getByLabelText("Done"));
		expect(screen.queryByLabelText("Recovery key")).toBeNull();
		expect(settings.queryByLabelText("Add Google Tasks to the server")).toBeNull();
		await press(settings.getByLabelText("Show recovery key"));
		fireEvent.keyDown(screen.getByLabelText("Recovery key"), { key: "Escape" });
		expect(screen.queryByLabelText("Recovery key")).toBeNull();
		await press(screen.getByLabelText("Close settings"));
		act(() => app.connectivity.setOnline(false));
		act(() => {
			app.container.store.select("tasks");
			app.container.store.addTask("Milk");
		});
		await press(screen.getByLabelText("Open Milk"));
		expect(screen.queryByLabelText("Add file")).toBeNull();
	});

	it("turns off after a warning", async () => {
		const gateway = new FakeEncryptionGateway();
		await start(gateway);
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(screen.getByLabelText("Turn on"));
		await vi.waitFor(() => screen.getByLabelText("Done"));
		await press(screen.getByLabelText("Done"));
		await press(settings.getByLabelText("Turn off end-to-end encryption…"));
		await press(screen.getByLabelText("Cancel"));
		expect(gateway.current.enabled).toBe(true);
		await press(settings.getByLabelText("Turn off end-to-end encryption…"));
		await press(screen.getByLabelText("Turn off"));
		await vi.waitFor(() => expect(gateway.current.enabled).toBe(false));
	});

	it("shows why it could not be turned on", async () => {
		const gateway = new FakeEncryptionGateway();
		await start(gateway);
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(settings.getByLabelText("Turn on end-to-end encryption…"));
		gateway.failure = new NetworkError();
		await press(screen.getByLabelText("Turn on"));
		await vi.waitFor(() =>
			settings.getByText("Wait until your changes have synced, then try again."),
		);
		expect(screen.queryByLabelText("Recovery key")).toBeNull();
	});

	it("asks a new device for the key and says so in the list", async () => {
		const { gateway, key } = lockedGateway();
		const app = await start(gateway);
		await act(() => app.container.sync.syncNow());
		screen.getByText("Your tasks are encrypted. Enter your recovery key in Settings.");
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Enter recovery key…"));
		await press(settings.getByLabelText("Enter recovery key…"));
		await press(screen.getByLabelText("Close without unlocking"));
		await press(settings.getByLabelText("Enter recovery key…"));
		fireEvent.change(screen.getByLabelText("Recovery key"), { target: { value: "wrong" } });
		await press(screen.getByLabelText("Unlock"));
		await vi.waitFor(() => settings.getByText("That is not the recovery key for this account."));
		await press(settings.getByLabelText("Enter recovery key…"));
		fireEvent.change(screen.getByLabelText("Recovery key"), { target: { value: key } });
		await press(screen.getByLabelText("Unlock"));
		await vi.waitFor(() => settings.getByText("End-to-end encryption is on."));
		expect(
			screen.queryByText("Your tasks are encrypted. Enter your recovery key in Settings."),
		).toBeNull();
	});

	it("explains a device that cannot make keys", async () => {
		await start(new FakeEncryptionGateway(), { secureRandom: null });
		const settings = await openSettings();
		await vi.waitFor(() =>
			settings.getByText(
				"This device cannot create a secure key. Turn encryption on from another device.",
			),
		);
		expect(settings.queryByLabelText("Turn on end-to-end encryption…")).toBeNull();
	});

	it("shows no key when there is none to show", async () => {
		const app = await start();
		const settings = await openSettings();
		await vi.waitFor(() => settings.getByLabelText("Turn on end-to-end encryption…"));
		vi.spyOn(app.container.encryption, "recoveryKey").mockReturnValue(null);
		await press(settings.getByLabelText("Turn on end-to-end encryption…"));
		await press(screen.getByLabelText("Turn on"));
		await vi.waitFor(() => settings.getByText("End-to-end encryption is on."));
		expect(screen.queryByLabelText("Recovery key")).toBeNull();
	});

	it("is offered in the macOS settings window", async () => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		let change!: (value: { key: string; value: string }) => void;
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (change = resolve)),
		};
		const { gateway } = lockedGateway();
		await start(gateway);
		const rows = () =>
			models.at(-1)!.sections.find((section) => section.key === "encryption")?.rows ?? [];
		await vi.waitFor(() => expect(rows().map((row) => row.key)).toContain("encryption.unlock"));
		await act(async () => change({ key: "encryption.unlock", value: "" }));
		fireEvent.change(screen.getByLabelText("Recovery key"), { target: { value: "wrong" } });
		await press(screen.getByLabelText("Unlock"));
		await vi.waitFor(() => expect(rows().map((row) => row.key)).toContain("encryption.error"));
		stop?.();
		stop = undefined;
		cleanup();
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});
});
