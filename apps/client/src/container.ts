import { AuthorizedHttp, type Fetcher } from "./api/authorized-http";
import type { AttachmentGateway, FilePicker } from "./attachments/attachment-gateway";
import { ExpoFilePicker } from "./attachments/expo-file-picker";
import { HttpAttachmentGateway } from "./attachments/http-attachment-gateway";
import { TaskAttachments } from "./attachments/task-attachments";
import { ExpoPhotoPicker } from "./photos/expo-photo-picker";
import { HttpPhotoGateway } from "./photos/http-photo-gateway";
import { HttpShareGateway } from "./shares/http-share-gateway";
import type { ShareGateway } from "./shares/share-gateway";
import { ExpoMicrosoftAuthorizer } from "./providers/microsoft/expo-microsoft-authorizer";
import { GraphClient, type GraphFetcher } from "./providers/microsoft/graph-client";
import { LegacyMicrosoftLinks } from "./providers/microsoft/legacy-microsoft-links";
import { MicrosoftTodoProvider } from "./providers/microsoft/microsoft-todo-provider";
import type { MicrosoftAuthorizer } from "./providers/microsoft/microsoft-authorizer";
import { UnavailableMicrosoftAuthorizer } from "./providers/microsoft/unavailable-microsoft-authorizer";
import { MicrosoftSession } from "./providers/microsoft/microsoft-session";
import { MicrosoftSyncService } from "./providers/microsoft/microsoft-sync-service";
import { createImageSampler } from "./photos/create-image-sampler";
import type { ImageSampler } from "./photos/image-sampler";
import { PhotoLibrary } from "./photos/photo-library";
import { PRESET_PHOTOS, type PresetPhoto } from "./photos/preset-photos";
import { PhotoTones } from "./photos/photo-tones";
import type { PhotoGateway, PhotoPicker } from "./photos/photo-gateway";
import { createExportPlatform } from "./export/export-platform";
import { Exporter, type ExportPlatform } from "./export/exporter";
import { ExpoListPrinter } from "./print/expo-list-printer";
import type { ListPrinter } from "./print/list-print-document";
import { createReminderNotifier } from "./reminders/reminder-notifier-factory";
import type { ReminderNotifier } from "./reminders/reminder-notifier";
import { ReminderService } from "./reminders/reminder-service";
import { PreferredSoundPlayer } from "./audio/preferred-sound-player";
import { ExpoSoundPlayer } from "./audio/expo-sound-player";
import type { SoundPlayer } from "./audio/sound-player";
import { AnotherToDoProvider } from "./providers/another-todo/another-todo-provider";
import { AuthenticationService } from "./auth/authentication-service";
import type { AuthorizationServer } from "./auth/authorization-server";
import type { BrowserSession } from "./auth/browser-session";
import { ExpoBrowserSession } from "./auth/expo-browser-session";
import { NoAuthorizationServer } from "./auth/no-authorization-server";
import { PasswordAuthorizationServer } from "./auth/password-authorization-server";
import { ExpoAuthorizationServer } from "./auth/expo-authorization-server";
import { TokenRepository } from "./auth/token-repository";
import type { AppConfig } from "./config/app-config";
import type { ServerControls } from "./config/server-session";
import { RandomIdGenerator, SystemClock, type Clock, type IdGenerator } from "./domain/ports";
import { AppSettings } from "./state/app-settings";
import { NetInfoConnectivity, type Connectivity } from "./state/connectivity";
import { PaneWidths } from "./state/pane-widths";
import { STANDARD_MOTION, type Motion } from "./ui/motion";
import { TodoStore } from "./state/todo-store";
import { AsyncStorageKeyValueStore } from "./storage/async-storage-key-value-store";
import type { KeyValueStore } from "./storage/key-value-store";
import { LocalDatabase } from "./storage/local-database";
import { createTokenStore } from "./storage/token-store";
import { RealtimeClient, type SocketFactory, type SocketLike } from "./sync/realtime-client";
import { SyncCoordinator } from "./sync/sync-coordinator";
import { LinkLedger } from "./sync/link-ledger";
import { ProviderMirror } from "./sync/provider-mirror";
import { SyncEngine } from "./sync/sync-engine";

export interface Container {
	readonly platform: string;
	readonly config: AppConfig;
	readonly server: ServerControls;
	readonly auth: AuthenticationService;
	readonly database: LocalDatabase;
	readonly store: TodoStore;
	readonly sync: SyncCoordinator;
	readonly photos: PhotoLibrary;
	readonly presetPhotos: readonly PresetPhoto[];
	readonly photoTones: PhotoTones;
	readonly attachments: TaskAttachments;
	readonly reminders: ReminderService;
	readonly printer: ListPrinter;
	readonly exporter: Exporter;
	readonly paneWidths: PaneWidths;
	readonly settings: AppSettings;
	readonly shares: ShareGateway;
	readonly microsoft: MicrosoftSyncService;
	readonly motion: Motion;
	readonly realtime: RealtimeClient;
}

export interface ContainerOverrides {
	readonly platform: string;
	readonly server?: ServerControls;
	readonly dataStore?: KeyValueStore;
	readonly tokenStore?: KeyValueStore;
	readonly connectivity?: Connectivity;
	readonly authorizationServer?: AuthorizationServer;
	readonly browserSession?: BrowserSession;
	readonly fetcher?: Fetcher;
	readonly authFetcher?: Fetcher;
	readonly clock?: Clock;
	readonly ids?: IdGenerator;
	readonly sounds?: SoundPlayer;
	readonly photoGateway?: PhotoGateway;
	readonly imageSampler?: ImageSampler;
	readonly photoPicker?: PhotoPicker;
	readonly attachmentGateway?: AttachmentGateway;
	readonly filePicker?: FilePicker;
	readonly reminderNotifier?: ReminderNotifier;
	readonly printer?: ListPrinter;
	readonly exportPlatform?: ExportPlatform;
	readonly shareGateway?: ShareGateway;
	readonly microsoftAuthorizer?: MicrosoftAuthorizer;
	readonly graphFetcher?: GraphFetcher;
	readonly motion?: Motion;
	readonly sockets?: SocketFactory;
}

