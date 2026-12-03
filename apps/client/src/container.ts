import {
	SystemClock,
	type Clock,
	ProviderFactory,
	type Fetcher as ProviderFetcher,
	type IdGenerator,
} from "@atd/core";
import {
	AccountAuthorizers,
	BrowserAccountAuthorizer,
	TodoistAccountAuthorizer,
	UnavailableAccountAuthorizer,
	type AccountAuthorizer,
} from "./accounts/account-authorizer";
import { AccountKeys } from "./accounts/account-keys";
import { AccountRegistry } from "./accounts/account-registry";
import type { AccountHome } from "./accounts/account-home";
import { AccountLinking } from "./accounts/account-linking";
import { AccountSignIn } from "./accounts/account-sign-in";
import { ServerAccountHome } from "./accounts/server-account-home";
import { AccountSync } from "./accounts/account-sync";
import { ExpoOAuthSignIn } from "./accounts/expo-oauth-sign-in";
import { LEGACY_ACCOUNT_ID, LegacyMicrosoftAccount } from "./accounts/legacy-microsoft-account";
import { LegacyMicrosoftLinks } from "./accounts/legacy-microsoft-links";
import { LinkLedger } from "./accounts/link-ledger";
import { MicrosoftOffer } from "./accounts/microsoft-offer";
import type { OAuthSignIn } from "./accounts/oauth-sign-in";
import { TodoStoreHub } from "./accounts/todo-store-hub";
import { AuthorizedHttp, type Fetcher } from "./api/authorized-http";
import type { AttachmentGateway, FilePicker } from "./attachments/attachment-gateway";
import { ExpoFilePicker } from "./attachments/expo-file-picker";
import { HttpAttachmentGateway } from "./attachments/http-attachment-gateway";
import { TaskAttachments } from "./attachments/task-attachments";
import { ExpoPhotoPicker } from "./photos/expo-photo-picker";
import { HttpPhotoGateway } from "./photos/http-photo-gateway";
import { HttpShareGateway } from "./shares/http-share-gateway";
import type { ShareGateway } from "./shares/share-gateway";
import { createImageSampler } from "./photos/create-image-sampler";
import type { ImageSampler } from "./photos/image-sampler";
import { PhotoLibrary } from "./photos/photo-library";
import { PRESET_PHOTOS, type PresetPhoto } from "./photos/preset-photos";
import { PhotoTones } from "./photos/photo-tones";
import type { PhotoGateway, PhotoPicker } from "./photos/photo-gateway";
import type { CloudAccountGateway } from "./cloud/cloud-account-gateway";
import { CloudAccounts } from "./cloud/cloud-accounts";
import { HttpCloudAccountGateway } from "./cloud/http-cloud-account-gateway";
import { EncryptedProvider } from "./encryption/encrypted-provider";
import type { EncryptionGateway } from "./encryption/encryption-gateway";
import { EncryptionService } from "./encryption/encryption-service";
import { HttpEncryptionGateway } from "./encryption/http-encryption-gateway";
import { createSecureRandom } from "./encryption/secure-random";
import type { RandomSource } from "./domain/random";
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
import { RandomIdGenerator } from "./domain/ports";
import { AppSettings } from "./state/app-settings";
import { NetInfoConnectivity, type Connectivity } from "./state/connectivity";
import { PaneWidths } from "./state/pane-widths";
import { STANDARD_MOTION, type Motion } from "./ui/motion";
import { TodoStore } from "./state/todo-store";
import { AsyncStorageKeyValueStore } from "./storage/async-storage-key-value-store";
import { MemoryKeyValueStore, type KeyValueStore } from "./storage/key-value-store";
import { LocalDatabase } from "./storage/local-database";
import { createTokenStore } from "./storage/token-store";
import { RealtimeClient, type SocketFactory, type SocketLike } from "./sync/realtime-client";
import { SyncCoordinator } from "./sync/sync-coordinator";
import { SyncEngine } from "./sync/sync-engine";
import { LocalSyncEngine } from "./sync/local-sync-engine";
import { AlwaysOnlineConnectivity } from "./state/always-online-connectivity";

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
	readonly registry: AccountRegistry;
	readonly cloud: CloudAccounts;
	readonly encryption: EncryptionService;
	readonly accounts: AccountSync;
	readonly serverAccounts: ServerAccountHome;
	readonly accountHome: AccountHome;
	readonly microsoftOffer: MicrosoftOffer;
	readonly linking: AccountLinking;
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
	readonly oauthSignIn?: OAuthSignIn;
	readonly cloudGateway?: CloudAccountGateway;
	readonly encryptionGateway?: EncryptionGateway;
	readonly secureRandom?: RandomSource | null;
	readonly providerFetcher?: ProviderFetcher;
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
		new TokenRepository(config.hosted ? tokenStore : new MemoryKeyValueStore()),
		clock,
		config.authentication === "none",
	);
	const database = new LocalDatabase(dataStore);
	const server: ServerControls = overrides.server ?? {
		enforced: true,
		change: async () => undefined,
		connectServer: () => undefined,
		uploaded: async () => undefined,
		logOut: async () => undefined,
	};
	const provider = new AnotherToDoProvider(
		new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher),
		config.providerLinks,
	);
	const encryption = new EncryptionService(
		overrides.encryptionGateway ??
			new HttpEncryptionGateway(new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher)),
		tokenStore,
		overrides.secureRandom === undefined ? createSecureRandom() : overrides.secureRandom,
		config.encryption,
	);
	const connectivity = overrides.connectivity ?? new NetInfoConnectivity();
	const settings = new AppSettings(dataStore, config.defaultSettings);
	const sync = config.hosted
		? new SyncCoordinator(
				new SyncEngine(
					database,
					new EncryptedProvider(provider, encryption),
					() => settings.get().server,
				),
				connectivity,
				clock,
				auth,
			)
		: new SyncCoordinator(
				new LocalSyncEngine(database),
				new AlwaysOnlineConnectivity(),
				clock,
				auth,
			);
	sync.subscribe(() => {
		if (config.hosted && sync.get().lastSyncedAt !== null && database.get().outbox.length === 0) {
			void server.uploaded(config.serverUrl);
		}
	});
	const photos = new PhotoLibrary(
		overrides.photoGateway ??
			new HttpPhotoGateway(
				new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher),
				overrides.fetcher,
			),
		overrides.photoPicker ?? new ExpoPhotoPicker(),
		auth,
		config.maxUploadBytes,
		config.hosted,
	);
	const attachments = new TaskAttachments(
		overrides.attachmentGateway ??
			new HttpAttachmentGateway(
				new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher),
				overrides.fetcher,
			),
		overrides.filePicker ?? new ExpoFilePicker(),
		config.maxUploadBytes,
		config.hosted,
	);
	const store = new TodoStore(
		database,
		ids,
		clock,
		sync,
		new PreferredSoundPlayer(overrides.sounds ?? new ExpoSoundPlayer(), settings),
		settings,
	);
	encryption.attach({
		synchronize: async () => {
			await sync.syncNow();
			return database.get().outbox.length === 0 && sync.get().phase === "idle";
		},
		rewrite: () => store.rewriteContent(),
	});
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
	const factory = new ProviderFactory(clock, overrides.providerFetcher);
	const registry = new AccountRegistry(
		dataStore,
		tokenStore,
		ids,
		new LegacyMicrosoftAccount(dataStore, tokenStore, settings, config.microsoftClientId),
	);
	const accounts = new AccountSync({
		registry,
		factory,
		hub: new TodoStoreHub(store, ids, clock),
		ledger: (id) =>
			new LinkLedger(
				dataStore,
				AccountKeys.links(id),
				id === LEGACY_ACCOUNT_ID ? new LegacyMicrosoftLinks(dataStore) : undefined,
			),
		connectivity,
		settings,
		refresh: () => sync.syncNow(),
	});
	const cloud = new CloudAccounts(
		overrides.cloudGateway ??
			new HttpCloudAccountGateway(new AuthorizedHttp(config.apiUrl, auth, overrides.fetcher)),
		auth,
		ids,
		() => sync.syncNow(),
		config.cloudSync,
	);
	const serverAccounts = new ServerAccountHome({
		platform: overrides.platform,
		registry,
		forget: (id) => accounts.disconnect(id),
		cloud,
		encryption,
		settings,
		auth,
		connectivity,
		sync,
		database,
	});
	const accountHome = config.hosted ? serverAccounts : accounts;
	const authorizers = createAuthorizers(
		config,
		overrides.platform,
		factory,
		overrides.oauthSignIn ?? new ExpoOAuthSignIn(config.scheme, clock),
	);
	const linking = new AccountLinking(new AccountSignIn(authorizers, factory), accountHome);
	return {
		platform: overrides.platform,
		linking,
		settings,
		config,
		server,
		auth,
		database,
		store,
		registry,
		accounts,
		serverAccounts,
		accountHome,
		encryption,
		cloud,
		microsoftOffer: new MicrosoftOffer(auth, linking, dataStore),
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

function createAuthorizers(
	config: AppConfig,
	platform: string,
	factory: ProviderFactory,
	signIn: OAuthSignIn,
): AccountAuthorizers {
	const unavailable = new UnavailableAccountAuthorizer();
	const registeredOrigin = config.authentication === "external" || config.microsoftConfigured;
	const microsoft: AccountAuthorizer =
		platform !== "web" || registeredOrigin
			? new BrowserAccountAuthorizer("microsoft", { clientId: config.microsoftClientId }, signIn)
			: unavailable;
	const google: AccountAuthorizer =
		config.googleClientId === ""
			? unavailable
			: new BrowserAccountAuthorizer(
					"google",
					{
						clientId: config.googleClientId,
						...(config.googleClientSecret !== "" && {
							clientSecret: config.googleClientSecret,
						}),
					},
					signIn,
				);
	return new AccountAuthorizers({
		microsoft,
		google,
		todoist: new TodoistAccountAuthorizer(factory),
	});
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
