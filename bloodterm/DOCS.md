# bloodterm

## On a phone

| To | Do this |
|---|---|
| scroll | swipe up or down |
| select text | press and hold on a word, then drag the handles |
| copy or paste | press and hold, then use the bar that appears |
| open a link | tap it, then tap **Open** |
| change the text size | pinch |
| press Ctrl and a key | tap **ctrl**, then tap the key |

If you open Home Assistant with `http://` instead of `https://`, browsers don't let the bar offer **Paste**. Use the paste button of your keyboard instead.

A bar at the bottom gives you extra keys missing from phone keyboards: `esc`, `tab`, `⇧tab`, `ctrl`, and arrows.

On a computer, text you select with the mouse is copied automatically. Paste with Ctrl+V, or Cmd+V on a Mac. Programs inside the terminal cannot write to your clipboard, so in `nano`, `vim`, or a `tmux` you started yourself, hold Shift while selecting with the mouse.

If you use only the keyboard: Shift+F6 leaves the terminal, then Tab or Shift+Tab moves on.

## Your session

One shell runs in the background, and every open terminal page shows that same shell. It keeps running when you close the page or lock your phone. It ends when you type `exit`, or when the app restarts or updates.

All Home Assistant administrators share this one shell. It also keeps running after you log out of Home Assistant, with whatever is open in it. Type `exit` when you finish working with anything sensitive.

These are kept across restarts and updates: your command history, `~/.ssh`, `~/.gitconfig`, anything in `/data` (including `/data/.bashrc_own`, which runs each time a shell starts), and the folders below. Everything else is lost.

## Folders

| Folder | What it holds |
|---|---|
| `/homeassistant` (also `/config`) | your Home Assistant configuration; the terminal starts here |
| `/app_configs` | settings of other apps |
| `/local_apps` | your local apps |
| `/backup` | backups |
| `/media`, `/share` | media files, and files shared between apps |
| `/ssl` | certificates |

## Useful commands

| Command | What it does |
|---|---|
| `ha core check` | checks your configuration; run this before restarting |
| `ha core restart` | restarts Home Assistant |
| `ha core logs` | shows the Home Assistant log |
| `ha apps` | lists your apps |
| `ha backups new` | creates a backup |
| `ncdu /homeassistant` | shows what uses disk space in `/homeassistant` |

## Settings

- **Font size**: default text size (8–32) when the terminal opens.
- **tmux**: start in `tmux` for multiple terminal windows and split screens. When enabled, scrolling moves line by line, and you press and hold a link to open it.
- **Packages**: extra [Alpine Linux packages](https://pkgs.alpinelinux.org/packages) to install, such as `python3`. They are installed each time the app starts, which needs internet access and adds a short delay. If one can't be installed, the log names it.
- **Startup commands**: commands to run as `root` each time the app starts, before the terminal is ready. Their text is not written to the app log, but what they print is. Put `&` after a command that keeps running, or the terminal never opens.

Restart the app after changing any setting.

## Updating

New versions appear in **Settings > System > Updates**. If this is your first app and it says an update is available but shows no **Update** button, restart Home Assistant once. From then on the button is there.

## What it can reach

You open this terminal only through Home Assistant, and only administrators can access it. It does not open any ports on your network. Other apps are kept out by their network address, but any app with a web page that you open in Home Assistant runs with your browser access and can use this terminal too. This is true for every app with a web page in Home Assistant, so install only apps you trust.

Inside the terminal, you run as `root` in this app's container, not on the host machine itself. Even so, you can read and change all the folders above, and use `ha` to manage Home Assistant, other apps, and backups. Backups and certificates contain secrets, so give administrator accounts only to people you trust with them, and use two-factor login.

Backups of this app include your SSH keys, command history, `/data/.bashrc_own`, and app settings (including startup commands). Keep passwords out of commands, and store backups in a safe place.
