import { createContainer, type Container } from "../../src/container";
import type { BrowserSession } from "../../src/auth/browser-session";
import type { CloudAccountGateway } from "../../src/cloud/cloud-account-gateway";
import { FakeOAuthSignIn, FakeProviderServices } from "./fake-accounts";
import { NO_MOTION, type Motion } from "../../src/ui/motion";
import type { McpListener } from "../../src/mcp/mcp-listener";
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
	hosted: true,
	apiUrl: "https://api.test",
	authUrl: "https://auth.test",
	clientId: "client",
	realtimeUrl: "wss://realtime.test/dev",
	microsoftClientId: "ms-client",
	googleClientId: "google-client",
	googleClientSecret: "",
	scheme: "anothertodo",
	serverUrl: "https://api.test",
	authentication: "external",
	providers: [],
	notice: null,
	maxUploadBytes: 25 * 1024 * 1024,
	defaultSettings: null,
	presetThemes: true,
	providerLinks: true,
	cloudSync: false,
	accountSignIn: [],
	registration: false,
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
	readonly oauth: FakeOAuthSignIn;
	readonly services: FakeProviderServices;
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
	overrides: Partial<AppConfig> = {},
	server?: ServerControls,
	platform = "web",
	cloudGateway?: CloudAccountGateway,
	browserSession?: BrowserSession,
	mcpListener?: McpListener,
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
	const oauth = new FakeOAuthSignIn();
	const services = new FakeProviderServices();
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
			oauthSignIn: oauth,
			cloudGateway,
			browserSession,
			mcpListener,
			providerFetcher: services.fetcher,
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
		oauth,
		services,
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
