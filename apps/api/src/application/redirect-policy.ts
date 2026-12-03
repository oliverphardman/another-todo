export const NATIVE_REDIRECT = "anothertodo://auth/callback";

export class RedirectPolicy {
	constructor(
		private readonly publicUrl: string,
		private readonly origins: readonly string[],
	) {}

	allows(redirect: string): boolean {
		return (
			redirect === NATIVE_REDIRECT ||
			[new URL(this.publicUrl).origin, ...this.origins].some(
				(origin) => redirect === `${origin}/auth/callback`,
			)
		);
	}
}
