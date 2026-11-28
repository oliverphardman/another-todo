import type { ProviderLinks } from "../provider-links";
import type { RemoteTaskChanges, TaskContentData } from "../todo-provider";

export interface HubList {
	readonly id: string;
	readonly name: string;
	readonly owned: boolean;
	readonly links: ProviderLinks;
}

export interface NewHubList {
	readonly id: string;
	readonly name: string;
	readonly links: ProviderLinks;
}

export interface HubTask extends TaskContentData {
	readonly id: string;
	readonly listId: string | null;
	readonly links: ProviderLinks;
}

export interface MirrorHub {
	lists(): Promise<readonly HubList[]>;
	tasks(): Promise<readonly HubTask[]>;
	list(id: string): Promise<HubList | undefined>;
	task(id: string): Promise<HubTask | undefined>;
	createList(list: NewHubList): Promise<void>;
	renameList(id: string, name: string): Promise<void>;
	linkList(id: string, links: ProviderLinks): Promise<void>;
	deleteList(id: string): Promise<void>;
	createTask(task: HubTask): Promise<void>;
	updateTask(id: string, changes: RemoteTaskChanges): Promise<void>;
	linkTask(id: string, links: ProviderLinks): Promise<void>;
	deleteTask(id: string): Promise<void>;
}
