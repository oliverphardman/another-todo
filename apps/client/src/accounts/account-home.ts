import type { ProviderKind, SignedIn } from "@atd/core";

export type LinkOutcome = "done" | "failed" | "otherAccount";

export interface AccountHome {
	accepts(kind: ProviderKind): boolean;
	holds(kind: ProviderKind): Promise<boolean>;
	keep(signedIn: SignedIn, accountId?: string): Promise<LinkOutcome>;
	start(): void;
	stop(): void;
}
