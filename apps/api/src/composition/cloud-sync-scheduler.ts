import type { CloudSyncService } from "../application/cloud-sync-service";

const MINUTE_MS = 60_000;

export class CloudSyncScheduler {
	private timer: ReturnType<typeof setInterval> | undefined;
	private running = false;

	constructor(
		private readonly sync: Pick<CloudSyncService, "syncAll">,
		private readonly intervalMinutes: number,
		private readonly report: (message: string) => void,
	) {}

	start(): void {
		this.stop();
		this.timer = setInterval(() => void this.run(), this.intervalMinutes * MINUTE_MS);
	}

	stop(): void {
		clearInterval(this.timer);
	}

	async run(): Promise<void> {
		if (this.running) {
			return;
		}
		this.running = true;
		try {
			await this.sync.syncAll();
		} catch (error) {
			this.report(`Cloud sync failed: ${String(error)}`);
		} finally {
			this.running = false;
		}
	}
}
