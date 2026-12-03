import type { ProviderKind } from "@atd/core";
import type { AccountHome, LinkOutcome } from "./account-home";
import type { AccountLinker, LinkRequest } from "./account-linker";

export class AccountLinking {
	constructor(
		private readonly linkers: readonly AccountLinker[],
		private readonly home: Pick<AccountHome, "holds">,
	) {}

	available(kind: ProviderKind): boolean {
		return this.linkerFor(kind) !== undefined;
	}

	holds(kind: ProviderKind): Promise<boolean> {
		return this.home.holds(kind);
	}

	async link(request: LinkRequest, secret?: string): Promise<LinkOutcome> {
		return (await this.linkerFor(request.kind)?.link(request, secret)) ?? "failed";
	}

	private linkerFor(kind: ProviderKind): AccountLinker | undefined {
		return this.linkers.find((linker) => linker.available(kind));
	}
}
