import type { ConnectedAccount } from "./connected-account";

export interface ConnectedAccountRepository {
	save(account: ConnectedAccount): Promise<void>;
	findById(ownerId: string, id: string): Promise<ConnectedAccount | null>;
	list(ownerId: string): Promise<ConnectedAccount[]>;
	delete(ownerId: string, id: string): Promise<void>;
	owners(): Promise<string[]>;
}
