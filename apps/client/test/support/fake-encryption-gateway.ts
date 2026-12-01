import type { EncryptionGateway, EncryptionStatus } from "../../src/encryption/encryption-gateway";

export class FakeEncryptionGateway implements EncryptionGateway {
	current: EncryptionStatus = { enabled: false, keyId: null, check: null };
	calls: string[] = [];
	failure: Error | null = null;

	async status(): Promise<EncryptionStatus> {
		this.guard("status");
		return this.current;
	}

	async enable(keyId: string, check: string): Promise<void> {
		this.guard("enable");
		this.current = { enabled: true, keyId, check };
	}

	async disable(): Promise<void> {
		this.guard("disable");
		this.current = { enabled: false, keyId: null, check: null };
	}

	private guard(call: string): void {
		this.calls.push(call);
		if (this.failure !== null) {
			throw this.failure;
		}
	}
}
