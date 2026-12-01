import { ValidationError } from "./errors";
import { SealedText } from "./sealed-text";

export interface EncryptionProfileRecord {
	readonly ownerId: string;
	readonly id: string;
	readonly keyId: string;
	readonly check: string;
	readonly createdAt: string;
}

export const PROFILE_ID = "profile";

export class EncryptionProfile {
	private constructor(private readonly record: EncryptionProfileRecord) {}

	static create(ownerId: string, keyId: unknown, check: unknown, at: Date): EncryptionProfile {
		if (typeof keyId !== "string" || typeof check !== "string") {
			throw new ValidationError("keyId and check are required");
		}
		if (SealedText.keyOf(check) !== keyId) {
			throw new ValidationError("check must be sealed with the key named by keyId");
		}
		return new EncryptionProfile({
			ownerId,
			id: PROFILE_ID,
			keyId,
			check,
			createdAt: at.toISOString(),
		});
	}

	static restore(record: EncryptionProfileRecord): EncryptionProfile {
		return new EncryptionProfile(record);
	}

	get ownerId(): string {
		return this.record.ownerId;
	}

	get id(): string {
		return this.record.id;
	}

	get keyId(): string {
		return this.record.keyId;
	}

	get check(): string {
		return this.record.check;
	}

	accepts(value: string): boolean {
		return value === "" || SealedText.keyOf(value) === this.keyId;
	}

	toRecord(): EncryptionProfileRecord {
		return this.record;
	}
}
