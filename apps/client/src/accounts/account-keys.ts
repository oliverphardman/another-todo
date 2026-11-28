export const ACCOUNTS_KEY = "atd.accounts";

export class AccountKeys {
	static credentials(id: string): string {
		return `atd.account.${id}`;
	}

	static links(id: string): string {
		return `atd.links.${id}`;
	}
}
