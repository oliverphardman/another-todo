import { AttachmentService } from "../../src/application/attachment-service";
import { InMemoryAttachmentRepository } from "../../src/infrastructure/memory/in-memory-attachment-repository";
import { PhotoService } from "../../src/application/photo-service";
import { ViewSettingsService } from "../../src/application/view-settings-service";
import { InMemoryPhotoRepository } from "../../src/infrastructure/memory/in-memory-photo-repository";
import { InMemoryViewSettingsRepository } from "../../src/infrastructure/memory/in-memory-view-settings-repository";
import { FakeMediaStorage } from "./fake-media-storage";
import { ListService } from "../../src/application/list-service";
import type { Clock, IdGenerator } from "../../src/application/ports";
import { TaskService } from "../../src/application/task-service";
import { InMemoryTaskRepository } from "../../src/infrastructure/memory/in-memory-task-repository";
import { EncryptionGate } from "../../src/application/encryption-service";
import { SharedAccess } from "../../src/application/shared-access";
import { ShareService } from "../../src/application/share-service";
import { InMemoryShareRepository } from "../../src/infrastructure/memory/in-memory-share-repository";
import { FakeUserDirectory } from "./fake-user-directory";
import { GroupService } from "../../src/application/group-service";
import { InMemoryGroupRepository } from "../../src/infrastructure/memory/in-memory-group-repository";
import { InMemoryTodoListRepository } from "../../src/infrastructure/memory/in-memory-todo-list-repository";

export class FixedClock implements Clock {
	constructor(private current = new Date("2026-01-01T00:00:00Z")) {}

	now(): Date {
		return this.current;
	}

	advance(ms: number): void {
		this.current = new Date(this.current.getTime() + ms);
	}
}

export class SequenceIds implements IdGenerator {
	private count = 0;

	next(): string {
		this.count += 1;
		return `id-${this.count}`;
	}
}

export interface TestServices {
	readonly tasks: TaskService;
	readonly lists: ListService;
	readonly settings: ViewSettingsService;
	readonly photos: PhotoService;
	readonly attachments: AttachmentService;
	readonly groups: GroupService;
	readonly shares: ShareService;
	readonly directory: FakeUserDirectory;
	readonly storage: FakeMediaStorage;
	readonly settingsRepository: InMemoryViewSettingsRepository;
	readonly listRepository: InMemoryTodoListRepository;
}

export const OPEN_GATE = new EncryptionGate({ profile: async () => null });

export function createServices(clock = new FixedClock()): TestServices {
	const tasks = new InMemoryTaskRepository();
	const lists = new InMemoryTodoListRepository();
	const settings = new InMemoryViewSettingsRepository();
	const photos = new InMemoryPhotoRepository();
	const groupRepository = new InMemoryGroupRepository();
	const shareRepository = new InMemoryShareRepository();
	const access = new SharedAccess(shareRepository);
	const directory = new FakeUserDirectory();
	const storage = new FakeMediaStorage();
	const ids = new SequenceIds();
	const attachments = new AttachmentService(
		new InMemoryAttachmentRepository(),
		tasks,
		storage,
		ids,
		clock,
		OPEN_GATE,
	);
	return {
		tasks: new TaskService(tasks, lists, access, ids, clock, attachments),
		lists: new ListService(
			lists,
			tasks,
			settings,
			groupRepository,
			access,
			ids,
			clock,
			attachments,
		),
		shares: new ShareService(shareRepository, lists, access, directory, clock, OPEN_GATE),
		directory,
		groups: new GroupService(groupRepository, lists, ids, clock),
		settings: new ViewSettingsService(settings, photos, clock),
		photos: new PhotoService(photos, settings, storage, ids, clock),
		attachments,
		storage,
		settingsRepository: settings,
		listRepository: lists,
	};
}

export function createService(clock = new FixedClock()): TaskService {
	return createServices(clock).tasks;
}
