import type { HubList, HubTask, MirrorHub, NewHubList } from "../../src/mirror/mirror-hub";
import type { ProviderLinks } from "../../src/provider-links";
import type { RemoteTaskChanges } from "../../src/todo-provider";
import { newTask } from "./fakes";

export class InMemoryHub implements MirrorHub {
	storedLists: HubList[] = [];
	storedTasks: HubTask[] = [];
	writes: string[] = [];
	private counter = 0;

	async lists() {
		return [...this.storedLists];
	}

	async tasks() {
		return [...this.storedTasks];
	}

	async list(id: string) {
		return this.storedLists.find((list) => list.id === id);
	}

	async task(id: string) {
		return this.storedTasks.find((task) => task.id === id);
	}

	async createList(list: NewHubList) {
		this.writes.push("createList");
		this.storedLists.push({ ...list, owned: true });
	}

	async renameList(id: string, name: string) {
		this.writes.push("renameList");
		this.editList(id, () => ({ name }));
	}

	async linkList(id: string, links: ProviderLinks) {
		this.writes.push("linkList");
		this.editList(id, (list) => ({ links: { ...list.links, ...links } }));
	}

	async deleteList(id: string) {
		this.writes.push("deleteList");
		this.storedLists = this.storedLists.filter((list) => list.id !== id);
		this.storedTasks = this.storedTasks.filter((task) => task.listId !== id);
	}

	async createTask(task: HubTask) {
		this.writes.push("createTask");
		this.storedTasks.push(task);
	}

	async updateTask(id: string, changes: RemoteTaskChanges) {
		this.writes.push("updateTask");
		this.editTask(id, () => changes);
	}

	async linkTask(id: string, links: ProviderLinks) {
		this.writes.push("linkTask");
		this.editTask(id, (task) => ({ links: { ...task.links, ...links } }));
	}

	async deleteTask(id: string) {
		this.writes.push("deleteTask");
		this.storedTasks = this.storedTasks.filter((task) => task.id !== id);
	}

	addList(name: string, extra: Partial<HubList> = {}): HubList {
		const list = { id: `list-${++this.counter}`, name, owned: true, links: {}, ...extra };
		this.storedLists.push(list);
		return list;
	}

	addTask(extra: Partial<HubTask> = {}): HubTask {
		const task = { ...newTask(), id: `task-${++this.counter}`, links: {}, ...extra };
		this.storedTasks.push(task);
		return task;
	}

	editList(id: string, change: (list: HubList) => Partial<HubList>) {
		this.storedLists = this.storedLists.map((list) =>
			list.id === id ? { ...list, ...change(list) } : list,
		);
	}

	editTask(id: string, change: (task: HubTask) => Partial<HubTask>) {
		this.storedTasks = this.storedTasks.map((task) =>
			task.id === id ? { ...task, ...change(task) } : task,
		);
	}

	titles(listId: string | null = null): string[] {
		return this.storedTasks
			.filter((task) => task.listId === listId)
			.map((task) => task.title)
			.sort();
	}
}
