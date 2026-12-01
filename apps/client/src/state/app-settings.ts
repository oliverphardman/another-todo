import type { KeyValueStore } from "../storage/key-value-store";
import { Observable } from "./observable";

export const LAYOUT_STYLES = ["cozy", "compact"] as const;
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];
export type RowStyle = LayoutStyle;
export type MenuStyle = LayoutStyle;
export type AddTaskPosition = "top" | "bottom";

export const OPTIONAL_LISTS = ["all", "important", "planned", "completed"] as const;
export type OptionalList = (typeof OPTIONAL_LISTS)[number];

export const SYNC_MINUTES = { min: 1, max: 1440 } as const;

export interface DirectionPreferences {
	readonly receive: boolean;
	readonly send: boolean;
}

export interface SyncPreferences extends DirectionPreferences {
	readonly intervalMinutes: number;
}

export interface MyDayPreferences {
	readonly yesterday: boolean;
	readonly dueToday: boolean;
}

export interface AppSettingsState {
	readonly completionSound: boolean;
	readonly confirmDelete: boolean;
	readonly rowStyle: RowStyle;
	readonly menuStyle: MenuStyle;
	readonly addTaskPosition: AddTaskPosition;
	readonly sync: SyncPreferences;
	readonly server: DirectionPreferences;
	readonly lists: Readonly<Record<OptionalList, boolean>>;
	readonly myDay: MyDayPreferences;
}

export const DEFAULT_SETTINGS: AppSettingsState = {
	completionSound: true,
	confirmDelete: true,
	rowStyle: "cozy",
	menuStyle: "compact",
	addTaskPosition: "top",
	sync: { receive: true, send: true, intervalMinutes: 2 },
	server: { receive: true, send: true },
	lists: { all: true, important: true, planned: true, completed: true },
	myDay: { yesterday: false, dueToday: true },
};

const KEY = "atd.settings";

type Saved = Readonly<Record<string, unknown>>;

export interface SettingsChanges {
	readonly completionSound?: boolean;
	readonly confirmDelete?: boolean;
	readonly rowStyle?: RowStyle;
	readonly menuStyle?: MenuStyle;
	readonly addTaskPosition?: AddTaskPosition;
	readonly sync?: Partial<SyncPreferences>;
	readonly server?: Partial<DirectionPreferences>;
	readonly lists?: Partial<Record<OptionalList, boolean>>;
	readonly myDay?: Partial<MyDayPreferences>;
}

export class AppSettings extends Observable<AppSettingsState> {
	private readonly defaults: AppSettingsState;
	private overrides: Saved = {};

	constructor(
		private readonly storage: KeyValueStore,
		serverDefaults: unknown = null,
	) {
		const defaults = AppSettings.resolve(serverDefaults, DEFAULT_SETTINGS);
		super(defaults);
		this.defaults = defaults;
	}

	get layoutChosen(): boolean {
		return this.overrides.rowStyle !== undefined;
	}

	static minutes(value: number): number {
		return Math.round(Math.min(SYNC_MINUTES.max, Math.max(SYNC_MINUTES.min, value)));
	}

	async load(): Promise<void> {
		const raw = await this.storage.get(KEY);
		if (raw === null) {
			return;
		}
		try {
			this.overrides = AppSettings.section(JSON.parse(raw) as unknown);
		} catch {
			return;
		}
		this.set(AppSettings.resolve(this.overrides, this.defaults));
	}

	change(changes: SettingsChanges): void {
		const merged: Record<string, unknown> = { ...this.overrides };
		for (const [name, value] of Object.entries(changes)) {
			merged[name] =
				typeof value === "object" ? { ...AppSettings.section(merged[name]), ...value } : value;
		}
		this.overrides = merged;
		this.set(AppSettings.resolve(merged, this.defaults));
		void this.storage.set(KEY, JSON.stringify(merged));
	}

	changeSync(sync: Partial<SyncPreferences>): void {
		this.change({ sync });
	}

	changeServer(server: Partial<DirectionPreferences>): void {
		this.change({ server });
	}

	changeMyDay(myDay: Partial<MyDayPreferences>): void {
		this.change({ myDay });
	}

	showList(list: OptionalList, shown: boolean): void {
		this.change({ lists: { [list]: shown } });
	}

	private static resolve(value: unknown, fallback: AppSettingsState): AppSettingsState {
		const saved = AppSettings.section(value);
		const sync = {
			...AppSettings.section(saved.microsoft),
			...AppSettings.section(saved.sync),
		} as Saved;
		const server = AppSettings.section(saved.server);
		const lists = AppSettings.section(saved.lists);
		const myDay = AppSettings.section(saved.myDay);
		const flag = (stored: unknown, otherwise: boolean) =>
			typeof stored === "boolean" ? stored : otherwise;
		const choice = <T extends string>(stored: unknown, choices: readonly T[], otherwise: T) =>
			choices.find((candidate) => candidate === stored) ?? otherwise;
		const minutes = sync.intervalMinutes;
		return {
			completionSound: flag(saved.completionSound, fallback.completionSound),
			confirmDelete: flag(saved.confirmDelete, fallback.confirmDelete),
			rowStyle: choice(saved.rowStyle, LAYOUT_STYLES, fallback.rowStyle),
			menuStyle: choice(saved.menuStyle, LAYOUT_STYLES, fallback.menuStyle),
			addTaskPosition: choice(saved.addTaskPosition, ["top", "bottom"], fallback.addTaskPosition),
			sync: {
				receive: flag(sync.receive, fallback.sync.receive),
				send: flag(sync.send, fallback.sync.send),
				intervalMinutes:
					typeof minutes === "number"
						? AppSettings.minutes(minutes)
						: fallback.sync.intervalMinutes,
			},
			server: {
				receive: flag(server.receive, fallback.server.receive),
				send: flag(server.send, fallback.server.send),
			},
			lists: {
				all: flag(lists.all, fallback.lists.all),
				important: flag(lists.important, fallback.lists.important),
				planned: flag(lists.planned, fallback.lists.planned),
				completed: flag(lists.completed, fallback.lists.completed),
			},
			myDay: {
				yesterday: flag(myDay.yesterday, fallback.myDay.yesterday),
				dueToday: flag(myDay.dueToday, fallback.myDay.dueToday),
			},
		};
	}

	private static section(value: unknown): Saved {
		return typeof value === "object" && value !== null ? (value as Saved) : {};
	}
}
