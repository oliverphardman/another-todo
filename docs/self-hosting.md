# Self-hosting

You do not need a server to use Another To Do. Run an ATD Server to keep tasks on all your devices, and to keep your Microsoft To Do, Todoist and Google Tasks accounts in step centrally. See [architecture.md](architecture.md).

There are two containers:

- `server`: the headless ATD Server, with its API, a SQLite database, local photo storage, real time updates and Cloud Sync.
- `web`: the web app. It is optional if you only use the phone and desktop apps.

You are responsible for your own domain and TLS. Put the container behind a reverse proxy (Caddy, nginx, Traefik) that terminates HTTPS and forwards WebSocket upgrades.

## Quick start

```sh
git clone https://github.com/oliverphardman/another-todo.git
cd another-todo
ADMIN_PASSWORD='choose-a-password' docker compose up -d
```

Open http://localhost:8080, choose to connect to `http://localhost:3000` and sign in as `admin`.

If you leave `ADMIN_PASSWORD` blank on first start, a random password is generated and printed once in the container log (`docker compose logs server`).

Your data lives in the `data` volume (`/data` in the server container): the SQLite database, uploaded photos and the key that signs sessions and encrypts connected accounts. Back up that volume. Losing the key means adding Cloud Sync accounts again.

## Settings

Everything is an environment variable. Set them in your shell, in a `.env` file next to `docker-compose.yml`, or edit the file.

