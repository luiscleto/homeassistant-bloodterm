# <img src="bloodterm/icon.png" alt="" width="32" height="32"> bloodterm for Home Assistant

A terminal in Home Assistant's sidebar, made for phones: scroll with a finger, press and hold to select text, and tap a link to open it. It uses [bloodterm](https://github.com/luiscleto/bloodterm).

- Your session stays running while you are away, keeping its screen and scroll history. Lock your phone and come back later.
- Edit your configuration, check it with `ha core check`, and read logs with `ha core logs`.
- On-screen keys missing from phone keyboards: Esc, Tab, Shift+Tab, Ctrl, and arrows.
- Includes `git`, `ssh`, `rsync`, `htop`, `nano`, `vim`, and more, plus a setting to install extra Alpine Linux packages.
- Optional `tmux` setting for multiple windows and split screens.

## Install

Requires Home Assistant 2026.12 or newer on Home Assistant OS (64-bit, such as a Raspberry Pi or PC).

1. In Home Assistant, open **Settings → Apps → App store**, open the menu at the top right, and select **Repositories**.
2. Add `https://github.com/luiscleto/homeassistant-bloodterm`.
3. Install **bloodterm**, start it, and turn on **Show in sidebar**.

The [documentation](bloodterm/DOCS.md) explains phone controls, settings, folders, and security.

## Good to know

Any Home Assistant administrator can open this terminal and read or change everything it can access: your configuration, backups, certificates, and other apps' settings. See [what it can reach](bloodterm/DOCS.md#what-it-can-reach).

This app has no SSH server. To connect from another computer over SSH, use Home Assistant's **Terminal & SSH** app.

Much of this app was written with the help of AI.

[MIT](LICENSE)
