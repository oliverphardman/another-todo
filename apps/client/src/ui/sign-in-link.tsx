import { AppText } from "./app-text";
import { PressableSurface } from "./pressable-surface";

export interface SignInLinkProps {
	readonly label: string;
	readonly onPress: () => void;
}

export function SignInLink({ label, onPress }: SignInLinkProps) {
	return (
		<PressableSurface
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{ alignItems: "center", paddingVertical: 12, marginTop: 24, minWidth: 260 }}
		>
			<AppText tone="onAccent" style={{ textDecorationLine: "underline" }}>
				{label}
			</AppText>
		</PressableSurface>
	);
}
