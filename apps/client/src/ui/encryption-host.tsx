import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useI18n } from "../i18n/i18n-context";
import { Observable } from "../state/observable";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { PromptDialog } from "./prompt-dialog";

export type EncryptionPrompt =
	{ readonly kind: "unlock" } | { readonly kind: "key"; readonly key: string } | null;

export class EncryptionController extends Observable<EncryptionPrompt> {
	constructor() {
		super(null);
	}

	askForKey(): void {
		this.set({ kind: "unlock" });
	}

	showKey(key: string | null): void {
		this.set(key === null ? null : { kind: "key", key });
	}

	close(): void {
		this.set(null);
	}
}

const EncryptionContext = createContext<EncryptionController | null>(null);

export function useEncryptionController(): EncryptionController {
	return useContext(EncryptionContext)!;
}

export function EncryptionHost({ children }: { children: ReactNode }) {
	const { encryption } = useContainer();
	const controller = useMemo(() => new EncryptionController(), []);
	const prompt = useObservable(controller);
	const { t } = useI18n();
	const close = () => controller.close();
	return (
		<EncryptionContext.Provider value={controller}>
			<View style={{ flex: 1 }}>
				{children}
				{prompt?.kind === "unlock" ? (
					<PromptDialog
						title={t("encryption.title")}
						help={t("encryption.unlockHelp")}
						label={t("encryption.keyLabel")}
						confirmLabel={t("encryption.unlockConfirm")}
						cancelLabel={t("encryption.cancel")}
						onSubmit={(entered) => {
							close();
							void encryption.unlock(entered);
						}}
						onClose={close}
					/>
				) : null}
				{prompt?.kind === "key" ? (
					<PromptDialog
						title={t("encryption.keyTitle")}
						help={t("encryption.keyHelp")}
						label={t("encryption.keyLabel")}
						confirmLabel={t("encryption.done")}
						cancelLabel={null}
						value={prompt.key}
						onSubmit={close}
						onClose={close}
					/>
				) : null}
			</View>
		</EncryptionContext.Provider>
	);
}
