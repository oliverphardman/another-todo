import { readConfig, servicesFor } from "../bootstrap";
import type { Env } from "../composition/platform";
import {
	PlatformFactory,
	ProviderDefaultsFor,
	ProviderRegistries,
} from "../composition/provider-registry";
import { AWS_DEFAULTS, awsProviders } from "../infrastructure/aws/aws-providers";
import { vaultProviders } from "../infrastructure/shared/aes-credential-vault";
import { sharedProviders } from "../infrastructure/shared/enforced-identity";

export class SyncEntry {
	static create(env: Env): () => Promise<void> {
		const config = readConfig(env);
		const platform = new PlatformFactory(
			ProviderRegistries.merge(awsProviders, sharedProviders, vaultProviders),
			ProviderDefaultsFor.withEnforcedUser(AWS_DEFAULTS),
		).create(env, config.publicUrl);
		const { cloud } = servicesFor(config, platform);
		return async () => {
			await cloud?.sync.syncAll();
		};
	}
}

let run: (() => Promise<void>) | undefined;

export const handle = (): Promise<void> => {
	run ??= SyncEntry.create(process.env);
	return run();
};
