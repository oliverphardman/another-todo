import type { TodoProvider } from "../todo-provider";
import type { ProviderCredentials } from "./provider-credentials";
import type { CredentialSink } from "./provider-factory";

export interface ProviderSource {
	create(credentials: ProviderCredentials, persist?: CredentialSink): TodoProvider;
}

export interface SignedIn {
	readonly providerId: string;
	readonly credentials: ProviderCredentials;
}

export class ProviderSignIn {
	static async verify(source: ProviderSource, credentials: ProviderCredentials): Promise<SignedIn> {
		let current = credentials;
		const provider = source.create(current, async (renewed) => {
			current = renewed;
		});
		const providerId = await provider.identify();
		return { providerId, credentials: current };
	}
}
