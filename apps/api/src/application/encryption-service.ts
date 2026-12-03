import type { Clock } from "@atd/core";
import type { AttachmentRepository } from "../domain/attachment-repository";
import type { ConnectedAccountRepository } from "../domain/connected-account-repository";
import { EncryptionProfile, PROFILE_ID } from "../domain/encryption-profile";
import type { EncryptionRepository } from "../domain/encryption-repository";
import { ConflictError } from "../domain/errors";
import type { ShareRepository } from "../domain/share-repository";

export interface EncryptionState {
	profile(ownerId: string): Promise<EncryptionProfile | null>;
}

export class EncryptionGate {
	constructor(private readonly state: EncryptionState) {}

	async refuse(ownerId: string, feature: string): Promise<void> {
		if ((await this.state.profile(ownerId)) !== null) {
			throw new ConflictError(`${feature} is not available with end-to-end encryption`);
		}
	}
}

export class StoredEncryptionState implements EncryptionState {
	constructor(private readonly profiles: EncryptionRepository) {}

	profile(ownerId: string): Promise<EncryptionProfile | null> {
		return this.profiles.findById(ownerId, PROFILE_ID);
	}
}

export interface PlaintextSources {
	readonly accounts: ConnectedAccountRepository;
	readonly shares: ShareRepository;
	readonly attachments: AttachmentRepository;
}

export class EncryptionService extends StoredEncryptionState {
	constructor(
		private readonly repository: EncryptionRepository,
		private readonly sources: PlaintextSources,
		private readonly clock: Clock,
	) {
		super(repository);
	}

	async enable(ownerId: string, keyId: unknown, check: unknown): Promise<EncryptionProfile> {
		const profile = EncryptionProfile.create(ownerId, keyId, check, this.clock.now());
		const existing = await this.profile(ownerId);
		if (existing !== null) {
			if (existing.keyId === profile.keyId) {
				return existing;
			}
			throw new ConflictError("Encryption is already on with another key");
		}
		await this.requireNothingReadable(ownerId);
		await this.repository.save(profile);
		return profile;
	}

	disable(ownerId: string): Promise<void> {
		return this.repository.delete(ownerId, PROFILE_ID);
	}

	private async requireNothingReadable(ownerId: string): Promise<void> {
		const { accounts, shares, attachments } = this.sources;
		if ((await accounts.list(ownerId)).length > 0) {
			throw new ConflictError("Disconnect the accounts the server syncs before encrypting");
		}
		if ((await shares.list(ownerId)).length > 0) {
			throw new ConflictError("Stop sharing and leave shared lists before encrypting");
		}
		if ((await attachments.list(ownerId)).length > 0) {
			throw new ConflictError("Remove attached files before encrypting");
		}
	}
}
