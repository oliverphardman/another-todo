import { EncryptionProfile, type EncryptionProfileRecord } from "../../domain/encryption-profile";
import type { EncryptionRepository } from "../../domain/encryption-repository";
import { DynamoRepository } from "./dynamo-repository";

export class DynamoEncryptionRepository
	extends DynamoRepository<EncryptionProfile, EncryptionProfileRecord>
	implements EncryptionRepository
{
	protected toRecord(profile: EncryptionProfile): EncryptionProfileRecord {
		return profile.toRecord();
	}

	protected restore(record: EncryptionProfileRecord): EncryptionProfile {
		return EncryptionProfile.restore(record);
	}
}
