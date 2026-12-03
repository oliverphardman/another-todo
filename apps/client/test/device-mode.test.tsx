import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppConfigReader, DEVICE } from "../src/config/app-config";
import { ServerSession, ServerSessions } from "../src/config/server-session";
import { ServerSettings } from "../src/config/server-settings";
import { ServerInfoLoader } from "../src/config/server-info";
import { createContainer } from "../src/container";
import { I18nProvider } from "../src/i18n/i18n-context";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalData } from "../src/storage/local-data";
import { LocalDatabase } from "../src/storage/local-database";
import { LocalSyncEngine } from "../src/sync/local-sync-engine";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { About } from "../src/ui/about";
import { AboutSync } from "../src/ui/about-sync";
import { ServerGate } from "../src/ui/server-gate";
import { ThemeProvider } from "../src/ui/theme-context";
import { ManualConnectivity, taskData } from "./support/fakes";
import { ownedData } from "./support/owned-data";
import { renderApp } from "./support/render-app";
import { TEST_CONFIG } from "./support/test-container";

const BUILD = AppConfigReader.read({}, "android", undefined, undefined);
const DEVICE_CONFIG = AppConfigReader.onDevice(BUILD);

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	cleanup();
	vi.unstubAllGlobals();
});

async function start(options: Parameters<typeof renderApp>[0] = {}) {
	const app = await renderApp({ config: DEVICE_CONFIG, ...options });
	stop = app.stop;
	return app;
}

function addTask(title: string): void {
	const input = screen.getByLabelText("Add a Task");
	fireEvent.change(input, { target: { value: title } });
	fireEvent.keyDown(input, { key: "Enter" });
}

const press = async (element: HTMLElement) => {
	await act(async () => {
		fireEvent.click(element);
	});
};

describe("using the app without a server", () => {
	it("signs in by itself and never calls a server", async () => {
		const app = await start();
		addTask("Milk");
		await act(() => app.container.sync.syncNow());
		expect(screen.getByLabelText("Open Milk")).toBeTruthy();
		expect(app.container.database.get().outbox).toEqual([]);
		expect(app.requests).toEqual([]);
		app.container.realtime.start();
		app.container.photos.start();
		await app.container.photos.refresh();
		await app.container.attachments.show("any");
		expect(app.sockets).toEqual([]);
		expect(app.requests).toEqual([]);
		app.container.realtime.stop();
	});

	it("leaves no sign-in behind for a server connected later", async () => {
		const app = await start();
		await act(() => app.container.auth.signIn());
		expect(await app.tokenStore.get("atd.tokens")).toBeNull();
	});

	it("keeps saving while there is no connection", async () => {
		const app = await start();
		act(() => app.connectivity.setOnline(false));
		addTask("Offline");
		await act(() => app.container.sync.syncNow());
		expect(app.container.database.get().outbox).toEqual([]);
		expect(app.container.sync.get().phase).toBe("idle");
	});

	it("leaves out what only a server provides", async () => {
		const app = await start();
		addTask("Milk");
		await press(screen.getByLabelText("Open Milk"));
		expect(screen.queryByLabelText("Add file")).toBeNull();
		await press(screen.getByLabelText("List options"));
		await press(screen.getByLabelText("Change Theme…"));
		expect(screen.queryByLabelText("Upload a photo as a theme")).toBeNull();
		await press(screen.getByLabelText("Close theme"));
		act(() => {
			app.container.store.addList("Home");
		});
		fireEvent.contextMenu(screen.getByLabelText("Home", { selector: "[role=button]" }));
		expect(screen.getByLabelText("Rename List")).toBeTruthy();
		expect(screen.queryByLabelText("Share List")).toBeNull();
	});

	it("offers to connect a server instead of logging out", async () => {
		const connectServer = vi.fn();
		await start({
			server: {
				enforced: false,
				change: async () => undefined,
				connectServer,
				uploaded: async () => undefined,
				logOut: async () => undefined,
			},
		});
		await press(screen.getByLabelText("Settings", { selector: "[role=button]" }));
		const settings = within(screen.getByRole("dialog", { name: "Settings" }));
		expect(settings.queryByLabelText("Server URL")).toBeNull();
		expect(settings.queryByLabelText("Log Out")).toBeNull();
		await press(settings.getByLabelText("Connect to an ATD Server…"));
		expect(connectServer).toHaveBeenCalledTimes(1);
	});

	it("offers the same from the macOS settings window", async () => {
		const original = { bridge: NativeSettings.bridge, platform: Platform.OS };
		const models: NativeSettingsModel[] = [];
		let change!: (value: { key: string; value: string }) => void;
		Platform.OS = "macos";
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (change = resolve)),
		};
		const connectServer = vi.fn();
		await start({
			server: {
				enforced: false,
				change: async () => undefined,
				connectServer,
				uploaded: async () => undefined,
				logOut: async () => undefined,
			},
		});
		await act(async () => change({ key: "server.connect", value: "" }));
		expect(connectServer).toHaveBeenCalledTimes(1);
		expect(models.at(-1)!.sections.find((section) => section.key === "server")!.rows).toHaveLength(
			2,
		);
		stop?.();
		stop = undefined;
		cleanup();
		NativeSettings.bridge = original.bridge;
		Platform.OS = original.platform;
	});

	it("builds a container whose default server controls do nothing", async () => {
		const container = createContainer(TEST_CONFIG, { platform: "web" });
		container.server.connectServer();
		await container.server.change();
		await container.server.uploaded("x");
		await container.server.logOut();
		expect(container.server.enforced).toBe(true);
	});

	it("tells the server session once everything has reached the server", async () => {
		const uploaded = vi.fn(async () => undefined);
		const app = await renderApp({
			server: {
				enforced: false,
				change: async () => undefined,
				connectServer: () => undefined,
				uploaded,
				logOut: async () => undefined,
			},
		});
		stop = app.stop;
		await vi.waitFor(() => expect(uploaded).toHaveBeenCalledWith("https://api.test"));
	});
});

