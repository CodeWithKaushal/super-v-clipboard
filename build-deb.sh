#!/bin/sh
set -eu

source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
output_dir=${1:-"$source_dir/dist"}
version=1.1.0-1
# Keep upgrades from the earlier 2.x builds working.
package_version=1:$version
name=super-v-clipboard
uuid=$name@clipboard.local

scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
package_root="$scratch/root"
extension="$package_root/usr/share/gnome-shell/extensions/$uuid"
docs="$package_root/usr/share/doc/$name"

install -d -m 0755 "$package_root/DEBIAN" "$extension/schemas" "$package_root/usr/bin" "$docs/docs" "$output_dir"
for file in extension.js history.js picker.js shortcut.js metadata.json stylesheet.css; do
    install -m 0644 "$source_dir/$file" "$extension/$file"
done
install -m 0755 "$source_dir/tools/$name" "$package_root/usr/bin/$name"
install -m 0644 "$source_dir"/schemas/*.gschema.xml "$extension/schemas/"
glib-compile-schemas --strict "$extension/schemas"
chmod 0644 "$extension/schemas/gschemas.compiled"
for file in README.md LICENSE; do
    install -m 0644 "$source_dir/$file" "$docs/$file"
done
install -m 0644 "$source_dir/docs/clipboard-history.png" "$docs/docs/clipboard-history.png"

cat > "$package_root/DEBIAN/control" <<EOF
Package: $name
Version: $package_version
Section: gnome
Priority: optional
Architecture: all
Depends: gnome-shell (>= 46~), gnome-shell (<< 47~), gjs, gir1.2-gdkpixbuf-2.0
Maintainer: Super+V Clipboard contributors <maintainers@clipboard.local>
Description: Super+V clipboard history picker for GNOME Shell
 Open a scrollable history of copied text and images near the pointer.
 Pin items across sessions, or select any history item to paste it.
EOF

filename="${name}_${version}_all.deb"
dpkg-deb --root-owner-group --build "$package_root" "$scratch/$filename"
install -m 0644 "$scratch/$filename" "$output_dir/$filename"
printf '%s\n' "$output_dir/$filename"
