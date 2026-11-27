import { createContainer, type Container } from "../../src/container";
import { FakeMicrosoftAuthorizer } from "./fake-microsoft";
import { NO_MOTION, type Motion } from "../../src/ui/motion";
import { MemoryKeyValueStore } from "../../src/storage/key-value-store";
import type { AppConfig } from "../../src/config/app-config";
import type { ServerControls } from "../../src/config/server-session";
import {
	FakeAuthorizationServer,
	FakeShareGateway,
	FakeSocket,
	FixedClock,
	ManualConnectivity,
	FakePhotoGateway,
	FakeAttachmentGateway,
	FakeFilePicker,
	FakeReminderNotifier,
	FakePhotoPicker,
	RecordingPrinter,
	RecordingSoundPlayer,
	FakeImageSampler,
	FakeExportPlatform,
	SequenceIds,
} from "./fakes";

export const TEST_CONFIG: AppConfig = {
	apiUrl: "https://api.test",
	authUrl: "https://auth.test",
	clientId: "client",
	realtimeUrl: "wss://realtime.test/dev",
	microsoftClientId: "ms-client",
	scheme: "anothertodo",
	serverUrl: "https://api.test",
	authentication: "external",
	providers: [],
	notice: null,
	maxUploadBytes: 25 * 1024 * 1024,
	defaultSettings: null,
	presetThemes: true,
	providerLinks: true,
};

export interface TestContainer {
	readonly container: Container;
	readonly clock: FixedClock;
	readonly connectivity: ManualConnectivity;
	readonly authorizationServer: FakeAuthorizationServer;
	readonly sounds: RecordingSoundPlayer;
	readonly imageSampler: FakeImageSampler;
	readonly printer: RecordingPrinter;
	readonly exports: FakeExportPlatform;
	readonly photoGateway: FakePhotoGateway;
	readonly photoPicker: FakePhotoPicker;
	readonly attachmentGateway: FakeAttachmentGateway;
	readonly filePicker: FakeFilePicker;
	readonly reminderNotifier: FakeReminderNotifier;
	readonly shareGateway: FakeShareGateway;
	readonly microsoftAuthorizer: FakeMicrosoftAuthorizer;
	readonly graphRequests: string[];
	readonly sockets: FakeSocket[];
	readonly requests: { method: string; url: string; body: unknown }[];
	readonly tokenStore: MemoryKeyValueStore;
	readonly dataStore: MemoryKeyValueStore;
}

export function createTestContainer(
	respond: (method: string, url: string, body: unknown) => Response | Promise<Response> = () =>
		new Response(JSON.stringify({ tasks: [], lists: [], groups: [], settings: [] }), {
			status: 200,
		}),
	motion: Motion = NO_MOTION,
	microsoftAvailable = true,
	overrides: Partial<AppConfig> = {},
	server?: ServerControls,
	platform = "web",
): TestContainer {
	const clock = new FixedClock();
	const connectivity = new ManualConnectivity();
	const authorizationServer = new FakeAuthorizationServer();
	const sounds = new RecordingSoundPlayer();
	const imageSampler = new FakeImageSampler();
	const printer = new RecordingPrinter();
	const exports = new FakeExportPlatform();
	const photoGateway = new FakePhotoGateway();
	const photoPicker = new FakePhotoPicker();
	const attachmentGateway = new FakeAttachmentGateway();
	const filePicker = new FakeFilePicker();
	const reminderNotifier = new FakeReminderNotifier();
	const tokenStore = new MemoryKeyValueStore();
	const dataStore = new MemoryKeyValueStore();
	const requests: TestContainer["requests"] = [];
	const sockets: FakeSocket[] = [];
	const shareGateway = new FakeShareGateway();
	const microsoftAuthorizer = new FakeMicrosoftAuthorizer();
	microsoftAuthorizer.available = microsoftAvailable;
	const graphRequests: string[] = [];
	const container = createContainer(
		{ ...TEST_CONFIG, ...overrides },
		{
			platform,
			server,
			dataStore,
			tokenStore,
			connectivity,
			authorizationServer,
			sounds,
			imageSampler,
			printer,
			exportPlatform: exports,
			photoGateway,
			photoPicker,
			attachmentGateway,
			filePicker,
			reminderNotifier,
			clock,
			motion,
			shareGateway,
			microsoftAuthorizer,
			graphFetcher: async (url, init) => {
				graphRequests.push(`${init?.method ?? "GET"} ${url}`);
				const value = url.endsWith("/lists")
					? [{ id: "default", displayName: "Tasks", wellknownListName: "defaultList" }]
					: [];
				return new Response(JSON.stringify({ value }), { status: 200 });
			},
			sockets: (url) => {
				const socket = new FakeSocket(url);
				sockets.push(socket);
				return socket;
			},
			ids: new SequenceIds(),
			fetcher: async (input, init) => {
				const body =
					typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
				requests.push({ method: init?.method ?? "GET", url: input, body });
				return await respond(init?.method ?? "GET", input, body);
			},
		},
	);
	return {
		container,
		shareGateway,
		microsoftAuthorizer,
		graphRequests,
		sockets,
		clock,
		connectivity,
		authorizationServer,
		sounds,
		imageSampler,
		printer,
		exports,
		photoGateway,
		photoPicker,
		attachmentGateway,
		filePicker,
		reminderNotifier,
		requests,
		tokenStore,
		dataStore,
	};
}
