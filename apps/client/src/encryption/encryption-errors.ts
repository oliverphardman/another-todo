export class EncryptionLockedError extends Error {
	constructor() {
		super("The recovery key is needed");
		this.name = "EncryptionLockedError";
	}
}
