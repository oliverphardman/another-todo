import {
	RefreshingAccessToken,
	StaticAccessToken,
	type AccessTokenSource,
	type OAuthTokens,
} from "../auth/access-token";
import { OAuthTokenRefresher } from "../auth/oauth-token-refresher";
import { ProviderHttp } from "../http/provider-http";
import { GLOBAL_FETCHER, type Clock, type Fetcher } from "../ports";
import type { TodoProvider } from "../todo-provider";
import { GoogleClient } from "./google/google-client";
import { GoogleTasksProvider } from "./google/google-tasks-provider";
import { GraphClient } from "./microsoft/graph-client";
import { MicrosoftTodoProvider } from "./microsoft/microsoft-todo-provider";
import { OAUTH_ENDPOINTS } from "./oauth-endpoints";
import type { OAuthCredentials, ProviderCredentials } from "./provider-credentials";
import { TodoistClient } from "./todoist/todoist-client";
import { TodoistProvider } from "./todoist/todoist-provider";

export type CredentialSink = (credentials: ProviderCredentials) => Promise<void>;

export type ClientSecrets = (credentials: OAuthCredentials) => string | undefined;

export class ProviderFactory {
	constructor(
		private readonly clock: Clock,
		private readonly fetcher: Fetcher = GLOBAL_FETCHER,
		private readonly secrets: ClientSecrets = (credentials) => credentials.clientSecret,
	) {}

	create(
		credentials: ProviderCredentials,
		persist: CredentialSink = () => Promise.resolve(),
	): TodoProvider {
		switch (credentials.kind) {
			case "todoist":
				return new TodoistProvider(
					new TodoistClient(this.http("Todoist", new StaticAccessToken(credentials.token))),
					this.clock,
				);
			case "microsoft":
				return new MicrosoftTodoProvider(
					new GraphClient(this.http("Microsoft To Do", this.refreshing(credentials, persist))),
				);
			case "google":
				return new GoogleTasksProvider(
					new GoogleClient(this.http("Google Tasks", this.refreshing(credentials, persist))),
				);
		}
	}

	private http(service: string, tokens: AccessTokenSource): ProviderHttp {
		return new ProviderHttp(service, tokens, this.fetcher);
	}

	private refreshing(credentials: OAuthCredentials, persist: CredentialSink): AccessTokenSource {
		const { token, scopes } = OAUTH_ENDPOINTS[credentials.kind];
		const refresher = new OAuthTokenRefresher(
			{
				tokenUrl: token,
				clientId: credentials.clientId,
				clientSecret: this.secrets(credentials),
				scope: credentials.kind === "microsoft" ? scopes.join(" ") : undefined,
			},
			this.clock,
			this.fetcher,
		);
		return new RefreshingAccessToken(
			credentials.tokens,
			refresher,
			this.clock,
			(tokens: OAuthTokens) => persist({ ...credentials, tokens }),
		);
	}
}
