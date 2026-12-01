import type { OwnedData } from "../../src/config/server-settings";

export const ownedData = (
	discard: OwnedData["discard"] = async () => undefined,
	upload: OwnedData["upload"] = async () => undefined,
): OwnedData => ({ discard, upload });
