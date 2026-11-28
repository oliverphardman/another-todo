import { vaultProviders } from "./infrastructure/shared/aes-credential-vault";
import { createApplication, readConfig, servicesFor } from "./bootstrap";
import { CloudSyncScheduler } from "./composition/cloud-sync-scheduler";
import { reportToStderr } from "./composition/report";
import {
	PlatformFactory,
	ProviderDefaultsFor,
	ProviderRegistries,
} from "./composition/provider-registry";
import { publicUrlOf, readPort } from "./listen-address";
import { LOCAL_DEFAULTS, localProviders } from "./infrastructure/local/local-providers";
import { sharedProviders } from "./infrastructure/shared/enforced-identity";

const port = readPort(process.env.PORT);
const config = readConfig(process.env, publicUrlOf(process.env));

const platform = new PlatformFactory(
	ProviderRegistries.merge(localProviders, sharedProviders, vaultProviders),
	ProviderDefaultsFor.withEnforcedUser(LOCAL_DEFAULTS),
).create(process.env, config.publicUrl);

const services = servicesFor(config, platform);

const scheduler =
	services.cloud === null
		? null
		: new CloudSyncScheduler(services.cloud.sync, config.cloudSyncMinutes, reportToStderr);

export const server = createApplication(config, platform, services).listen(port, "0.0.0.0");
platform.realtime.attach(server);
scheduler?.start();

process.once("SIGTERM", () => {
	scheduler?.stop();
	server.close();
});
