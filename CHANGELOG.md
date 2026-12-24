# Changelog

## [3.2.2](https://github.com/oliverphardman/another-todo/compare/v3.2.1...v3.2.2) (2026-12-24)


### Fixes

* **api:** advertise the MCP scopes the app client allows ([#50](https://github.com/oliverphardman/another-todo/issues/50)) ([d658ff4](https://github.com/oliverphardman/another-todo/commit/d658ff4a60b11c645fa3ae27d527f6424ebf2603))

## [3.2.1](https://github.com/oliverphardman/another-todo/compare/v3.2.0...v3.2.1) (2026-12-23)


### Fixes

* **client:** make the Android side menu follow and fling smoothly ([#51](https://github.com/oliverphardman/another-todo/issues/51)) ([d134f64](https://github.com/oliverphardman/another-todo/commit/d134f646bf385c5b4a56b96459ec8450571c6c47))

## [3.2.0](https://github.com/oliverphardman/another-todo/compare/v3.1.0...v3.2.0) (2026-12-17)


### Features

* **client:** navigate lists and tasks with the arrow keys ([10a00d5](https://github.com/oliverphardman/another-todo/commit/10a00d50941d35af5419c6669b2ef086333af2f9))
* **client:** navigate lists and tasks with the arrow keys ([#48](https://github.com/oliverphardman/another-todo/issues/48)) ([a2c46de](https://github.com/oliverphardman/another-todo/commit/a2c46de5fa0e1ab2a58a5ccba56b57458ed8d77f))


### Fixes

* **client:** build the Windows app through pnpm ([9fa09d9](https://github.com/oliverphardman/another-todo/commit/9fa09d9ee54e1102eeef5838aae123b4a9764e5f))
* **client:** compile the Windows MCP listener ([7149a9d](https://github.com/oliverphardman/another-todo/commit/7149a9d371448ab4be20cce350814dc465025249))
* **client:** keep the completed tick visible in dark mode ([#46](https://github.com/oliverphardman/another-todo/issues/46)) ([80d5f89](https://github.com/oliverphardman/another-todo/commit/80d5f898de249925c568906f4f88adbc6ce6ede1))

## [3.1.0](https://github.com/oliverphardman/another-todo/compare/v3.0.0...v3.1.0) (2026-12-16)


### Features

* serve MCP locally from the desktop apps ([#43](https://github.com/oliverphardman/another-todo/issues/43)) ([319ae0a](https://github.com/oliverphardman/another-todo/commit/319ae0a882377684cd557b60dfc76ac32ec171d8))


### Fixes

* **client:** allow spaces in the search field ([205d77c](https://github.com/oliverphardman/another-todo/commit/205d77ca649eb7aaae9b1acea7a2296ccbdc23b6))
* **client:** allow spaces in the search field ([#41](https://github.com/oliverphardman/another-todo/issues/41)) ([b625e1f](https://github.com/oliverphardman/another-todo/commit/b625e1fcf38367030ca528ffe05850ebc6393ae5))
* **infra:** key the API bundle by its hex hash ([#45](https://github.com/oliverphardman/another-todo/issues/45)) ([8099317](https://github.com/oliverphardman/another-todo/commit/8099317525d05094d2a1e9d035ebe8e943e3bea5))

## [3.0.0](https://github.com/oliverphardman/another-todo/compare/v2.2.0...v3.0.0) (2026-12-03)


### ⚠ BREAKING CHANGES

* make the ATD Server a headless sync server with its own sign-in and users ([#36](https://github.com/oliverphardman/another-todo/issues/36))
* **api:** signing in with Microsoft or Google no longer creates an account unless SELF_SERVICE_REGISTRATION is true or USERS lists the identity.
* the web container no longer takes GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET. Set them on the server instead, and register <PUBLIC_API_URL>/auth/accounts/google/callback as a redirect URI.
* the web app can no longer be used without a server or link accounts to itself; accounts are only added to its server. The web container's MICROSOFT_CLIENT_ID variable and the browser redirect for adding Microsoft To Do are gone.
* **client:** the apps can no longer turn on, unlock or read end-to-end encrypted tasks. Turn encryption off before upgrading.
* **api:** the /encryption routes are gone and the server no longer accepts or refuses sealed text. Anyone using encryption must turn it off before upgrading, or their tasks stay unreadable.
* **client:** leave all account syncing to a connected server

### Features

* add accounts from any app through the server's sign-in ([1aa0870](https://github.com/oliverphardman/another-todo/commit/1aa08706e8e7b1e5387efefbee5f83027ea33b9a))
* **api:** connect each account once and recognize it when it signs in again ([e7b0e7f](https://github.com/oliverphardman/another-todo/commit/e7b0e7f763881e5da06acbb6d08e2aa899fd6326))
* **api:** create the next occurrence of repeating tasks without an app open ([24dac0e](https://github.com/oliverphardman/another-todo/commit/24dac0eb1ab3d1aa61930e5656c641019c73a10c))
* **api:** gate self-service registration and configure users ([3db61fd](https://github.com/oliverphardman/another-todo/commit/3db61fd72e57037cf5ddb05fe82b124d62a1f943))
* **api:** remove end-to-end encryption ([1344308](https://github.com/oliverphardman/another-todo/commit/134430805ecade51a8c93ee8cf003f59ff8ca309))
* **api:** sign in to accounts with the server's own app registration ([e87812e](https://github.com/oliverphardman/another-todo/commit/e87812e2cc9268e8790a8234c271123a4be85a15))
* **client:** create accounts where allowed and add a user's listed accounts ([a6b11fb](https://github.com/oliverphardman/another-todo/commit/a6b11fbff9715fd0feb24c0a6f3a00b6878234ed))
* **client:** leave all account syncing to a connected server ([e144ed2](https://github.com/oliverphardman/another-todo/commit/e144ed249d5851647c150be96ede0af2728be729))
* **client:** remove end-to-end encryption ([4d761a6](https://github.com/oliverphardman/another-todo/commit/4d761a6a15364cf4e4adb4d21194e5c71256f4bd))
* **client:** sign accounts in again and keep one connection for each ([8d440c1](https://github.com/oliverphardman/another-todo/commit/8d440c17b130eb232f4570492aaadf38c402640a))
* **infra:** configure the server's account sign-in and Google sign-in ([b91f224](https://github.com/oliverphardman/another-todo/commit/b91f224fe1c2f3049f89ae222ecbd9a50b3443ae))
* **infra:** gate Cognito sign-up and configure registration and users ([81e4b7f](https://github.com/oliverphardman/another-todo/commit/81e4b7fb11fad3bcfe030d2a8901a7d25a164daa))
* make the ATD Server a headless sync server with its own sign-in and users ([#36](https://github.com/oliverphardman/another-todo/issues/36)) ([f80bfb3](https://github.com/oliverphardman/another-todo/commit/f80bfb347bdd5b255090e03d86d8e93b660d28e3))
* require an ATD Server for the web app ([d4d9299](https://github.com/oliverphardman/another-todo/commit/d4d9299886e6008602e329cefcc8f0361dde152e))

## [2.2.0](https://github.com/oliverphardman/another-todo/compare/v2.1.0...v2.2.0) (2026-12-03)


### Features

* **core:** store the task id on Microsoft To Do tasks as a backup identity ([42c468b](https://github.com/oliverphardman/another-todo/commit/42c468b7364f92817af09dc83342fc7bbfd7cf6c))


### Fixes

* stop large syncs exhausting memory and remember what was sent when a run fails ([a88ca35](https://github.com/oliverphardman/another-todo/commit/a88ca35a3cd2512d46574853890304a21e632130))

## [2.1.0](https://github.com/oliverphardman/another-todo/compare/v2.0.0...v2.1.0) (2026-12-02)


### Features

* **client:** list accounts in settings with per-account sync interval and sync now ([225bb39](https://github.com/oliverphardman/another-todo/commit/225bb3903efa8c9aa08a5928bc554ce063b08ec5))

## [2.0.0](https://github.com/oliverphardman/another-todo/compare/v1.7.0...v2.0.0) (2026-12-01)


### ⚠ BREAKING CHANGES

* decentralized accounts with an optional ATD Server ([#28](https://github.com/oliverphardman/another-todo/issues/28))
* the server image no longer serves the web app. Docker Compose now runs a server container and a separate web container.
* **client:** link multiple Microsoft, Todoist and Google accounts

### Features

* **api:** keep connected accounts in step with Cloud Sync ([1446826](https://github.com/oliverphardman/another-todo/commit/1446826726b79c7f0ab9e41ac88576868352d286))
* **api:** let a user end-to-end encrypt what the server stores ([aa43e91](https://github.com/oliverphardman/another-todo/commit/aa43e9174133af3b0e14001fb714b9d1a5e2823b))
* call the optional server the ATD Server ([b81b9eb](https://github.com/oliverphardman/another-todo/commit/b81b9eb5c39aa9d367dd591289a5afa6fd6c3883))
* **client:** add accounts to the server or move them there for Cloud Sync ([4d08ad2](https://github.com/oliverphardman/another-todo/commit/4d08ad2230061e920c9b7eb824e48374dbc40b3c))
* **client:** link multiple Microsoft, Todoist and Google accounts ([00ae5b4](https://github.com/oliverphardman/another-todo/commit/00ae5b4f1f1280c2fded2ea93a8620766ff14cf6))
* **client:** work without a server and connect one later ([47a8042](https://github.com/oliverphardman/another-todo/commit/47a8042ea9ca671685f9836f8dd6f52f82689db4))
* **core:** add a shared package for todo providers and mirroring ([eab3df6](https://github.com/oliverphardman/another-todo/commit/eab3df68024bbadbd3951570456b151f1c20ec96))
* decentralized accounts with an optional ATD Server ([#28](https://github.com/oliverphardman/another-todo/issues/28)) ([3335c3c](https://github.com/oliverphardman/another-todo/commit/3335c3cca8ee2fbbbca6b527559da38717bdc19a))
* end-to-end encrypt tasks kept on an ATD Server ([a220fcb](https://github.com/oliverphardman/another-todo/commit/a220fcb22e676e0d0c02d867339023ddae25dc26))
* ship the ATD Server headless and the web app as its own image ([bec618a](https://github.com/oliverphardman/another-todo/commit/bec618a851a0eb81f80edbde56202e51b49e9fc3))


### Fixes

* **client:** ask to sign in when a server is connected after device use ([b86728a](https://github.com/oliverphardman/another-todo/commit/b86728a834be498ff424bbcb9e725d3ab2ab2cc8))
* **client:** show the whole recovery key, selectable ([8cb4d95](https://github.com/oliverphardman/another-todo/commit/8cb4d958dd064e3ba411a424be313917a93fb0aa))
* **core:** never write content the hub had to change back to a provider ([d1ee12b](https://github.com/oliverphardman/another-todo/commit/d1ee12b941067252a9f035b02e1b0ed231d681c4))

## [1.7.0](https://github.com/oliverphardman/another-todo/compare/v1.6.1...v1.7.0) (2026-11-28)


### Features

* add completion sound and delete confirmation settings ([fcb9d9b](https://github.com/oliverphardman/another-todo/commit/fcb9d9bcc7e89ad694c2c7f997dd646f7c6a276f))
* **client:** add general settings and polish check circles and panes ([#26](https://github.com/oliverphardman/another-todo/issues/26)) ([7ec2ca0](https://github.com/oliverphardman/another-todo/commit/7ec2ca072de6ec97e629eace2dbe2d312453355c))
* **client:** animate check circles while pressed and when toggled ([f1d628e](https://github.com/oliverphardman/another-todo/commit/f1d628e86daef7a4757f7daacbd67d3dd80f1279))


### Fixes

* **client:** keep the standard Add a Task fill for color themes ([2310b82](https://github.com/oliverphardman/another-todo/commit/2310b82e905c2fe267b877744c5825fb1335d8be))
* **client:** match the list margin under a bottom Add a Task field ([a39a087](https://github.com/oliverphardman/another-todo/commit/a39a0876269dbcf2266faa53d75b4e112d428ed9))
* **client:** stop lists scrolling sideways and wrap long task details ([503888a](https://github.com/oliverphardman/another-todo/commit/503888a547c86869db29a01c9ffcb2bf88cbe37c))


### Performance

* **client:** slide the details pane without re-laying out the list ([7744f96](https://github.com/oliverphardman/another-todo/commit/7744f96daf4bf7bf1d133a3f3d5d2159dc425ac9))

## [1.6.1](https://github.com/oliverphardman/another-todo/compare/v1.6.0...v1.6.1) (2026-11-27)


### Fixes

* **client:** bundle the preset photos in the Windows app ([e482c97](https://github.com/oliverphardman/another-todo/commit/e482c976f6d7ce3944147d6b6c17c473032281c3))
* **client:** bundle the preset photos in the Windows app ([#24](https://github.com/oliverphardman/another-todo/issues/24)) ([12ec4d1](https://github.com/oliverphardman/another-todo/commit/12ec4d17da7e56f3e3af6b32089dece53d802131))

## [1.6.0](https://github.com/oliverphardman/another-todo/compare/v1.5.2...v1.6.0) (2026-11-27)


### Features

* add a menu style setting alongside the task style ([e4f5a3b](https://github.com/oliverphardman/another-todo/commit/e4f5a3bdaa790e6b70793208acd0c35a2c173af8))
* **api:** accept preset photo themes ([532f576](https://github.com/oliverphardman/another-todo/commit/532f576e30aa2e19c3079922e1b6105e2dd687da))
* **client:** ask desktop users to choose a layout style after sign-in ([15870e5](https://github.com/oliverphardman/another-todo/commit/15870e57b72a981e407a9ce25f657c86f3131331))
* **client:** export lists to CSV, XLSX, JSON and PDF ([3865321](https://github.com/oliverphardman/another-todo/commit/386532148b8fd757f7f2b015d8c15dea55eb4fb5))
* **client:** export to PDF on Windows through WebView2 ([978d1d2](https://github.com/oliverphardman/another-todo/commit/978d1d239b7b70a3dd0db5f22cee6b4c0f3f71a7))
* **client:** include royalty-free photos in the theme menu ([0d801a8](https://github.com/oliverphardman/another-todo/commit/0d801a899e235a5a69c0b3cf6e323949708d49d0))
* **client:** restyle the Add a Task field to follow the list theme ([53fc480](https://github.com/oliverphardman/another-todo/commit/53fc480536a25436125a01cf8d16a069a6f0ad26))


### Fixes

* **client:** give each sort option its own menu icon ([ff0dd6a](https://github.com/oliverphardman/another-todo/commit/ff0dd6a066f3f07d3b0293296fad782fe612887d))
* **client:** give the cozy menu style the same colors as compact ([21787fe](https://github.com/oliverphardman/another-todo/commit/21787fe63f2cce0c7823b6571a82d5b5699b7643))

## [1.5.2](https://github.com/oliverphardman/another-todo/compare/v1.5.1...v1.5.2) (2026-11-27)


### Fixes

* **infra:** leave blank variables off the Web Function ([05bf6a0](https://github.com/oliverphardman/another-todo/commit/05bf6a05bd5fe0c981eedcabe675602309e94c87))
* **infra:** leave blank variables off the Web Function ([#21](https://github.com/oliverphardman/another-todo/issues/21)) ([f6ff93c](https://github.com/oliverphardman/another-todo/commit/f6ff93ce3940cf571e4ccb5df7d97de1cb700263))

## [1.5.1](https://github.com/oliverphardman/another-todo/compare/v1.5.0...v1.5.1) (2026-11-27)


### Performance

* **client:** faster list switching and closer compact rows ([#19](https://github.com/oliverphardman/another-todo/issues/19)) ([ba2310b](https://github.com/oliverphardman/another-todo/commit/ba2310b3d0badf14ee78104197af261fcc906155))
* **client:** make switching between lists fast ([6653501](https://github.com/oliverphardman/another-todo/commit/66535012ddc9a4b51b5ed62f6bdcbe91433b1078))

## [1.5.0](https://github.com/oliverphardman/another-todo/compare/v1.4.0...v1.5.0) (2026-11-26)


### Features

* add settings, server defaults and client fixes ([#17](https://github.com/oliverphardman/another-todo/issues/17)) ([86a48f1](https://github.com/oliverphardman/another-todo/commit/86a48f11b730201bb189661fd410867016c879fd))
* cap upload size with a configurable server limit ([2beb513](https://github.com/oliverphardman/another-todo/commit/2beb5138aa82300ab20bc81744bfa7acdfbe578c))
* **client:** add a settings window ([57a2ce8](https://github.com/oliverphardman/another-todo/commit/57a2ce854ea531a87d11f3f71c156a0b27652a39))
* **client:** color list titles with the theme in dark mode ([360a534](https://github.com/oliverphardman/another-todo/commit/360a53470b43a713e2612149cc4728a255d0f2c6))
* **client:** draw the sidebar's edge line in dark mode ([ee60057](https://github.com/oliverphardman/another-todo/commit/ee6005786e1332401dfab7f950f8de5f671af3b2))
* **client:** show icons in the macOS right-click menus ([abb0bd6](https://github.com/oliverphardman/another-todo/commit/abb0bd6094193a0353fb119278138ea8eb203252))
* **client:** show the exact creation time on hover ([9cd26c7](https://github.com/oliverphardman/another-todo/commit/9cd26c7b31213c15a04e8167a840130873b0c265))
* **client:** use the system Settings window on macOS ([f096c20](https://github.com/oliverphardman/another-todo/commit/f096c20352a33b3778e49de676696db5a7788a64))
* let the server set default settings for apps ([0daf825](https://github.com/oliverphardman/another-todo/commit/0daf825d77083d8d76792ebf83fecd0bf6bedb8b))
* serve uploaded files from a custom domain ([79e8182](https://github.com/oliverphardman/another-todo/commit/79e81826a8fab7ae35176a68ecaa319c2df595c4))
* show notes, attachments and My Day on task rows ([d237df6](https://github.com/oliverphardman/another-todo/commit/d237df674e2c8a3d9a029fb95553638abf7404f6))


### Fixes

* **client:** animate completing and uncompleting smoothly ([2f58d36](https://github.com/oliverphardman/another-todo/commit/2f58d364fa06a44afb2a5f7cf655083be4c5587b))
* **client:** keep a note or title that is still being typed ([a803084](https://github.com/oliverphardman/another-todo/commit/a80308433bf74aa257bef028f6913498ba4721e5))
* **client:** save a group name when clicking elsewhere on desktop ([3602ed1](https://github.com/oliverphardman/another-todo/commit/3602ed115568414faf5d952840235a63b19c4603))
* **client:** use a bundled font on iOS and Android ([abdd4c8](https://github.com/oliverphardman/another-todo/commit/abdd4c8a9af94f35c29416ae4bb788b80541921e))

## [1.4.0](https://github.com/oliverphardman/another-todo/compare/v1.3.2...v1.4.0) (2026-11-26)


### Features

* **client:** give the sign-in screen the server screen's layout ([f4abf90](https://github.com/oliverphardman/another-todo/commit/f4abf9037b6626fbab714f40645c3cbcef866b21))
* **client:** hold a list in the mobile sidebar to reorder it ([aa229cb](https://github.com/oliverphardman/another-todo/commit/aa229cb52d909f64e6b6bf71a9a4b453537f5e5e))
* **client:** log out from the mobile sidebar back to the server address ([7c53315](https://github.com/oliverphardman/another-todo/commit/7c53315324cdc57f1a07b286f93a7a1052f4da34))
* **client:** offer Microsoft To Do sync in the desktop apps ([5d8d7f1](https://github.com/oliverphardman/another-todo/commit/5d8d7f1d82ceafd506d3f172b1e896de964ff26f))
* **client:** redesign the sidebar around the signed-in account ([7444b16](https://github.com/oliverphardman/another-todo/commit/7444b16444e4cdacf6ed9027915d3beee6a797d7))
* **client:** use the system menus for context and list menus on mobile ([c068c03](https://github.com/oliverphardman/another-todo/commit/c068c0347350c892cbda06b5ac8b0cbb46cc31e1))


### Fixes

* **client:** close the open task on Android back instead of leaving the app ([483e1d5](https://github.com/oliverphardman/another-todo/commit/483e1d5f49893027e75df60a0eccc4a57797bad3))
* **client:** dismiss the mobile keyboard when someone taps outside a field ([7ab497f](https://github.com/oliverphardman/another-todo/commit/7ab497fcdac0f18d64d6d8995e01a23315e7aeca))
* **client:** keep the Add file label while a file uploads ([f1aeca2](https://github.com/oliverphardman/another-todo/commit/f1aeca28d4c622af367affcbc925cae7d84a5a92))
* **client:** keep the task details footer behind the mobile keyboard ([9547659](https://github.com/oliverphardman/another-todo/commit/95476591df20f65a3c7a488a0ce7dd1ef994f123))
* **client:** repair the macOS title bar and make text fields behave natively ([6af8ddc](https://github.com/oliverphardman/another-todo/commit/6af8ddcb07121bd49ac0bc03f033e5b3853fa428))
* **client:** stop sorting a list from crashing the mobile apps ([023c4fd](https://github.com/oliverphardman/another-todo/commit/023c4fd2b34b75ca5d8c52daff6489cedcb1a23a))
* **client:** stop text fields taking focus by themselves on mobile ([3341159](https://github.com/oliverphardman/another-todo/commit/334115970853b82a4b9edf5825b2f8758bc67eef))

## [1.3.2](https://github.com/oliverphardman/another-todo/compare/v1.3.1...v1.3.2) (2026-11-26)


### Fixes

* **client:** return the sign-in redirect to the desktop apps ([ae066fa](https://github.com/oliverphardman/another-todo/commit/ae066fabf01129ea8b72fe464e32119232cc0e5d))
* **client:** return the sign-in redirect to the desktop apps ([#15](https://github.com/oliverphardman/another-todo/issues/15)) ([c5a43e1](https://github.com/oliverphardman/another-todo/commit/c5a43e1be41030cdfdfd9927516fa72b38fbd49d))
* let apps sign in to a Cognito server using only its address ([c08a324](https://github.com/oliverphardman/another-todo/commit/c08a324343c6aef7130acba2e87a3b037f400e1b))
* let apps sign in to a Cognito server using only its address ([#13](https://github.com/oliverphardman/another-todo/issues/13)) ([83741af](https://github.com/oliverphardman/another-todo/commit/83741afabf7c8fe42dabf764929be5e9ceff0c8e))

## [1.3.1](https://github.com/oliverphardman/another-todo/compare/v1.3.0...v1.3.1) (2026-11-26)


### Fixes

* **client:** respect safe areas and the keyboard on mobile, and slide the side panes in ([51b58e7](https://github.com/oliverphardman/another-todo/commit/51b58e7ed2b4b01620586596aae8d2b5f9a0894c))

## [1.3.0](https://github.com/oliverphardman/another-todo/compare/v1.2.1...v1.3.0) (2026-11-25)


### Features

* **client:** add Log Out and a richer About panel to the macOS app menu ([5c50204](https://github.com/oliverphardman/another-todo/commit/5c502045f9360fa6a7e2b8b15dbd944067672012))
* **client:** add Task and List menus to the macOS menu bar ([0ce6c53](https://github.com/oliverphardman/another-todo/commit/0ce6c53000de98f285e481f32ea8e5d3f3c427fd))
* **client:** introduce the app with an animation before asking for the server ([b63c725](https://github.com/oliverphardman/another-todo/commit/b63c725e2c517ed5a4825eb1501a9ee969e59863))
* **client:** play the completion sound and attach files on macOS ([f9cf2be](https://github.com/oliverphardman/another-todo/commit/f9cf2be33489aa3ebf0752dbe0e340866f3fd79d))
* **client:** show attachments with a preview, size and remove button ([8deaeda](https://github.com/oliverphardman/another-todo/commit/8deaeda50f05b39806cbc3814c77fd0397b84d5c))
* repeat tasks daily, weekly on chosen days, monthly or yearly ([c0b0305](https://github.com/oliverphardman/another-todo/commit/c0b03056448521f66e334456c371269d3a95a322))


### Fixes

* **client:** close the details pane when a task is deselected from the list ([261367d](https://github.com/oliverphardman/another-todo/commit/261367d5f876bd2e476fdc84fd2a23059185ed2e))
* **client:** deliver reminders that come due and stop showing elapsed ones ([c1b4f14](https://github.com/oliverphardman/another-todo/commit/c1b4f1483f779b58d36557ae85dea5a6136d865c))
* **client:** do not crash on macOS when renaming a list or group ([4138e30](https://github.com/oliverphardman/another-todo/commit/4138e3058b160ebb1257dbcdf9870df2a84e3067))
* **client:** draw icons, order detail cards and align text fields on macOS ([9883ada](https://github.com/oliverphardman/another-todo/commit/9883ada81a8f4e5b96dac3d73c787aac3bc740fd))
* **client:** generate ids without the crypto global so adding a task does not crash ([d57a9b2](https://github.com/oliverphardman/another-todo/commit/d57a9b216902ae0eb3e8d82c6fea0b8bc12c3498))
* **client:** hide the note scrollbar on macOS until the text overflows ([2d5b8bc](https://github.com/oliverphardman/another-todo/commit/2d5b8bc64a78307bf14c21f5afdd5fc4b93a73e9))
* **client:** label the server field with a single prompt on the welcome screen ([6bcf0ba](https://github.com/oliverphardman/another-todo/commit/6bcf0ba3b7134f61baaa80e169592a51c2c2c3cb))
* **client:** name the app Another To Do on every platform ([d01f4ac](https://github.com/oliverphardman/another-todo/commit/d01f4acbe4def4eaf0699e544415e59a0b9a524c))
* **client:** support right-click on macOS and confirm dialogs from the keyboard ([0e82bf5](https://github.com/oliverphardman/another-todo/commit/0e82bf50e988a988301a20198a22ebfb848dcc1f))

## [1.2.1](https://github.com/oliverphardman/another-todo/compare/v1.2.0...v1.2.1) (2026-11-25)


### Fixes

* **ci:** allow the unused macOS patch when the Android and iOS builds drop the fork ([3d1c660](https://github.com/oliverphardman/another-todo/commit/3d1c66008ae7d44797421984426ec1b026140f63))

## [1.2.0](https://github.com/oliverphardman/another-todo/compare/v1.1.5...v1.2.0) (2026-11-25)


### Features

* **client:** add date and time inputs for custom due dates and reminders on macOS ([91480ae](https://github.com/oliverphardman/another-todo/commit/91480ae8feec6dee8909ffceea7352f86c5b3124))


### Fixes

* **client:** register macOS native components safely so a missing class does not abort launch ([53980f3](https://github.com/oliverphardman/another-todo/commit/53980f3a1dd66b80d5b29adf5e2d2d8c3d56c644))
* **client:** use the desktop date and time inputs on Windows ([6ff62b2](https://github.com/oliverphardman/another-todo/commit/6ff62b212ef9472b91a023d3f84123a4188f9035))

## [1.1.5](https://github.com/oliverphardman/another-todo/compare/v1.1.4...v1.1.5) (2026-11-24)


### Fixes

* **client:** skip native component classes that are missing on macOS so launch does not abort ([2492760](https://github.com/oliverphardman/another-todo/commit/2492760759ca10ec7ebf3b7c63f37a38c8f52662))

## [1.1.4](https://github.com/oliverphardman/another-todo/compare/v1.1.3...v1.1.4) (2026-11-24)


### Fixes

* **client:** fall back when Hermes has no Intl.PluralRules so the macOS app starts ([6163cd5](https://github.com/oliverphardman/another-todo/commit/6163cd5fde90fc63368c39e608c9a7cc0b9f4413))
* **client:** sign the macOS app ad hoc so Gatekeeper does not call it damaged ([7ed8b2e](https://github.com/oliverphardman/another-todo/commit/7ed8b2ecbd556da456d97233c433102f49621d88))

## [1.1.3](https://github.com/oliverphardman/another-todo/compare/v1.1.2...v1.1.3) (2026-11-24)


### Fixes

* **client:** import UserNotifications before the Swift reminder header ([ec55083](https://github.com/oliverphardman/another-todo/commit/ec5508314e9bb59956ef82768c228ed9c9431af3))

## [1.1.2](https://github.com/oliverphardman/another-todo/compare/v1.1.1...v1.1.2) (2026-11-24)


### Fixes

* **client:** add the Swift compatibility header to the reminders pod search path ([18abc8f](https://github.com/oliverphardman/another-todo/commit/18abc8f38593d72547f9dcbbef42bac66f661597))

## [1.1.1](https://github.com/oliverphardman/another-todo/compare/v1.1.0...v1.1.1) (2026-11-23)


### Fixes

* **client:** import the Swift reminder header the way static pods expose it ([f87a078](https://github.com/oliverphardman/another-todo/commit/f87a0786c432e2aa31c5241e97a421394d557bb0))

## [1.1.0](https://github.com/oliverphardman/another-todo/compare/v1.0.0...v1.1.0) (2026-11-23)


### Features

* **api:** add a reminder time to tasks ([a0a2fe7](https://github.com/oliverphardman/another-todo/commit/a0a2fe7fd7799427c5065d7a7fa8c0009f713f2b))
* **api:** attach files to tasks ([ba666f3](https://github.com/oliverphardman/another-todo/commit/ba666f389386f41a9c9f75a088a5da598b5df3da))
* **client:** attach files to tasks with the Add file button ([4420d45](https://github.com/oliverphardman/another-todo/commit/4420d45d1a55bac5485794a5777c3d7e925e6a08))
* **client:** confirm dialogs with the Enter key ([a785445](https://github.com/oliverphardman/another-todo/commit/a785445166575a3c81d30ce433b679691bcb4743))
* **client:** reminder notifications on macOS (Swift) and Windows ([1668323](https://github.com/oliverphardman/another-todo/commit/1668323f706a25e3ccef75521ecc6240c4e1aa63))
* **client:** set reminders that notify through the browser or the device ([3133fd1](https://github.com/oliverphardman/another-todo/commit/3133fd1a092346e6794bb913ead6db4b69a7a8c2))
* **infra:** add an api_logging_enabled variable for API CloudFront logs and enable it for the demo ([6fa7bbb](https://github.com/oliverphardman/another-todo/commit/6fa7bbb4f41c7fdb7051d130b13a97b90867086e))
* **infra:** put the API logs bucket in the account-regional namespace ([e8b6a5a](https://github.com/oliverphardman/another-todo/commit/e8b6a5a563650c6c75192c4d97b9d0730c359f63))
* **infra:** use the account-regional namespace for every bucket ([0454e4e](https://github.com/oliverphardman/another-todo/commit/0454e4ea1c0e36f41bc6b053d42019e58267e32e))

## 1.0.0 (2026-11-23)


### ⚠ BREAKING CHANGES

* **api:** API Gateway is removed. The app validates Cognito access tokens itself and reads COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID instead of OAUTH_ISSUER. The default region is now eu-west-1 because Web Functions are not available in eu-west-2.

### Features

* **api:** accept client supplied ids so creation is idempotent ([eee5051](https://github.com/oliverphardman/another-todo/commit/eee5051a5ec4fe3ca732d6d9942c4a76882540c4))
* **api:** add per-view settings and a photo library with direct-to-S3 uploads ([6b0b193](https://github.com/oliverphardman/another-todo/commit/6b0b193a8c838befc8e5c6eb22917c636921317d))
* **api:** add REST task endpoints, MCP server and DynamoDB persistence ([ba67722](https://github.com/oliverphardman/another-todo/commit/ba677228309ff5505b65df0b35be2692289eea24))
* **api:** add SQLite, disk storage, password and enforced-user providers and a self-hosted server entry point ([e18acb2](https://github.com/oliverphardman/another-todo/commit/e18acb23efc3b9e333e3a5e34da1b65613a1d912))
* **api:** add steps and notes to tasks ([648a429](https://github.com/oliverphardman/another-todo/commit/648a429c9b09562b4187b495394a28a103551f53))
* **api:** add Task domain model and repository abstraction ([1283dc0](https://github.com/oliverphardman/another-todo/commit/1283dc0d7d62e6dbc263a0fb26f783c4c33426e5))
* **api:** add task lists, ESLint and DynamoDB Local integration tests ([3d688c1](https://github.com/oliverphardman/another-todo/commit/3d688c1707866ae9cce3625cbc96c084b2128d64))
* **api:** remember the day a task was removed from My Day ([646e3f0](https://github.com/oliverphardman/another-todo/commit/646e3f08fecf8a93ef5da563d0e8b71bc3999070))
* **api:** sign in with Microsoft on self-hosted servers when an app registration is configured ([8b7ffa6](https://github.com/oliverphardman/another-todo/commit/8b7ffa69bc1dd86d11b09a653707f0f338451334))
* **api:** store the day a task was added to My Day ([38698e6](https://github.com/oliverphardman/another-todo/commit/38698e6313d319022e5172dc72b9149532b0a663))
* **api:** tell clients where to connect for real time updates ([806e764](https://github.com/oliverphardman/another-todo/commit/806e764bfc025d61971a78849dc49121000557b8))
* **client:** add a list context menu and rename a list by clicking its title ([3220839](https://github.com/oliverphardman/another-todo/commit/32208399b793cb7fc08def3319cf2d8b7c7db6b4))
* **client:** add app icons so native projects generate, and tidy the build workflow ([b132ea9](https://github.com/oliverphardman/another-todo/commit/b132ea9d6184c460d887962736d8e0cd3eb2748f))
* **client:** add localization and relative created times ([65eef0a](https://github.com/oliverphardman/another-todo/commit/65eef0a1548e9aa13be4b58004ce602b6964bcdc))
* **client:** add macOS and Windows targets on React Native 0.83 with Expo 55 ([37d1661](https://github.com/oliverphardman/another-todo/commit/37d16614c26f0cf6e8145653a3e7275bcfd01775))
* **client:** add My Day ([79753ef](https://github.com/oliverphardman/another-todo/commit/79753efb94cea705d511fefad25a1310d856403a))
* **client:** add PWA manifest, icons, meta tags and OpenGraph cards ([ea90c68](https://github.com/oliverphardman/another-todo/commit/ea90c68b938168d8b70e4e276fafb262a0976656))
* **client:** add tasks due today to My Day unless the user removed them ([933f04e](https://github.com/oliverphardman/another-todo/commit/933f04e076563a6ef69907b476671e912d12e5be))
* **client:** add the Expo client with offline sync, Cognito sign-in and a responsive To Do UI ([2dc8a42](https://github.com/oliverphardman/another-todo/commit/2dc8a42e37854182ad71e674fa03f3e06bebb9aa))
* **client:** add the list options menu with sort, themes, uploaded photos, duplicate, print and hide completed ([72903d3](https://github.com/oliverphardman/another-todo/commit/72903d367324fda30bbf8da455167862ae12104d))
* **client:** connect to any server and replace the demo mode with an enforced server URL, password sign-in and a server notice ([9e0a0f3](https://github.com/oliverphardman/another-todo/commit/9e0a0f32cc160e0d0b2788c077f7a95c91bb2242))
* **client:** create groups from empty sidebar space and a small button ([86ec7a3](https://github.com/oliverphardman/another-todo/commit/86ec7a3c55e86ebb12939405a41ab3eab103ad47))
* **client:** native desktop menus, parallel completion motion and a sliding details pane ([dd5889f](https://github.com/oliverphardman/another-todo/commit/dd5889fd69a323e07fcc279a5366e8bd6472b9b3))
* **client:** offer Continue with Microsoft on the sign-in screen ([54543f4](https://github.com/oliverphardman/another-todo/commit/54543f41be31abda2e4873a0c4a86b983e14927e))
* **client:** per-view default theme colors, dark mode palette and a filled completion circle ([f31d8e3](https://github.com/oliverphardman/another-todo/commit/f31d8e31f63a9046cf0d723aca6a40dbbbc5d9e8))
* **client:** play the completion sound when a task is completed ([b21469c](https://github.com/oliverphardman/another-todo/commit/b21469c51131d63af4f0cb237bf914471d2db9be))
* **client:** promoted steps inherit importance, My Day and due date from their task ([46a9fc7](https://github.com/oliverphardman/another-todo/commit/46a9fc7be8da14068d1068d0bef201bdf77cf49f))
* **client:** redraw the brand check mark in the Microsoft To Do style ([b9611c8](https://github.com/oliverphardman/another-todo/commit/b9611c81c65174ba735e43ac2b124bf45087330b))
* **client:** replace the syncing text and offline banner with a sync-off icon ([f218198](https://github.com/oliverphardman/another-todo/commit/f218198c4274eb2ea326536b4eec8de9abef4350))
* **client:** replicate the Microsoft To Do task details pane with steps and notes ([c4e60ff](https://github.com/oliverphardman/another-todo/commit/c4e60ff01ca3107a7fb98a6246d095ea52a02bef))
* **client:** resize the sidebar and details pane by dragging their edges ([64e2ea3](https://github.com/oliverphardman/another-todo/commit/64e2ea3944cf471c3b1412921c655863ba1a9be5))
* **client:** search, step menus, native date input and faster completion ([e1c05cf](https://github.com/oliverphardman/another-todo/commit/e1c05cfe16dc2d90cdf8ca506c912bab4373d065))
* **client:** select several tasks and add a task context menu ([96e16ca](https://github.com/oliverphardman/another-todo/commit/96e16cabf7781f9bb31515a5e89b46e349fa1211))
* **client:** show a dismissible public demo banner on itsanothertodo.app ([9ecf800](https://github.com/oliverphardman/another-todo/commit/9ecf80089ae03720f524facd1e17326f8cee96f1))
* **client:** sign in with Microsoft on servers that offer it and stop a background sync racing a flaky list test ([e653c5e](https://github.com/oliverphardman/another-todo/commit/e653c5eff5a7beb6cb11ca35d157f8b17d647711))
* **client:** swipe gestures for the sidebar and an animated task completion ([c3383f5](https://github.com/oliverphardman/another-todo/commit/c3383f51c909b71272ee6b5251eac8e5c5c8a863))
* **client:** tell the user when the server refuses changes and document the client ([135efb8](https://github.com/oliverphardman/another-todo/commit/135efb83cc9fd4c6ef65e3ca2cac8a9152c99914))
* **client:** use the new group icon on the sidebar button ([e86a6db](https://github.com/oliverphardman/another-todo/commit/e86a6db24a61d14d48d461f914a9121d169e04d0))
* delete confirmation, draggable task order, tidier kebab menu, print only the list and more ([5c1a2bf](https://github.com/oliverphardman/another-todo/commit/5c1a2bfe12b7ab94d5d9e148ab8e944fa2ef57f3))
* enforce the configured username by default and add a Dockerfile and docker-compose.yml for self-hosting ([af40a26](https://github.com/oliverphardman/another-todo/commit/af40a26c1c0f8ebc54290b451b075938869d61a7))
* group lists in the sidebar with a groups API ([7ec77ab](https://github.com/oliverphardman/another-todo/commit/7ec77ab3d3b86c8901eaa9f023697a834d45c98f))
* **infra:** add Terraform for Cognito, DynamoDB, Lambda and API Gateway ([03a1409](https://github.com/oliverphardman/another-todo/commit/03a14094caf68238ab1e74aba80900d5253272b4))
* **infra:** add the lists table and routes ([0bf9a30](https://github.com/oliverphardman/another-todo/commit/0bf9a306fba90d15dd2ea6fcd40e8b459e2d5e94))
* **infra:** CI app registration with a GitHub federated credential ([a5307c4](https://github.com/oliverphardman/another-todo/commit/a5307c4b6c5ac28cfe8c761ef6aa90994fb60520))
* **infra:** create the Microsoft Entra app by default ([64692aa](https://github.com/oliverphardman/another-todo/commit/64692aa254538eeb9d9e141ee1c24cd20fcb4bd0))
* **infra:** enable DNSSEC and serve the API and hosted UI on custom domains ([3b31a3b](https://github.com/oliverphardman/another-todo/commit/3b31a3b4f991cdcc151a29915e9292f541d080db))
* **infra:** Entra app registration for Microsoft sign-in and a native build workflow ([bc1637f](https://github.com/oliverphardman/another-todo/commit/bc1637f7ed8a8ae868af8fe00eb9862a03cd07af))
* **infra:** host the web client at the apex and restore the classic hosted UI ([5c11d2b](https://github.com/oliverphardman/another-todo/commit/5c11d2be2846f848c755bd49b01209d7eb108ad5))
* **infra:** run the demo as an enforced user with a server notice instead of a shared Cognito account ([747d29d](https://github.com/oliverphardman/another-todo/commit/747d29d391ebbcba541992794c7ed4f803532c7d))
* **infra:** set the app icon on the Microsoft sign-in app registration ([3c22bc3](https://github.com/oliverphardman/another-todo/commit/3c22bc3c65e9a2088e47d8f63fa8ed35c5c4cca9))
* **infra:** store state in S3, add the Route 53 zone and fix the endpoint rate limit ([286dd10](https://github.com/oliverphardman/another-todo/commit/286dd10ddb2e1a37d65ba91b90b4bd7da0000811))
* less sloppy opengraph ([afde7a9](https://github.com/oliverphardman/another-todo/commit/afde7a94a2b9a1551765593c1a25fd6a416a9100))
* move the demo to itsanotherdemo.app and sign in as a default user ([01cd3af](https://github.com/oliverphardman/another-todo/commit/01cd3afd08e518992c0f5b372be2008c81cc94e3))
* push changes to other devices over a WebSocket API ([c11f942](https://github.com/oliverphardman/another-todo/commit/c11f9425b0fd5b8f33730666e2fba37aef3da85a))
* reorder lists by dragging them with a position field on the API ([03da805](https://github.com/oliverphardman/another-todo/commit/03da8055a76b4746bdcd75edc86f35c39cbd32dc))
* share lists with other people by email ([dc1176c](https://github.com/oliverphardman/another-todo/commit/dc1176ce586a389349418f9de72c47ee062f38b7))
* sort chip with a direction toggle, persisted as sortDescending, plus consistent reads ([fbf43f9](https://github.com/oliverphardman/another-todo/commit/fbf43f9b7847299880dd27e4284aad15c04ee6f5))
* sync with Microsoft To Do through Microsoft Graph after consent ([ca70990](https://github.com/oliverphardman/another-todo/commit/ca709905358ffb6b56ef23f55a608a4f7386b91c))


### Fixes

* **api:** allow PUT in the CORS policy so browsers can save view settings ([5f17223](https://github.com/oliverphardman/another-todo/commit/5f172232c8a9bcfaa99bb4a8967ea19a86eeeb00))
* **api:** upgrade vitest to 4.1.12 to patch vitest, tinypool and mocker advisories ([eec8ae5](https://github.com/oliverphardman/another-todo/commit/eec8ae5ba2d2a98cb70b52eb7fb192bf3e312848))
* **ci:** add the template keyword react-native-windows needs on the newest MSVC ([ff3f32e](https://github.com/oliverphardman/another-todo/commit/ff3f32eddf01d89c7964339a5201d8b8dc4fb69c))
* **ci:** apply the react-native-svg macOS import in the workflow instead of a pnpm patch ([6df4909](https://github.com/oliverphardman/another-todo/commit/6df490995deab0b94bd2de0c898377d06c5b1d60))
* **ci:** AWS OIDC deploy role and fixes for the native build jobs ([2bfac90](https://github.com/oliverphardman/another-todo/commit/2bfac90b9ea87de8e818d5335bdb606d83b68283))
* **ci:** Azure variables for every Terraform step, pnpm remove flag and the Windows bundle entry ([eca4a48](https://github.com/oliverphardman/another-todo/commit/eca4a4829dac43963d17beb24752692356d810ca))
* **ci:** build the macOS app for one architecture with quiet output ([5255a69](https://github.com/oliverphardman/another-todo/commit/5255a690a2ca624208018c83f5aa561e983bacbd))
* **ci:** compile the macOS menu module as Objective-C++ and pick one Visual Studio install ([df71b0e](https://github.com/oliverphardman/another-todo/commit/df71b0e31b2c93d17bd8d13c4eab0ddf4c6176d6))
* **ci:** correctly escape the macOS bundle script and link Windows native modules before building ([51c465f](https://github.com/oliverphardman/another-todo/commit/51c465f125ac97384ca76ebc837f1dddf920302f))
* **ci:** declare the macOS menu pod on the osx platform so CocoaPods keeps modern dispatch settings ([7cabe19](https://github.com/oliverphardman/another-todo/commit/7cabe192eba9f8a5b39afa48b7de8886b50dc3fe))
* **ci:** enable ARC for the macOS menu pod and install the UWP build tools on Windows ([489631b](https://github.com/oliverphardman/another-todo/commit/489631b7b56a3d656798f4c79334cef46f41badd))
* **ci:** force dispatch objects on for the macOS menu module and mark the Windows job experimental ([d960dbc](https://github.com/oliverphardman/another-todo/commit/d960dbcc498505a94954b6c254083a84b6858dec))
* **ci:** immutable OIDC subjects, drop unused desktop forks per job and add the Metro config ([83ea9a0](https://github.com/oliverphardman/another-todo/commit/83ea9a0129dba50577347c0090a2f6a449bb6754))
* **ci:** patch react-native-svg to import RCTAssert on macOS ([c68d6d5](https://github.com/oliverphardman/another-todo/commit/c68d6d51aef8097b2fe2520dc7469bd715c29fe3))
* **ci:** point react-native-windows at the tracing sources of react-native 0.83.10 ([72c0132](https://github.com/oliverphardman/another-todo/commit/72c0132f248e6231945888eb17895e398e11bc7f))
* **ci:** provide Base64.h for the react-native-windows ReactCommon patch ([9025913](https://github.com/oliverphardman/another-todo/commit/9025913e4c2268831d5151e263c7732efeaf29f7))
* **ci:** remove the duplicate UIApplication alias from expo-modules-core on macOS ([53ed83d](https://github.com/oliverphardman/another-todo/commit/53ed83df3ae985cfe09794e9e14aa47806789926))
* **ci:** retry the intermittent CocoaPods null byte failure on macOS ([c9c107a](https://github.com/oliverphardman/another-todo/commit/c9c107a941be3c50969050c093a4f11930c3e304))
* **ci:** skip the transitive Windows App SDK check for autolinked modules ([62063cf](https://github.com/oliverphardman/another-todo/commit/62063cfa53f0417fc2a15ff249131772ad33df65))
* **ci:** stop pinning SDK 58 Expo modules, set up Xcode, fix the macOS pod path and add the Babel runtime ([191abd5](https://github.com/oliverphardman/another-todo/commit/191abd598b1216cc17895ad911612afbc785e2da))
* **ci:** stop react-native-windows treating newest MSVC warnings as errors ([2cc27d6](https://github.com/oliverphardman/another-todo/commit/2cc27d6d5be392dffb54cf847e3eb2e6fc7a8de9))
* **client:** clip the fixed background photo to its pane so the sidebar stays visible ([484c329](https://github.com/oliverphardman/another-todo/commit/484c32940fc9e401fb26ce424ad022a2a0bc1abd))
* **client:** dismiss the list options menu when the user switches lists ([a32ce68](https://github.com/oliverphardman/another-todo/commit/a32ce68df0f3c4b22501c5c3ca670d1a1dd14469))
* **client:** focus the new list field and keep it aligned with the row it replaces ([f31fe08](https://github.com/oliverphardman/another-todo/commit/f31fe08ac6c102e9c068cb8a58fa8390f7070080))
* **client:** initialize the macOS app delegate properties before super.init ([b536172](https://github.com/oliverphardman/another-todo/commit/b53617241409784f767618e5c0fee0c34c1aa315))
* **client:** leave netinfo out of the Windows build and report it as always online ([e331f30](https://github.com/oliverphardman/another-todo/commit/e331f30ceac11f7570f749ee7925220ffd75e3df))
* **client:** leave the datetimepicker out of the Windows build ([f44c4d3](https://github.com/oliverphardman/another-todo/commit/f44c4d3ceba396ca022039e3dd308bb2edc7c8f0))
* **client:** never merge edits into an operation that is being sent ([8988343](https://github.com/oliverphardman/another-todo/commit/89883430c09c37421904e6c112168edf157cea59))
* **client:** override fast-xml-parser, glob, minimatch and zod to patched versions ([0a3b5a2](https://github.com/oliverphardman/another-todo/commit/0a3b5a2659f86414076deb8b8832e52edfaee1cb))
* **client:** point defaults at the us-east-1 Cognito pool and realtime API ([9e42980](https://github.com/oliverphardman/another-todo/commit/9e4298065b6266207ea1c236472b7329446dd7c3))
* **client:** rename delete group context menu option ([45809eb](https://github.com/oliverphardman/another-todo/commit/45809eb249f81c0959f8e68ce7fc5ce654b9e3c9))
* **client:** restore the UTF-16 byte order mark in the Windows resource script ([45417a9](https://github.com/oliverphardman/another-todo/commit/45417a9fef0c14916b7fc311f5e716f3e8e93ecb))
* **client:** sync only once a session exists and as soon as the user signs in ([3951bb5](https://github.com/oliverphardman/another-todo/commit/3951bb52b8eb547ac5d15cd55d908b828a9b61e7))
* **client:** tweak intro text ([d180e26](https://github.com/oliverphardman/another-todo/commit/d180e26fb166a667ea3b75400f2f8dbdfde5302f))
* **infra:** give the CI identity Application.ReadWrite.All instead of tracking app ownership ([cb63f8f](https://github.com/oliverphardman/another-todo/commit/cb63f8fd9f336ae8f5001260b2f4b86e3d63d93e))
* **infra:** let the CI identity read the directory so it can see app owners ([b923855](https://github.com/oliverphardman/another-todo/commit/b923855d5dcafb9763f25b677c06045371b37270))
* **infra:** register only the custom Cognito domain redirect ([338e0b7](https://github.com/oliverphardman/another-todo/commit/338e0b737c8e166974a70be7c998113d24e477ba))
* use itsanothertodo.app as the demo domain ([e29c9ba](https://github.com/oliverphardman/another-todo/commit/e29c9bab3733abb83895b4927fe83efbf789e8ae))
* use itsanothertodo.app throughout ([4574abb](https://github.com/oliverphardman/another-todo/commit/4574abb9388bccbd68163fd0d604e177a5957a7a))


### Refactoring

* **api:** host the API on Lambda Web Functions instead of serverless-express ([7fcef2e](https://github.com/oliverphardman/another-todo/commit/7fcef2ef0cf0ccf8496b1390628825425164bb18))

## Changelog

All notable changes to this project are documented here. This file is generated by [release-please](https://github.com/googleapis/release-please) from [Conventional Commits](https://www.conventionalcommits.org); do not edit it by hand.