export function createContainer(config: AppConfig, overrides: ContainerOverrides): Container {
	const clock = overrides.clock ?? new SystemClock();
	const ids = overrides.ids ?? new RandomIdGenerator();
	const dataStore = overrides.dataStore ?? new AsyncStorageKeyValueStore();
	const tokenStore = overrides.tokenStore ?? createTokenStore(overrides.platform);
	const now = () => clock.now().getTime();
	const authorizationServer = createAuthorizationServer(
		config,
		now,
		overrides.authFetcher,
		overrides.browserSession,
	);
	const auth = new AuthenticationService(
		overrides.authorizationServer ?? authorizationServer,
		new TokenRepository(tokenStore),
		clock,
		config.authentication === "none",
	);
	const database = new LocalDatabase(dataStore);
	const provider = new AnotherToDoProvider(
		new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher),
		config.providerLinks,
	);
	const connectivity = overrides.connectivity ?? new NetInfoConnectivity();
	const sync = new SyncCoordinator(new SyncEngine(database, provider), connectivity, clock, auth);
	const photos = new PhotoLibrary(
		overrides.photoGateway ??
			new HttpPhotoGateway(
				new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher),
				overrides.fetcher,
			),
		overrides.photoPicker ?? new ExpoPhotoPicker(),
		auth,
		config.maxUploadBytes,
	);
	const attachments = new TaskAttachments(
		overrides.attachmentGateway ??
			new HttpAttachmentGateway(
				new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher),
				overrides.fetcher,
			),
		overrides.filePicker ?? new ExpoFilePicker(),
		config.maxUploadBytes,
	);
	const settings = new AppSettings(dataStore, config.defaultSettings);
	const store = new TodoStore(
		database,
		ids,
		clock,
		sync,
		new PreferredSoundPlayer(overrides.sounds ?? new ExpoSoundPlayer(), settings),
		settings,
	);
	attachments.subscribe(() => {
		const { taskId, items, busy, error } = attachments.get();
		if (taskId !== null && busy === "idle" && error === null) {
			store.noteAttachments(taskId, items.length > 0);
		}
	});
	const reminders = new ReminderService(
		overrides.reminderNotifier ?? createReminderNotifier(),
		store,
		clock,
	);
	const authorizer =
		overrides.microsoftAuthorizer ?? createMicrosoftAuthorizer(config, overrides.platform, clock);
	const microsoftSession = new MicrosoftSession(tokenStore, authorizer, clock);
	const microsoftMirror = new ProviderMirror(
		store,
		new MicrosoftTodoProvider(new GraphClient(microsoftSession, overrides.graphFetcher)),
		new LinkLedger(dataStore, "atd.links.microsoft", new LegacyMicrosoftLinks(dataStore)),
		ids,
		clock,
	);
	const microsoft = new MicrosoftSyncService(
		auth,
		authorizer,
		microsoftSession,
		microsoftMirror,
		dataStore,
		connectivity,
		settings,
		() => sync.syncNow(),
	);
	return {
		platform: overrides.platform,
		settings,
		config,
		server: overrides.server ?? {
			enforced: true,
			change: async () => undefined,
			logOut: async () => undefined,
		},
		auth,
		database,
		store,
		microsoft,
		sync,
		photos,
		presetPhotos: config.presetThemes ? PRESET_PHOTOS : [],
		photoTones: new PhotoTones(overrides.imageSampler ?? createImageSampler()),
		attachments,
		reminders,
		printer: overrides.printer ?? new ExpoListPrinter(),
		exporter: new Exporter(overrides.exportPlatform ?? createExportPlatform(), store, clock),
		paneWidths: new PaneWidths(dataStore),
		shares:
			overrides.shareGateway ??
			new HttpShareGateway(new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher)),
		motion: overrides.motion ?? STANDARD_MOTION,
		realtime: new RealtimeClient(
			config.realtimeUrl,
			auth,
			connectivity,
			sync,
			overrides.sockets ?? ((url) => new WebSocket(url) as SocketLike),
		),
	};
}

function createMicrosoftAuthorizer(
	config: AppConfig,
	platform: string,
	clock: Clock,
): MicrosoftAuthorizer {
	if (platform === "web" && config.authentication !== "external") {
		return new UnavailableMicrosoftAuthorizer();
	}
	return new ExpoMicrosoftAuthorizer(
		{ clientId: config.microsoftClientId, scheme: config.scheme },
		clock,
	);
}

function createAuthorizationServer(
	config: AppConfig,
	now: () => number,
	fetcher: Fetcher | undefined,
	browser: BrowserSession | undefined,
): AuthorizationServer {
	switch (config.authentication) {
		case "none":
			return new NoAuthorizationServer();
		case "password":
			return new PasswordAuthorizationServer({
				apiUrl: config.apiUrl,
				now,
				fetcher,
				browser: browser ?? new ExpoBrowserSession(config.scheme),
			});
		case "external":
			return new ExpoAuthorizationServer({
				authUrl: config.authUrl,
				clientId: config.clientId,
				scheme: config.scheme,
				now,
			});
	}
}
