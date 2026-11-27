import type { ProviderLinks } from "../../domain/provider-links";

export const ANOTHER_TODO_PROVIDER_ID = "a7d0a1c4-5b2e-4f7a-9c31-2e8b6d40f1aa";

export class AnotherToDoLinks {
	constructor(private readonly stored: boolean) {}

	incoming<T extends { readonly id: string; readonly providers?: ProviderLinks }>(
		entity: T,
	): T & { readonly providers: ProviderLinks } {
		return {
			...entity,
			providers: { ...entity.providers, [ANOTHER_TODO_PROVIDER_ID]: entity.id },
		};
	}

	outgoing(providers: ProviderLinks | undefined): ProviderLinks | undefined {
		const others = Object.entries(providers ?? {}).filter(
			([provider]) => provider !== ANOTHER_TODO_PROVIDER_ID,
		);
		return this.stored && others.length > 0 ? Object.fromEntries(others) : undefined;
	}
}