| Container | Variable                                                                                    | Default                                               | What it does                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server    | `PUBLIC_API_URL`                                                                            | `http://localhost:3000`                               | The address people reach the server at, including `https://`. Used in links to uploaded photos and for sign-in redirects. Set it when you add a domain.                        |
| Server    | `ADMIN_PASSWORD`                                                                            | generated                                             | Sets the `admin` password every time the container starts. Remove it afterwards to keep the password you changed it to; the stored password then stays as is.                  |
| Server    | `ADMIN_USERNAME`                                                                            | `admin`                                               | Name of the first (administrator) account.                                                                                                                                     |
| Server    | `ENFORCED_USERNAME`                                                                         | none                                                  | Bypasses authentication entirely: every request is served as this one user. Use it only on a private network.                                                                  |
| Server    | `CORS_ORIGINS`                                                                              | `http://localhost:8080` in Compose                    | Comma-separated origins allowed to call the server from a browser. Include the address of your web app.                                                                        |
| Server    | `SERVER_NOTICE`                                                                             | none                                                  | A yellow notice shown to everyone at the top of the app (for example "This is a shared demo").                                                                                 |
| Server    | `CLOUD_SYNC_INTERVAL_MINUTES`                                                               | `5`                                                   | How often connected accounts are synced, from 1 to 1440. `0` turns Cloud Sync off.                                                                                             |
| Server    | `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`                                                    | none                                                  | Your Microsoft app registration, for Sign in with Microsoft and for adding Microsoft To Do accounts to the server. See [azure-app-registration.md](azure-app-registration.md). |
| Server    | `AZURE_TENANT_ID`                                                                           | `common`                                              | Which Microsoft accounts may sign in: `common`, `consumers`, `organizations` or a tenant id.                                                                                   |
| Server    | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                  | none                                                  | Your Google OAuth client, for adding Google Tasks accounts to the server and, if chosen, Sign in with Google. See [accounts.md](accounts.md).                                  |
| Server    | `SIGN_IN_PROVIDERS`                                                                         | every one set up                                      | Which of those registrations people may sign in to the server with: `microsoft`, `google`, both separated by a comma, or `none`.                                               |
| Server    | `SELF_SERVICE_REGISTRATION`                                                                 | `false`                                               | `true` lets anyone who can reach the server create an account, with a username and password or by signing in with Microsoft or Google.                                         |
| Server    | `USERS`                                                                                     | none                                                  | Accounts to create, and the identities and task accounts connected to them, as JSON. See [Configured users](#configured-users).                                                |
| Server    | `DEFAULT_SETTINGS`                                                                          | none                                                  | Settings apps start with until someone changes them. See below.                                                                                                                |
| Server    | `MAX_UPLOAD_MB`                                                                             | `10`                                                  | Largest file that can be attached to a task, in megabytes. Photos are also limited to 5 MB.                                                                                    |
| Server    | `MEDIA_PUBLIC_URL`                                                                          | `PUBLIC_API_URL`                                      | Another address of this server to upload and download files through, such as `https://files.example.com`.                                                                      |
| Server    | `SECRET_KEY`                                                                                | generated and stored                                  | Key that signs sessions and photo links and encrypts connected accounts. At least 16 characters. Set it to share it between replicas.                                          |
| Server    | `PORT`                                                                                      | `3000`                                                | Port the server listens on. With Docker Compose it is instead the port published on your machine; the container always listens on 3000.                                        |
| Server    | `DATA_DIR`                                                                                  | `/data`                                               | Where the database and photos are stored.                                                                                                                                      |
| Server    | `DATA_PROVIDER`, `MEDIA_PROVIDER`, `AUTH_PROVIDER`, `REALTIME_PROVIDER`, `SECRETS_PROVIDER` | `sqlite`, `disk`, `password`, `websocket`, `key-file` | Which providers the server uses. See below.                                                                                                                                    |
| Web       | `WEB_PORT`                                                                                  | `8080`                                                | Port the web app is published on by Docker Compose; the container listens on `PORT`, 8080.                                                                                     |
| Web       | `ENFORCED_SERVER_URL`                                                                       | none                                                  | Locks the web app to a server. Blank lets people choose one.                                                                                                                   |
| Web       | `WEB_DIR`                                                                                   | `/app/web`                                            | Folder holding the built web app.                                                                                                                                              |

## Default settings

`DEFAULT_SETTINGS` is a JSON object. Include only what you want to change; anything someone changes in an app wins on
that device. This shows every setting with its built-in value:

```json
{
	"completionSound": true,
	"confirmDelete": true,
	"rowStyle": "cozy",
	"menuStyle": "compact",
	"addTaskPosition": "top",
	"sync": { "receive": true, "send": true, "intervalMinutes": 2 },
	"server": { "receive": true, "send": true },
	"lists": {
		"all": true,
		"important": true,
		"planned": true,
		"completed": true
	},
	"myDay": { "yesterday": false, "dueToday": true }
}
```

`completionSound` and `confirmDelete` are `true` or `false`, `rowStyle` (the task style) and `menuStyle` (the list sidebar) are `cozy` or `compact`, `addTaskPosition` is `top` or `bottom`, and `intervalMinutes` is 1 to 1440. `sync` is what a newly added account starts with and how often accounts on the device sync (`microsoft`, its earlier name, still works). `server` chooses what travels to and from the ATD Server. In a
`.env` file, write it on one line in single quotes: `DEFAULT_SETTINGS='{"rowStyle":"compact"}'`. The server refuses
to start if it contains anything else. Apps pick up a change the next time they start.

The macOS and Windows apps ask which task style and menu style to use after the first sign-in. Your `rowStyle` and
`menuStyle` are the options selected when they ask.

## Accounts

Nobody can create their own account unless `SELF_SERVICE_REGISTRATION` is `true`. When it is, the sign-in screen offers **Create account**, and signing in with Microsoft or Google creates one the first time. People who already have an account keep it when you turn it off again. There is no limit on how often accounts can be created, so turn it on only where you are happy for anyone to join.

### Configured users

`USERS` declares accounts without turning registration on:

```json
[
	{
		"username": "sam",
		"initialPassword": "choose-a-long-one",
		"email": "sam@example.com",
		"connectedAccounts": [
			{ "provider": "google", "upn": "sam@gmail.com" },
			{ "provider": "todoist", "upn": "sam@example.com" }
		]
	}
]
```

In a `.env` file, write it on one line in single quotes.

| Field               | What it does                                                                                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `username`          | Required. 1 to 64 letters, digits or `. _ @ + -`.                                                                                                                                                                      |
| `initialPassword`   | At least 8 characters. Used only when the account is first created; changing it later does nothing, and there is no way to change a password yet. Leave it out for someone who only signs in with Microsoft or Google. |
| `email`             | The address lists are shared with. Defaults to the first `upn` that looks like one.                                                                                                                                    |
| `connectedAccounts` | The accounts this person has elsewhere: `provider` (`microsoft`, `google` or `todoist`), `upn` (the address they sign in there with) and, optionally, `services`.                                                      |

A provider can offer sign-in (`authentication`), tasks (`tasks`) or both: Microsoft and Google offer both, Todoist only tasks. Each connected account uses everything its provider offers unless `services` narrows it, for example `"services": ["tasks"]`.

- **authentication:** signing in with that identity signs in as this user. The provider must be set up for sign-in, or the server does not start. Google addresses must be verified. Microsoft names are trusted for personal accounts, or when `AZURE_TENANT_ID` names your own directory: with `common` or `organizations`, a work account from another directory is not matched, because its owner's administrator can give it any name.
- **tasks:** Settings offers the person **Add … for … to the server** until they have connected it. The server cannot connect it for them, as only they can consent.

Removing someone from `USERS` does not delete their account or its password; it only stops their connected identities signing in as them. The server refuses to start if `USERS` contains anything else.

### Creating accounts yourself

The administrator can also create accounts with the API:

```sh
TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"admin","password":"..."}' | jq -r .accessToken)

curl -X POST http://localhost:3000/auth/users \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"username":"sam","password":"a long password","email":"sam@example.com"}'
```

Lists are shared with other people by the email address (or username) of their account.

## Clients

- **Web:** served by the `web` container. It always needs a server: unless `ENFORCED_SERVER_URL` is set it asks for the address.
- **iOS, Android, macOS, Windows:** use the builds attached to each GitHub release. At first start the app asks for your server address, or you can use it without one. The address is saved; **Change server** on the sign-in screen forgets it, and also removes the local copy of the previous server's tasks so they are never sent to the new one.
- **Building a client yourself:** set `EXPO_PUBLIC_ENFORCED_SERVER_URL` at build time to lock the build to your server and skip the prompt.

## Behind a reverse proxy

Give the server and the web app an address each. Forward everything for the server, including WebSocket upgrades on `/realtime`, to port 3000, and the web app to port 8080. With Caddy:

```
todo.example.com {
	reverse_proxy localhost:8080
}

api.todo.example.com {
	reverse_proxy localhost:3000
}
```

Then set `PUBLIC_API_URL=https://api.todo.example.com`, `CORS_ORIGINS=https://todo.example.com` and, to skip the address prompt, `ENFORCED_SERVER_URL=https://api.todo.example.com`.

Uploaded files are served by the same server under `/media`, so they already use your domain. To give them their own
subdomain, proxy it to the same port and set `MEDIA_PUBLIC_URL=https://files.example.com`.

## Swapping providers

The logic never talks to a database, file store or identity service directly. It depends on small interfaces, and each is chosen by a variable:

| Variable            | Choices                   | Notes                                                                                          |
| ------------------- | ------------------------- | ---------------------------------------------------------------------------------------------- |
| `DATA_PROVIDER`     | `sqlite`                  | `dynamodb` in the AWS build                                                                    |
| `MEDIA_PROVIDER`    | `disk`                    | `s3` in the AWS build                                                                          |
| `AUTH_PROVIDER`     | `password`, `enforced`    | `cognito` in the AWS build. `enforced` is chosen automatically when `ENFORCED_USERNAME` is set |
| `REALTIME_PROVIDER` | `websocket`               | `apigateway` in the AWS build                                                                  |
| `SECRETS_PROVIDER`  | `key-file`, `environment` | `environment` (requires `SECRET_KEY`) in the AWS build                                         |

The same code also runs serverless on AWS (Lambda Web Functions, DynamoDB, S3, Cognito, API Gateway); see [api.puml](api.puml) and the `infra` directory. [providers.puml](providers.puml) shows how the pieces fit together. To add another database or storage backend, add one provider under `apps/api/src/infrastructure` and register it in the entry point; nothing else changes.

## Upgrading from a single container

Earlier releases ran one `another-todo` container that also served the web app. The web app is now the separate `web` container, on port 8080, and `ENFORCED_SERVER_URL` belongs to it. Your `data` volume is unchanged. If a proxy sent the web app's address to port 3000, point it at 8080 and give the server its own address; people using the apps need to change to that address.

## Updating

```sh
git pull
docker compose up -d --build
```

The database is created and upgraded on start. Nothing in the volume is touched.
