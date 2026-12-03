import { nativeSettingsBridge } from "./native-settings-bridge";

export interface NativeSettingsOption {
	readonly value: string;
	readonly label: string;
}

export interface NativeAccount {
	readonly id: string;
	readonly title: string;
	readonly detail: string | null;
	readonly receiveLabel: string;
	readonly sendLabel: string;
	readonly reconnectLabel: string | null;
	readonly moveLabel: string | null;
	readonly receive: boolean;
	readonly send: boolean;
	readonly intervalMinutes: number;
	readonly syncing: boolean;
}

export interface NativeAccountOffer {
	readonly kind: string;
	readonly label: string;
	readonly note: string | null;
}

export interface NativeSettingsRow {
	readonly kind:
		| "choice"
		| "preview"
		| "menuPreview"
		| "toggle"
		| "number"
		| "text"
		| "note"
		| "action"
		| "button"
		| "accounts";
	readonly key: string;
	readonly label: string;
	readonly value?: string;
	readonly detail?: string;
	readonly enabled?: boolean;
	readonly height?: number;
	readonly options?: readonly NativeSettingsOption[];
	readonly accounts?: readonly NativeAccount[];
	readonly offers?: readonly NativeAccountOffer[];
	readonly strings?: Readonly<Record<string, string>>;
}

export interface NativeSettingsSection {
	readonly key: string;
	readonly title: string;
	readonly rows: readonly NativeSettingsRow[];
}

export interface NativeSettingsModel {
	readonly sections: readonly NativeSettingsSection[];
}

export interface NativeSettingsChange {
	readonly key: string;
	readonly value: string;
}

export interface NativeSettingsBridge {
	isAvailable(): boolean;
	show(model: NativeSettingsModel): void;
	nextChange(): Promise<NativeSettingsChange | null>;
}

export class NativeSettings {
	static bridge: NativeSettingsBridge = nativeSettingsBridge;
}
