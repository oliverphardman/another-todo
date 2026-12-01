import { useEffect } from "react";
import { useI18n } from "../i18n/i18n-context";
import { useConfirm } from "./confirm";
import { useContainer } from "./container-context";
import { useEncryptionController } from "./encryption-host";
import { useObservable } from "./hooks";

export interface EncryptionAction {
	readonly key: string;
	readonly label: string;
	readonly run: () => void;
}

export interface EncryptionSettingsState {
	readonly note: string;
	readonly actions: readonly EncryptionAction[];
	readonly error: string | null;
}

export function useEncryptionSettings(): EncryptionSettingsState | null {
	const { encryption } = useContainer();
	const { phase, error } = useObservable(encryption);
	const controller = useEncryptionController();
	const confirm = useConfirm();
	const i18n = useI18n();
	const { t } = i18n;
	useEffect(() => {
		void encryption.refresh();
	}, [encryption]);
	if (phase === "unavailable" || phase === "unknown") {
		return null;
	}
	const enable = async () => {
		const accepted = await confirm({
			title: t("encryption.enableTitle"),
			body: t("encryption.enableBody"),
			confirmLabel: t("encryption.enableConfirm"),
		});
		if (accepted && (await encryption.enable())) {
			controller.showKey(encryption.recoveryKey());
		}
	};
	const disable = async () => {
		const accepted = await confirm({
			title: t("encryption.disableTitle"),
			body: t("encryption.disableBody"),
			confirmLabel: t("encryption.disableConfirm"),
		});
		if (accepted) {
			await encryption.disable();
		}
	};
	const action = (key: string, label: string, run: () => void) => ({ key, label, run });
	const byPhase = {
		off: {
			note: t(encryption.canEncrypt ? "encryption.intro" : "encryption.unsupported"),
			actions: encryption.canEncrypt
				? [action("enable", t("encryption.enable"), () => void enable())]
				: [],
		},
		locked: {
			note: t("encryption.locked"),
			actions: [action("unlock", t("encryption.unlock"), () => controller.askForKey())],
		},
		on: {
			note: t("encryption.on"),
			actions: [
				action("show", t("encryption.showKey"), () => controller.showKey(encryption.recoveryKey())),
				action("disable", t("encryption.disable"), () => void disable()),
			],
		},
	};
	return { ...byPhase[phase], error: error === null ? null : i18n.text(error) };
}