describe("LocalSyncEngine", () => {
	it("reports success and clears what was queued, once", async () => {
		const database = new LocalDatabase(new MemoryKeyValueStore());
		const engine = new LocalSyncEngine(database);
		expect(await engine.sync()).toEqual({ outcome: "synced", rejected: 0 });
		const before = database.get();
		await engine.sync();
		expect(database.get()).toBe(before);
		expect(new ManualConnectivity().isOnline()).toBe(true);
	});
});

describe("moving from this device to a server", () => {
	it("queues everything on the device to be created there", async () => {
		const data = new MemoryKeyValueStore();
		const database = new LocalDatabase(data);
		await database.apply(() => ({
			version: 1,
			groups: [{ id: "g", name: "G", createdAt: "x", position: 1 }],
			lists: [
				{ id: "l", name: "L", createdAt: "x", groupId: "g", position: 5 },
				{ id: "m", name: "M", createdAt: "x" },
			],
			tasks: [taskData({ id: "t", listId: "l" })],
			settings: [{ id: "l", sort: null, hideCompleted: true, theme: null }],
			outbox: [],
		}));
		await LocalData.upload(data);
		const again = new LocalDatabase(data);
		await again.load();
		expect(again.get().outbox.map((operation) => operation.kind)).toEqual([
			"createGroup",
			"createList",
			"setListGroup",
			"moveList",
			"createList",
			"createTask",
			"putSettings",
		]);
		expect(new Set(again.get().outbox.map((operation) => operation.opId)).size).toBe(7);
		await again.apply((snapshot) => ({
			...snapshot,
			outbox: [...snapshot.outbox, { kind: "deleteTask", opId: "later", taskId: "gone" }],
		}));
		await LocalData.upload(data);
		const repeated = new LocalDatabase(data);
		await repeated.load();
		expect(repeated.get().outbox).toHaveLength(8);
		expect(repeated.get().outbox.at(-1)).toMatchObject({ opId: "later" });
	});

	it("keeps the device's data until it has all arrived", async () => {
		const store = new MemoryKeyValueStore();
		const discard = vi.fn(async () => undefined);
		const upload = vi.fn(async () => undefined);
		const settings = new ServerSettings(store, null, ownedData(discard, upload));
		await settings.chooseDevice();
		expect(await settings.current()).toBe(DEVICE);
		await settings.claim(DEVICE);
		await settings.claim("https://wrong.example.com");
		await settings.claim("https://right.example.com");
		expect(upload).toHaveBeenCalledTimes(2);
		await settings.claim(DEVICE);
		expect(discard).not.toHaveBeenCalled();
		await settings.claim("https://right.example.com");
		await settings.uploaded("https://right.example.com");
		await settings.uploaded("https://other.example.com");
		await settings.claim("https://right.example.com");
		expect(discard).not.toHaveBeenCalled();
		await settings.claim("https://other.example.com");
		expect(discard).toHaveBeenCalledTimes(1);
	});

	it("is a choice at first start, and can be returned to from the server prompt", async () => {
		const data = new MemoryKeyValueStore();
		const session = ServerSessions.create(BUILD, data, new MemoryKeyValueStore());
		await session.start();
		render(
			<ThemeProvider scheme="light">
				<I18nProvider>
					<ServerGate session={session}>{(config) => <>{`ready ${config.hosted}`}</>}</ServerGate>
				</I18nProvider>
			</ThemeProvider>,
		);
		await waitFor(() => screen.getByLabelText("Use without a server"), { timeout: 4000 });
		await press(screen.getByLabelText("Use without a server"));
		await waitFor(() => screen.getByText("ready false"));
		expect(await data.get("atd.serverUrl")).toBe(DEVICE);
		const later = ServerSessions.create(BUILD, data, new MemoryKeyValueStore());
		await later.start();
		expect(later.get().status).toBe("ready");
		act(() => session.connectServer());
		expect(session.get()).toEqual({ status: "needsUrl", invalid: false });
		await session.uploaded("x");
		expect(session).toBeInstanceOf(ServerSession);
	});

	it("takes the device's tasks along and forgets the server address on About", async () => {
		const describe_ = vi.fn();
		const original = About.bridge;
		About.bridge = { describe: describe_ };
		const data = new MemoryKeyValueStore();
		const session = ServerSessions.create(
			BUILD,
			data,
			new MemoryKeyValueStore(),
			new ServerInfoLoader(async () => new Response('{"authentication":"none"}')),
		);
		render(
			<I18nProvider>
				<AboutSync session={session} />
			</I18nProvider>,
		);
		await act(() => session.useDevice());
		expect(describe_).toHaveBeenLastCalledWith(expect.objectContaining({ serverUrl: null }));
		await new LocalDatabase(data).apply((snapshot) => ({
			...snapshot,
			tasks: [taskData({ id: "t" })],
		}));
		await act(() => session.connect("todo.example.com"));
		const database = new LocalDatabase(data);
		await database.load();
		expect(database.get().outbox).toMatchObject([{ kind: "createTask" }]);
		About.bridge = original;
	});
});
