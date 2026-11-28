export interface CredentialVault {
	seal(plain: string, context: string): string;
	open(sealed: string, context: string): string;
}
