# Accounts

What each service needs before it can be added.

## On a device or on the ATD Server

Accounts need no server: without one, each app syncs the accounts added to it.

When an app is connected to an ATD Server, the server alone syncs your accounts, even while every app is closed, and your other devices need no sign-in of their own. Accounts already on a device are moved to the server once your tasks have reached it. One the server cannot take stays listed as not syncing until you move or remove it: that happens when the server has Cloud Sync off or end-to-end encryption is on, and for a Microsoft account added in a browser (add it from a mobile or desktop app instead).

An account is held once. If a sign-in expires, use **Sign in to … again** on the account; its settings are kept. The service must be reachable while you sign in.

Repeating tasks completed on a service or through MCP get their next occurrence from the server.

## Todoist

Paste your personal API token from Todoist (Settings, Integrations, Developer). Works in every app, and on the ATD Server.

## Microsoft To Do

- **iOS, Android, macOS, Windows:** sign in when asked; the apps carry a registered client.
- **Web:** works with the official hosted app. For your own web app, register a Microsoft Entra application with a **Single-page application** redirect of `https://your-web-app/auth/microsoft`, allow personal accounts and the delegated `Tasks.ReadWrite` permission, then set `MICROSOFT_CLIENT_ID` on the web container.
- **On the ATD Server:** add it from a mobile or desktop app. Microsoft does not let a server renew a sign-in made in a browser.

## Google Tasks

No client is built in, so Google Tasks is offered only where one is configured.

1. In the Google Cloud console enable the **Google Tasks API** and create an OAuth client of type **Web application**.
2. Add `https://your-web-app/auth/google` as an authorized redirect URI.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the web container. The secret is sent to the browser, as it must be for the app to sign in without a server of its own, so use a client that exists only for this.

Builds of your own can set `EXPO_PUBLIC_GOOGLE_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_CLIENT_SECRET`. Google restricts the `anothertodo://` redirect used by the phone and desktop apps, so signing in to Google from them has not been made to work.

## What has been tested

The three services are exercised against fakes of their APIs. Todoist and Google Tasks have not been tried against the real services.
