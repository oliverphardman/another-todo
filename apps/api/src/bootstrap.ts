import packageJson from "../package.json";
import type { ProviderSource } from "@atd/core";
import { McpServer, GLOBAL_FETCHER, SystemClock, ProviderFactory } from "@atd/core";
import express, { type Express, type RequestHandler } from "express";
import * as OpenApiValidator from "express-openapi-validator";
import type { OpenAPIV3 } from "express-openapi-validator/dist/framework/types";
import spec from "../openapi.json";
import type { ChangeChannel } from "./application/change-channel";
import type { DataStore } from "./application/data-store";
import type { MediaStorage } from "./application/media-storage";
import { AccountAuthorization } from "./application/account-authorization";
import { AccountSecrets, AccountService } from "./application/account-service";
import type { OAuthRegistrations } from "./application/oauth-registrations";
import { RedirectPolicy } from "./application/redirect-policy";
import { readRegistrations } from "./composition/oauth-settings";
import { AccountAuthorizationController } from "./http/account-authorization-controller";
import { ChangeNotifier } from "./application/change-notifier";
import type { CloudHubDependencies } from "./application/cloud-hub";
import { CloudSyncInterval } from "./application/cloud-sync-interval";
import { CloudSyncService } from "./application/cloud-sync-service";
import type { AccountRoster } from "./application/configured-users";
import type { CredentialVault } from "./application/credential-vault";
import { DefaultSettings, type DefaultSettingsData } from "./application/default-settings";
import { GroupService } from "./application/group-service";
import { ListService } from "./application/list-service";
import { AttachmentService } from "./application/attachment-service";
import { PhotoService } from "./application/photo-service";
import { DEFAULT_MAX_UPLOAD_BYTES, UploadLimit } from "./application/upload-limit";
import { UuidGenerator } from "./application/ports";
import { SharedAccess } from "./application/shared-access";
import { ShareService } from "./application/share-service";
import type { UserDirectory } from "./application/user-directory";
import { TaskService } from "./application/task-service";
import { ViewSettingsService } from "./application/view-settings-service";
import { Settings } from "./composition/env";
import { reportToStderr } from "./composition/report";
import type { Env, Identity, Media, Platform, Realtime } from "./composition/platform";
import { AccountController } from "./http/account-controller";
import { ChangeBroadcast } from "./http/change-broadcast";
import { ConfigController } from "./http/config-controller";
import { CorsPolicy } from "./http/cors-policy";
import { DiscoveryController } from "./http/discovery-controller";
import { ErrorHandler } from "./http/error-handler";
import { GroupController } from "./http/group-controller";
import { ListController } from "./http/list-controller";
import { AttachmentController } from "./http/attachment-controller";
import { PhotoController } from "./http/photo-controller";
import { RouteSupport } from "./http/route-support";
import { SettingsController } from "./http/settings-controller";
import { ShareController } from "./http/share-controller";
import { TaskController } from "./http/task-controller";
import { TaskPresenter } from "./http/task-presenter";
import { UnavailableController } from "./http/unavailable-controller";
import { McpController } from "./mcp/mcp-controller";
import { ServiceTaskBackend } from "./mcp/service-task-backend";

export interface ApiConfig {
	readonly publicUrl: string;
	readonly corsOrigins: readonly string[];
	readonly notice: string | null;
	readonly maxUploadBytes: number;
	readonly defaultSettings: DefaultSettingsData;
	readonly cloudSyncMinutes: number;
	readonly registrations: OAuthRegistrations;
}

export interface CloudServices {
	readonly authorization: AccountAuthorization;
	readonly accounts: AccountService;
	readonly sync: CloudSyncService;
}

export interface CloudOptions {
	readonly vault: CredentialVault;
	readonly providers?: ProviderSource;
	readonly publicUrl: string;
	readonly origins?: readonly string[];
	readonly registrations?: OAuthRegistrations;
	readonly roster?: AccountRoster;
}

export interface Services {
	readonly tasks: TaskService;
	readonly taskViews: TaskPresenter;
	readonly lists: ListService;
	readonly settings: ViewSettingsService;
	readonly photos: PhotoService;
	readonly attachments: AttachmentService;
	readonly groups: GroupService;
	readonly shares: ShareService;
	readonly notifier: ChangeNotifier;
	readonly cloud: CloudServices | null;
}

export function readConfig(env: Env, fallbackUrl?: string): ApiConfig {
	const settings = new Settings(env);
	const publicUrl = settings.optional("PUBLIC_API_URL") ?? fallbackUrl;
	if (publicUrl === undefined) {
		throw new Error("PUBLIC_API_URL must be set");
	}
	return {
		publicUrl,
		corsOrigins: settings.list("CORS_ORIGINS"),
		notice: settings.optional("SERVER_NOTICE"),
		maxUploadBytes: UploadLimit.parse(settings.optional("MAX_UPLOAD_MB")),
		defaultSettings: DefaultSettings.parse(settings.optional("DEFAULT_SETTINGS")),
		cloudSyncMinutes: CloudSyncInterval.parse(settings.optional("CLOUD_SYNC_INTERVAL_MINUTES")),
		registrations: readRegistrations(settings),
	};
}

