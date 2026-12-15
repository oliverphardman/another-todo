# Another To Do

> [!CAUTION]
> This software is in alpha. Any data you submit to the live demo may be retained and viewed by the maintainers. Use this software at your own risk!

Welcome to Another To Do (ATD)! This is designed to be a replacement for Microsoft To Do, which is closing in June 2027.

![Another To Do](docs/screenshot.png)

Check out the [live demo](https://itsanothertodo.app/).

## How it works

The iOS, Android, macOS and Windows apps do not need a server. They keep your tasks on the device and bring in your Microsoft To Do, Todoist and Google Tasks accounts, as many as you like, into one place. For each you choose whether to receive its tasks and whether to send tasks to it.

An optional **ATD Server** adds:

- **Cloud Store:** your tasks on all your devices
- **Cloud Sync:** the server takes over your accounts and keeps them in step, so you sign in to them only once
- Sharing, attachments, photo themes, live updates and MCP

The macOS and Windows apps can also [serve MCP to AI tools](docs/mcp.md) on the same computer, without a server.

See [docs/architecture.md](docs/architecture.md).

## Components

| Package                    | What it is                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/client](apps/client) | Expo/React Native app for web, iOS, Android, [macOS](https://microsoft.github.io/react-native-macos/) and [Windows](https://microsoft.github.io/react-native-windows/) |
| [apps/api](apps/api)       | The headless ATD Server: Express on Amazon Lambda Web Functions, or a container                                                                                        |
| [apps/web](apps/web)       | The web app's own server and container image                                                                                                                           |
| [apps/core](apps/core)     | Todo providers, mirroring and MCP, shared by the app and server                                                                                                        |

The server's logic is independent of where it runs: databases, file storage, authentication and real time delivery are swappable providers (DynamoDB, S3, Cognito and API Gateway on AWS; SQLite, local disk and WebSockets in Docker).

## Hosting

Pick one of two ways to run your own ATD Server.

### Option 1: Docker

Two containers: the ATD Server, and the web app.

```sh
git clone https://github.com/oliverphardman/another-todo.git
cd another-todo
ADMIN_PASSWORD='choose-a-password' docker compose up -d
```

Open http://localhost:8080, connect to `http://localhost:3000` and sign in as `admin`. Your data lives in the `data` volume, so back it up. For a public server, put both behind a reverse proxy that terminates HTTPS and forwards WebSockets.

See [docs/self-hosting.md](docs/self-hosting.md) for all the settings and [docs/azure-app-registration.md](docs/azure-app-registration.md) to enable Sign in with Microsoft.

### Option 2: AWS (serverless)

Runs the ATD Server on an Amazon Lambda Web Function with DynamoDB, S3, Cognito, an API Gateway WebSocket API and a scheduled Cloud Sync function, and the web app on S3 and CloudFront. You need an AWS account, a domain you can delegate to Route 53, and Terraform, Node.js, pnpm and the AWS CLI installed.

1. Create the Terraform state bucket (run once; this keeps local state):

   ```sh
   cd infra/bootstrap
   terraform init && terraform apply
   ```

2. Point `backend "s3"` in `infra/main.tf` at your own state bucket, and set `domain_name` (plus any other variables in `infra/variables.tf`, such as `enforced_username` and `server_notice`) in a `terraform.tfvars` file. Set `manage_azure_app = false` unless you are signed in to Azure and want Microsoft sign-in created for you.

3. Build the API and deploy the infrastructure:

   ```sh
   pnpm install
   pnpm --dir apps/api run build
   cd infra
   terraform init && terraform apply
   ```

4. Delegate your domain to the `name_servers` output at your registrar. Web Functions are only available in us-east-1, us-east-2, us-west-2, ap-northeast-1 and eu-west-1.

5. Build and upload the web app:

   ```sh
   infra/deploy-web.sh
   ```

By default Terraform serves everyone as the single `enforced_username` user, with Cloud Sync off. Set `enforced_username` to an empty string to require Cognito sign-in instead. Nobody can sign up unless `self_service_registration` is `true`: create users in the Cognito user pool, or list their Microsoft or Google addresses in `users`. On AWS that list creates no accounts, sets no passwords and offers no task accounts; it only lets those identities register. To deploy automatically when a release is made, see `.github/workflows/deploy.yml`.

## Features

- Use it with no account at all, or link several task services
- Sign in to your ATD Server with a custom login, or a Microsoft or Google account
- Declare users on the server, or let people register themselves
- Attach files to tasks
- Reminders show as browser notifications on the web and as notifications on mobile
- Works offline
