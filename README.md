# Super+V Clipboard

A native clipboard picker for **GNOME Shell 46 on Ubuntu 24.04**. Press **Super+V** to browse recent text, images, and screenshots near your pointer. It was tested on Wayland.

![Super+V Clipboard on GNOME with a selected image, pinned text, and a scrollable history](docs/clipboard-history.png)

The screenshot includes a cropped preview of “Province of the South of France” by OrbiteLambda. [Artwork source](https://canonical.com/blog/the-coronation-of-a-new-mascot-noble-numbat) · [Screenshot license: CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Install

Download the **v1.0.0** Debian installer and open a terminal in the download folder. [Download the installer](https://github.com/CodeWithKaushal/super-v-clipboard/releases/download/v1.0.0/super-v-clipboard_1.0.0-1_all.deb)

Run this command to install and enable the picker.

```sh
sudo apt install ./super-v-clipboard_1.0.0-1_all.deb && super-v-clipboard enable
```

Sign out and back in once, then press **Super+V**. Setup frees **Super+V** from the GNOME notification list and keeps its other shortcuts.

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
gnome-extensions pack . --extra-source=history.js --extra-source=picker.js --out-dir=dist --force
gnome-extensions install --force dist/super-v-clipboard@clipboard.local.shell-extension.zip
gjs -m tools/super-v-clipboard enable
```

Sign out and back in once. To remove this installation, run `gjs -m tools/super-v-clipboard disable` followed by `gnome-extensions uninstall super-v-clipboard@clipboard.local`.

## Maintainer

**Kaushal Divekar** · [kaushaldivekar08@gmail.com](mailto:kaushaldivekar08@gmail.com)

## License

[MIT](LICENSE)
