const ENVELOPE = /^atd1\.([A-Za-z0-9_-]{1,64})\.[A-Za-z0-9_-]+$/;
const EXPANSION = 8;

export class SealedText {
	static keyOf(value: string): string | null {
		return ENVELOPE.exec(value)?.[1] ?? null;
	}

	static fits(value: string, plainLimit: number): boolean {
		return value.length <= (SealedText.keyOf(value) === null ? plainLimit : plainLimit * EXPANSION);
	}
}
