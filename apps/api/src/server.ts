import { createApplication, readConfig } from "./bootstrap";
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
	ProviderRegistries.merge(localProviders, sharedProviders),
	ProviderDefaultsFor.withEnforcedUser(LOCAL_DEFAULTS),
).create(process.env, config.publicUrl);

export const server = createApplication(config, platform).listen(port, "0.0.0.0");
platform.realtime.attach(server);

process.once("SIGTERM", () => {
	server.close();
});
