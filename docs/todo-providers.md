# Todo providers

A provider is a service that holds tasks and lists. Microsoft To Do, Todoist and Google Tasks are providers in `apps/core`, which both the apps and the ATD Server use. The ATD Server is itself a provider: the app's primary store.

| Diagram                                              | Shows                          |
| ---------------------------------------------------- | ------------------------------ |
| [multi-provider.puml](multi-provider.puml)           | The hub and its accounts       |
| [multi-provider-sync.puml](multi-provider-sync.puml) | How an account is mirrored     |
| [todo-providers.puml](todo-providers.puml)           | The interfaces and classes     |
| [offline-sync.puml](offline-sync.puml)               | Offline editing and the outbox |

The ATD Server's [infrastructure providers](providers.puml), for databases and sign-in, are unrelated.

## The hub

One store is the center: the device's local database, or the ATD Server's database during Cloud Sync. Providers never talk to each other. Each is mirrored with the hub, and changes travel between services through it.

| Role     | Provider              | Synced by        | How                                                                         |
| -------- | --------------------- | ---------------- | --------------------------------------------------------------------------- |
| Primary  | ATD Server (optional) | `SyncEngine`     | Sends queued changes in order, then replaces the local copy with a pull     |
| Mirrored | Every linked account  | `ProviderMirror` | Compares both sides with what they last agreed on and copies changes across |

The UI never calls a provider, so editing works offline.

## The interface

`TodoProvider` (`apps/core/src/todo-provider.ts`) has `tasks` and `lists` repositories, `identify()`, `taskFields` and `hidesOldCompletedTasks`. It speaks in plain data: a title, completion, importance, a due day, a note and steps. Nothing about a service's URLs or response shapes appears in it.

The primary provider implements the app's wider `CompleteTodoProvider` (`apps/client/src/providers`), which adds groups, view settings, ordering and linking, keeps the caller's ids and ignores a repeated create.

### Rules

- Return the item's id from `create`, and use the provider's ids for references. A `listId` of `null` is the default list, which `lists.all()` leaves out.
- Reject unknown ids with `ProviderRejectedError`.
- Apply only the changes given. A field that is absent stays as it is.
- Delete a list's tasks with the list.
- List only supported fields in `taskFields`.
- Return everything from `all()`: a partial result looks like deletions. A service that stops showing old completed tasks sets `hidesOldCompletedTasks`.

## What each service stores

| Field      | Microsoft To Do | Todoist                   | Google Tasks |
| ---------- | --------------- | ------------------------- | ------------ |
| Title      | Yes             | Yes                       | Yes          |
| Completed  | Yes             | Yes                       | Yes          |
| Importance | Yes             | Priority 3 and 4 are high | No           |
| Due date   | Yes             | Date only                 | Yes          |
| Note       | Yes             | Description               | Yes          |
| Steps      | Checklist       | Subtasks                  | Subtasks     |

## Mirroring

A `LinkLedger` per account records, for each remote item, the local item and the content each side last agreed on. Content the hub has to shorten or name (a very long note, an empty title) is never written back to the service.

| Situation                                          | Result                                       |
| -------------------------------------------------- | -------------------------------------------- |
| New on the provider                                | Imported                                     |
| New locally, with no id for this provider          | Created on the provider, and the id recorded |
| Changed on one side                                | The changed fields are copied to the other   |
| Changed on both                                    | The provider wins                            |
| In the ledger, deleted on one side                 | Deleted on the other                         |
| Known only by its id on the item, missing remotely | Left alone                                   |

Receiving and sending can each be turned off.

## Avoiding duplicates

Every task, list and group carries a `providers` map: a provider id (a UUID that is the same everywhere) to the item's id there. The ATD Server stores it.

1. The app syncs with the primary provider before mirroring.
2. A local item whose map names the remote item is adopted.
3. An imported item's local id is derived from the provider id and the remote id.
4. A list with the same name, or a task with the same content in the same list, that has no id for this provider is adopted. This merges what two services, or two devices without a server, both have.
5. A local item that has an id for the provider is never created there again.

### Backup: the id stored on Microsoft tasks

A task sent to Microsoft To Do carries its Another To Do id in a `linkedResources` entry (application name `Another To Do`), set in the request that creates it. It is read only when neither the ledger, the `providers` map nor a derived id knows the remote task, and it is tried before matching by content. The provider wins any difference, except that a task whose steps were only partly created gets the rest sent. Microsoft To Do may show the entry on the task.

Copies can still happen if two devices send the same new item before either has the other's link, or if identical items differ in a field one service does not store.

## One connection for each account

`identify()` names the account behind a sign-in, so it is held once. The ATD Server renews a connected account instead of adding it again. An app connected to a server never mirrors a provider: it adds accounts to the server, and moves there any it still holds, or drops them if the server already has them.

## Errors

| Error                      | Meaning            | Primary: sending a change             |
| -------------------------- | ------------------ | ------------------------------------- |
| `ProviderUnavailableError` | Temporary          | Keep it and stop until the next sync  |
| `ProviderRejectedError`    | Will never succeed | Drop it, count it and tell the person |
| `AuthRequiredError`        | Sign-in is needed  | Keep it and ask for sign-in           |

A mirror run stops at the first error and tries again. Of that run, the ledger keeps only what had been recorded when it last created an item on the provider.

## Adding a provider

1. Create `apps/core/src/providers/<name>/` implementing `TodoProvider`, reaching the service through `ProviderHttp`.
2. Add its credentials to `provider-credentials.ts` and construct it in `ProviderFactory`.
3. Add it to `apps/core/test/todo-provider-contract.test.ts` with a fake of the service. Every provider must pass.
4. In the app, add an `AccountAuthorizer` in `container.ts` and its name to the message catalog. Add the kind to `PROVIDER_KINDS` and to `openapi.json`.

## Limits

| Gap                         | Detail                                                                      |
| --------------------------- | --------------------------------------------------------------------------- |
| Groups and My Day           | Not sent to other services                                                  |
| Moving a task between lists | A mirrored task stays in its original list on the other service             |
| Conflicts between services  | With several accounts, the one that syncs last wins                         |
| Older completed tasks       | Todoist is read back about three months                                     |
| Features of the ATD Server  | Sharing, photos, attachments and live updates are not behind this interface |
