import type { EncryptionProfile } from "./encryption-profile";

export interface EncryptionRepository {
	save(profile: EncryptionProfile): Promise<void>;
	findById(ownerId: string, id: string): Promise<EncryptionProfile | null>;
	list(ownerId: string): Promise<EncryptionProfile[]>;
	delete(ownerId: string, id: string): Promise<void>;
}
