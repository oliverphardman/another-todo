export interface OAuthEndpoints {
	readonly authorization: string;
	readonly token: string;
	readonly scopes: readonly string[];
	readonly parameters: Readonly<Record<string, string>>;
}

export const OAUTH_ENDPOINTS: Readonly<Record<"microsoft" | "google", OAuthEndpoints>> = {
	microsoft: {
		authorization: "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize",
		token: "https://login.microsoftonline.com/consumers/oauth2/v2.0/token",
		scopes: ["openid", "offline_access", "Tasks.ReadWrite"],
		parameters: { prompt: "select_account" },
	},
	google: {
		authorization: "https://accounts.google.com/o/oauth2/v2/auth",
		token: "https://oauth2.googleapis.com/token",
		scopes: ["https://www.googleapis.com/auth/tasks"],
		parameters: { access_type: "offline", prompt: "consent" },
	},
};
