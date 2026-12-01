# Super+V Clipboard

Super+V Clipboard is a clipboard history extension for GNOME Shell 46. It opens near your pointer and shows recent text, copied images, and screenshots copied to the clipboard.

- **Paste** by clicking a card or using **↑ / ↓** and **Enter**.
- **Scroll** through older clips while the title and **Clear unpinned** stay visible.
- **Pin** clips to keep them after signing out or restarting. The trash button removes one clip.
- **Esc** closes the picker.

History stays on your machine. Recent clips live in memory, up to 30 items within a 48 MiB budget. Up to 12 pinned clips are stored under `${XDG_DATA_HOME:-~/.local/share}/super-v-clipboard/pins`. Individual limits are 1 MiB for text and 12 MiB for images.

## Install on Ubuntu 24.04

This release targets **GNOME Shell 46** and was tested on Wayland. Download the `.deb` from [GitHub Releases](https://github.com/CodeWithKaushal/super-v-clipboard/releases/latest), open a terminal in the download folder, and run:

```sh
sudo apt install ./super-v-clipboard_2.1-1_all.deb
```

Sign out and back in once, then enable the extension as your normal user.

```sh
gnome-extensions enable super-v-clipboard@kaushal.local
```

If **Super+V** opens GNOME notifications, change the notification-list shortcut under **Settings → Keyboard → View and Customize Shortcuts**. On a stock GNOME shortcut setup, this sets the notification list to **Super+M**.

```sh
gsettings set org.gnome.shell.keybindings toggle-message-tray "['<Super>m']"
```

## Build from source

From the repository root, build a Debian package using `dpkg-deb` and `glib-compile-schemas`.

```sh
sh build-deb.sh
```

The package is written to `dist/`. To install from source for your user account without `sudo`, use the GNOME extension bundle.

```sh
mkdir -p dist
gnome-extensions pack . --extra-source=history.js --extra-source=picker.js --out-dir=dist --force
gnome-extensions install --force dist/super-v-clipboard@kaushal.local.shell-extension.zip
```

Sign out and back in, then run the same enable command.

## Uninstall

```sh
gnome-extensions disable super-v-clipboard@kaushal.local
sudo apt remove super-v-clipboard
```

For a per-user installation, use `gnome-extensions uninstall super-v-clipboard@kaushal.local` after disabling it.

## Source layout

- `extension.js` registers the shortcut and restores focus for pasting.
- `history.js` reads clipboard changes, keeps recent clips, and saves pinned items.
- `picker.js` and `stylesheet.css` implement the popup.
- `schemas/` defines the shortcut setting.

## License

[MIT](LICENSE)
