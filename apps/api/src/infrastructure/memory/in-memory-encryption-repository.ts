import type { EncryptionProfile } from "../../domain/encryption-profile";
import type { EncryptionRepository } from "../../domain/encryption-repository";
import { InMemoryRepository } from "./in-memory-repository";

export class InMemoryEncryptionRepository
	extends InMemoryRepository<EncryptionProfile>
	implements EncryptionRepository {}