export function createApp(
	config: ApiConfig,
	services: Services,
	platform: {
		readonly identity: Identity;
		readonly media: Pick<Media, "router">;
		readonly realtime: Pick<Realtime, "endpoint">;
	},
): Express {
	const { identity, media, realtime } = platform;
	const app = express();
	app.disable("x-powered-by");
	app.use(new CorsPolicy([...config.corsOrigins, new URL(config.publicUrl).origin]).middleware());
	app.use(new DiscoveryController(identity.issuer ?? config.publicUrl, config.publicUrl).router());
	app.use(
		new ConfigController({
			authentication: identity.mode,
			providers: identity.providers,
			registration: identity.registration,
			notice: config.notice,
			realtimeUrl: realtime.endpoint,
			signIn: identity.signIn,
			maxUploadBytes: config.maxUploadBytes,
			defaultSettings: config.defaultSettings,
			cloudSync: services.cloud !== null,
			accountSignIn: services.cloud?.authorization.kinds ?? [],
		}).router(),
	);
	if (services.cloud !== null) {
		app.use(new AccountAuthorizationController(services.cloud.authorization).router());
	}
	if (identity.router !== null) {
		app.use(identity.router);
	}
	if (media.router !== null) {
		app.use(media.router);
	}
	app.use(
		["/tasks", "/lists", "/groups", "/view-settings", "/photos", "/accounts", "/mcp"],
		RouteSupport.authenticate(identity.authenticator),
	);
	app.use(
		["/tasks", "/lists", "/view-settings", "/photos", "/mcp"],
		new ChangeBroadcast(services.notifier).middleware(),
	);
	app.use(
		"/mcp",
		new McpController(
			new McpServer(packageJson.version),
			(ownerId) => new ServiceTaskBackend(ownerId, services.tasks, services.lists),
		).router(),
	);
	app.use(express.json());
	app.use(
		...(OpenApiValidator.middleware({
			apiSpec: spec as unknown as OpenAPIV3.DocumentV3,
			validateRequests: true,
			validateResponses: true,
			validateSecurity: false,
		}) as unknown as RequestHandler[]),
	);
	app.use("/tasks", new AttachmentController(services.attachments).router());
	app.use("/tasks", new TaskController(services.tasks, services.taskViews).router());
	app.use("/lists", new ShareController(services.shares).router());
	app.use("/lists", new ListController(services.lists, services.shares).router());
	app.use("/groups", new GroupController(services.groups).router());
	app.use("/view-settings", new SettingsController(services.settings).router());
	app.use("/photos", new PhotoController(services.photos).router());
	app.use(
		"/accounts",
		services.cloud === null
			? new UnavailableController("Cloud Sync is not enabled on this server").router()
			: new AccountController(services.cloud.accounts, services.cloud.sync).router(),
	);
	app.use(new ErrorHandler().middleware());
	return app;
}

export function createServices(
	data: DataStore,
	storage: MediaStorage,
	channel: ChangeChannel,
	directory: UserDirectory,
	maxUploadBytes: number = DEFAULT_MAX_UPLOAD_BYTES,
	cloud: CloudOptions | null = null,
): Services {
	const ids = new UuidGenerator();
	const clock = new SystemClock();
	const access = new SharedAccess(data.shares);
	const attachments = new AttachmentService(
		data.attachments,
		data.tasks,
		storage,
		ids,
		clock,
		maxUploadBytes,
	);
	const tasks = new TaskService(data.tasks, data.lists, access, ids, clock, attachments);
	const lists = new ListService(
		data.lists,
		data.tasks,
		data.settings,
		data.groups,
		access,
		ids,
		clock,
		attachments,
	);
	const notifier = new ChangeNotifier(channel, access);
	return {
		tasks,
		lists,
		attachments,
		taskViews: new TaskPresenter(data.attachments),
		shares: new ShareService(data.shares, data.lists, access, directory, clock),
		groups: new GroupService(data.groups, data.lists, ids, clock),
		settings: new ViewSettingsService(data.settings, data.photos, clock),
		photos: new PhotoService(data.photos, data.settings, storage, ids, clock, maxUploadBytes),
		notifier,
		cloud:
			cloud === null
				? null
				: createCloudServices(data, cloud, notifier, {
						taskService: tasks,
						listService: lists,
						tasks: data.tasks,
						lists: data.lists,
						ids,
					}),
	};
}

function createCloudServices(
	data: DataStore,
	{ vault, providers, publicUrl, origins = [], registrations = {}, roster }: CloudOptions,
	notifier: ChangeNotifier,
	hub: CloudHubDependencies,
): CloudServices {
	const clock = new SystemClock();
	const secrets = new AccountSecrets(vault);
	const authorization = new AccountAuthorization({
		registrations,
		publicUrl,
		redirects: new RedirectPolicy(publicUrl, origins),
		clock,
	});
	const source =
		providers ??
		new ProviderFactory(clock, GLOBAL_FETCHER, (credentials) =>
			authorization.secretFor(credentials),
		);
	return {
		authorization,
		accounts: new AccountService(
			authorization,
			data.accounts,
			data.syncState,
			secrets,
			source,
			hub.ids,
			clock,
			roster,
		),
		sync: new CloudSyncService({
			accounts: data.accounts,
			state: data.syncState,
			secrets,
			providers: source,
			hub,
			notifier,
			clock,
			report: reportToStderr,
		}),
	};
}

export function servicesFor(config: ApiConfig, platform: Platform): Services {
	return createServices(
		platform.data,
		platform.media.storage,
		platform.realtime.channel,
		platform.identity.directory,
		config.maxUploadBytes,
		config.cloudSyncMinutes === 0 || platform.vault === null
			? null
			: {
					vault: platform.vault,
					publicUrl: config.publicUrl,
					origins: config.corsOrigins,
					registrations: config.registrations,
					roster: platform.identity.roster,
				},
	);
}

export function createApplication(
	config: ApiConfig,
	platform: Platform,
	services: Services = servicesFor(config, platform),
): Express {
	return createApp(config, services, platform);
}
