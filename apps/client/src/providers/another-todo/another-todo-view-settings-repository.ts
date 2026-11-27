import type { ViewSettingsData } from "../../domain/view-settings";
import type { components } from "../../generated/api";
import type { ViewSettingsRepository } from "../todo-provider";
import type { AnotherToDoClient } from "./another-todo-client";

export class AnotherToDoViewSettingsRepository implements ViewSettingsRepository {
	constructor(private readonly client: AnotherToDoClient) {}

	async all(): Promise<ViewSettingsData[]> {
		const body = await this.client.request<components["schemas"]["ViewSettingsCollection"]>(
			"GET",
			"/view-settings",
		);
		return body.settings.map((entry) => ({
			id: entry.id,
			sort: entry.sort ?? null,
			sortDescending: entry.sortDescending,
			hideCompleted: entry.hideCompleted,
			theme: (entry.theme ?? null) as ViewSettingsData["theme"],
		}));
	}

	async put(settings: ViewSettingsData): Promise<void> {
		await this.client.request("PUT", `/view-settings/${encodeURIComponent(settings.id)}`, {
			sort: settings.sort,
			sortDescending: settings.sortDescending ?? false,
			hideCompleted: settings.hideCompleted,
			theme: settings.theme,
		});
	}
}
