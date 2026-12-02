# Super+V Clipboard

A native clipboard picker for **GNOME Shell 46 on Ubuntu 24.04**. Press **Super+V** to browse recent text, images, and screenshots near your pointer. It was tested on Wayland.

![Super+V Clipboard with the same popup size for empty history and sample text, links, and images](docs/clipboard-history.png)

The screenshot includes a cropped preview of “Province of the South of France” by OrbiteLambda. [Artwork source](https://canonical.com/blog/the-coronation-of-a-new-mascot-noble-numbat) · [Screenshot license: CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Install

On Ubuntu 24.04 with GNOME Shell 46, paste this command into a terminal to download, install, and enable Super+V Clipboard. [Download the Debian installer](https://github.com/CodeWithKaushal/super-v-clipboard/releases/download/v1.1.0/super-v-clipboard_1.1.0-1_all.deb)

```sh
deb=$(mktemp --suffix=.deb) && wget -qO "$deb" 'https://github.com/CodeWithKaushal/super-v-clipboard/releases/download/v1.1.0/super-v-clipboard_1.1.0-1_all.deb' && chmod 644 "$deb" && sudo apt install -y "$deb" && super-v-clipboard enable && rm -f "$deb"
```

Sign out of Ubuntu and back in once, then press **Super+V**.

A first-time install through the approved GNOME Extensions listing can activate immediately in the current session. [GNOME Extensions listing](https://extensions.gnome.org/extension/12126/superv-clipboard/)

## Use it

| Action | Control |
| --- | --- |
| Open history | **Super+V** |
| Paste from history | Click a card, or use **↑ / ↓** and **Enter** |
| Keep a clip across restarts | Click its pin |
| Remove a clip | Click its trash icon |
| Clear recent clips | Click **Clear unpinned** |
| Close the picker | **Esc** |

Recent clips stay in memory. Pins are stored locally under `${XDG_DATA_HOME:-~/.local/share}/super-v-clipboard/pins`. The picker retains up to 30 recent items within 48 MiB and up to 12 pins. Individual limits are 1 MiB for text and 12 MiB for images.

## Uninstall

```sh
super-v-clipboard disable && sudo apt remove super-v-clipboard
```

Disable restores the original notification shortcut when its bindings still match the setup change.

## Build from source

Run `sh build-deb.sh` from the repository root with `dpkg-deb` and `glib-compile-schemas` installed. The Debian package is written to `dist/`.

For a per-user installation, build and install a GNOME extension bundle:

```sh
mkdir -p dist
gnome-extensions pack . --extra-source=history.js --extra-source=picker.js --extra-source=shortcut.js --extra-source=LICENSE --out-dir=dist --force
gnome-extensions install --force dist/super-v-clipboard@clipboard.local.shell-extension.zip
gjs -m tools/super-v-clipboard enable
```

Sign out and back in once. To remove this installation, run `gjs -m tools/super-v-clipboard disable` followed by `gnome-extensions uninstall super-v-clipboard@clipboard.local`.

## Maintainer

**Kaushal Divekar** · [kaushaldivekar08@gmail.com](mailto:kaushaldivekar08@gmail.com)

## License

[MIT](LICENSE)
