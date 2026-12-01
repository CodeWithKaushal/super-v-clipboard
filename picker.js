import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const PANEL_WIDTH = 406;
const MAX_LIST_HEIGHT = 288;
const IMAGE_ROW_HEIGHT = 145;
const PASTE_HINT = '↑↓ Move   ↵ Paste';

function iconButton(icon, label, styleClass) {
    return new St.Button({
        accessible_name: label,
        can_focus: true,
        y_align: Clutter.ActorAlign.CENTER,
        style_class: styleClass,
        child: new St.Icon({icon_name: icon, icon_size: 16}),
    });
}

export class ClipboardPicker {
    constructor({close, paste, togglePin, remove, clearRecent}) {
        this._paste = paste;
        this._togglePin = togglePin;
        this._remove = remove;
        this._rows = [];
        this._grab = null;
        this._thumbnails = new WeakMap();
        this._thumbnailRequests = null;

        this._overlay = new St.Widget({
            reactive: true,
            layout_manager: new Clutter.FixedLayout(),
        });
        this._overlay.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.ALL,
        }));
        this._panel = new St.BoxLayout({
            style_class: 'super-v-panel',
            vertical: true,
            reactive: true,
            can_focus: true,
        });
        this._overlay.add_child(this._panel);

        const header = new St.BoxLayout({style_class: 'super-v-header'});
        header.add_child(new St.Bin({
            style_class: 'super-v-emblem',
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({icon_name: 'edit-paste-symbolic', icon_size: 16}),
        }));
        header.add_child(new St.Label({
            text: 'Clipboard',
            style_class: 'super-v-title',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        this._closeButton = iconButton('window-close-symbolic', 'Close clipboard history', 'super-v-icon-button');
        this._closeButton.connect('clicked', close);
        header.add_child(this._closeButton);
        this._panel.add_child(header);

        this._list = new St.BoxLayout({vertical: true, style_class: 'super-v-list'});
        this._scroll = new St.ScrollView({style_class: 'super-v-scroll', overlay_scrollbars: false});
        this._scroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
        this._scroll.set_child(this._list);
        this._panel.add_child(this._scroll);

        const footer = new St.BoxLayout({style_class: 'super-v-footer'});
        this._hints = new St.Label({
            text: PASTE_HINT,
            style_class: 'super-v-hints',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        footer.add_child(this._hints);
        this._clearButton = new St.Button({
            label: 'Clear unpinned',
            style_class: 'super-v-clear',
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._clearButton.connect('clicked', clearRecent);
        footer.add_child(this._clearButton);
        this._panel.add_child(footer);
        this._overlay.connect('captured-event', (_actor, event) => {
            switch (event.type()) {
            case Clutter.EventType.BUTTON_PRESS:
            case Clutter.EventType.TOUCH_BEGIN:
                if (global.stage.get_event_actor(event) === this._overlay) {
                    close();
                    return Clutter.EVENT_STOP;
                }
                break;
            case Clutter.EventType.KEY_PRESS: {
                const key = event.get_key_symbol();
                switch (key) {
                case Clutter.KEY_Escape:
                    close();
                    return Clutter.EVENT_STOP;
                case Clutter.KEY_Up:
                    this._moveFocus(-1);
                    return Clutter.EVENT_STOP;
                case Clutter.KEY_Down:
                    this._moveFocus(1);
                    return Clutter.EVENT_STOP;
                case Clutter.KEY_Tab:
                case Clutter.KEY_ISO_Left_Tab:
                    this._moveControlFocus(key === Clutter.KEY_ISO_Left_Tab ||
                        !!(event.get_state() & Clutter.ModifierType.SHIFT_MASK));
                    return Clutter.EVENT_STOP;
                }
                break;
            }
            }
            return Clutter.EVENT_PROPAGATE;
        });
    }

    open(entries) {
        const [x, y] = global.get_pointer();
        const monitor = Main.layoutManager.findMonitorForPoint(x, y) ?? Main.layoutManager.primaryMonitor;
        if (!monitor)
            return false;

        const area = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
        this._anchor = {x, y, area};
        this._panel.set_width(Math.min(PANEL_WIDTH, area.width - 20));
        Main.uiGroup.add_child(this._overlay);
        this.update(entries);

        this._grab = Main.pushModal(this._overlay, {actionMode: Shell.ActionMode.POPUP});
        if (this._grab.get_seat_state() !== Clutter.GrabState.ALL)
            return false;

        const first = this._rows[0]?.button ?? this._panel;
        first.grab_key_focus();
        return true;
    }

    update(entries) {
        const focus = global.stage.get_key_focus();
        const previous = this._rows.find(row => this._rowHasFocus(row, focus));
        this._clearButton.reactive = entries.some(entry => !entry.pinned);
        this._clearButton.can_focus = this._clearButton.reactive;
        this._clearButton.opacity = this._clearButton.reactive ? 255 : 115;
        this._thumbnailRequests?.cancel();
        this._thumbnailRequests = new Gio.Cancellable();
        this._list.destroy_all_children();

        this._rows = entries.map(entry => this._addRow(entry));
        if (this._rows.length === 0) {
            this._list.add_child(new St.Label({
                text: 'Copy text or an image to see it here.',
                style_class: 'super-v-empty',
            }));
        }
        this._positionPanel();

        if (this._grab) {
            const match = this._rows.find(row => row.entry.id === previous?.entry.id);
            const target = match
                ? (previous?.pin === focus ? match.pin : match.button)
                : this._rows[0]?.button;
            (target ?? this._panel).grab_key_focus();
        }
    }

    destroy() {
        this._thumbnailRequests?.cancel();
        if (this._grab)
            Main.popModal(this._grab);
        this._overlay.destroy();
        this._rows = [];
    }

    _positionPanel() {
        const {x, y, area} = this._anchor;
        const margin = 10;
        const gap = 12;
        const width = this._panel.get_width();
        const [, contentHeight] = this._list.get_preferred_height(width);
        this._scroll.set_height(Math.min(contentHeight, MAX_LIST_HEIGHT, area.height - 125));

        const [, height] = this._panel.get_preferred_height(width);
        const right = area.x + area.width - margin;
        const bottom = area.y + area.height - margin;
        const left = x + gap + width <= right ? x + gap : x - gap - width;
        const top = y + gap + height <= bottom ? y + gap : y - gap - height;
        this._panel.set_position(
            Math.max(area.x + margin, Math.min(left, right - width)),
            Math.max(area.y + margin, Math.min(top, bottom - height)));
    }

    _addRow(entry) {
        const isImage = entry.format !== 'txt';
        const row = isImage
            ? new St.Widget({
                layout_manager: new Clutter.BinLayout(),
                style_class: 'super-v-row super-v-image-row',
                clip_to_allocation: true,
                height: IMAGE_ROW_HEIGHT,
            })
            : new St.BoxLayout({style_class: 'super-v-row'});
        const button = new St.Button({
            style_class: isImage ? 'super-v-item super-v-image-item' : 'super-v-item',
            x_expand: true,
            y_expand: isImage,
            can_focus: true,
        });

        if (!isImage) {
            const preview = new St.BoxLayout({vertical: true, x_expand: true});
            const lines = entry.text.slice(0, 600).trim().split(/\r\n|\r|\n/u, 3);
            for (const [index, line] of lines.slice(0, 2).entries()) {
                const text = line.replace(/\s+/gu, ' ') || (index === 0 ? 'Whitespace' : '');
                const label = new St.Label({
                    text: index === 1 && lines.length > 2 ? `${text}…` : text,
                    style_class: index === 1 ? 'super-v-detail' : '',
                    x_expand: true,
                });
                label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                preview.add_child(label);
            }
            const snippet = new St.BoxLayout({x_expand: true, style_class: 'super-v-snippet'});
            snippet.add_child(new St.Icon({
                icon_name: /^https?:\/\/\S+$/u.test(entry.text.trim())
                    ? 'insert-link-symbolic' : 'format-justify-left-symbolic',
                icon_size: 16,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            snippet.add_child(preview);
            button.set_child(snippet);
            button.accessible_name = `Paste ${lines[0] || 'whitespace'}`;
        } else {
            button.accessible_name = 'Paste image';
            button.set_child(this._imagePreview(entry));
        }
        button.connect('clicked', () => this._paste(entry));

        const pin = iconButton(
            'view-pin-symbolic', entry.pinned ? 'Unpin item' : 'Pin item', 'super-v-icon-button super-v-pin');
        if (entry.pinned) {
            pin.add_style_pseudo_class('pinned');
            const icon = pin.get_child();
            icon.set_pivot_point(0.5, 0.5);
            icon.rotation_angle_z = 26;
        }
        pin.connect('clicked', () => this._togglePin(entry));
        const remove = iconButton('edit-delete-symbolic', 'Remove item from history', 'super-v-icon-button');
        remove.connect('clicked', () => this._remove(entry));

        row.add_child(button);
        const actions = isImage
            ? new St.BoxLayout({
                style_class: 'super-v-image-actions',
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.START,
            })
            : row;
        actions.add_child(pin);
        actions.add_child(remove);
        if (isImage)
            row.add_child(actions);
        this._list.add_child(row);
        button.connect('key-focus-in', () => {
            row.add_style_pseudo_class('selected');
            this._hints.set_text(isImage ? 'Image selected for paste' : PASTE_HINT);
            this._scrollTo(row);
        });
        button.connect('key-focus-out', () => {
            row.remove_style_pseudo_class('selected');
            this._hints.set_text(PASTE_HINT);
        });
        pin.connect('key-focus-in', () => this._scrollTo(row));
        remove.connect('key-focus-in', () => this._scrollTo(row));
        return {entry, button, pin, remove};
    }

    _imagePreview(entry) {
        const frame = new St.Bin({
            style_class: 'super-v-image-frame',
            x_expand: true,
            y_expand: true,
            child: new St.Icon({icon_name: 'image-x-generic-symbolic', icon_size: 24}),
        });

        const show = pixbuf => {
            const image = new Clutter.Image();
            image.set_data(pixbuf.get_pixels(),
                pixbuf.get_has_alpha() ? Cogl.PixelFormat.RGBA_8888 : Cogl.PixelFormat.RGB_888,
                pixbuf.get_width(), pixbuf.get_height(), pixbuf.get_rowstride());
            frame.set_child(new Clutter.Actor({
                content: image,
                content_gravity: Clutter.ContentGravity.RESIZE_ASPECT,
                x_expand: true,
                y_expand: true,
            }));
        };
        const cached = this._thumbnails.get(entry);
        if (cached) {
            show(cached);
        } else {
            const stream = Gio.MemoryInputStream.new_from_bytes(entry.bytes);
            const request = this._thumbnailRequests;
            GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 640, 256, true, request, (_stream, result) => {
                try {
                    const pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(result);
                    if (!request.is_cancelled()) {
                        show(pixbuf);
                        this._thumbnails.set(entry, pixbuf);
                    }
                } catch {
                    // The fallback icon also covers formats without a thumbnail decoder.
                }
            });
        }
        return frame;
    }

    _moveFocus(delta) {
        if (this._rows.length === 0)
            return;

        const focus = global.stage.get_key_focus();
        const current = this._rows.findIndex(row => this._rowHasFocus(row, focus));
        const next = Math.max(0, Math.min(this._rows.length - 1, current + delta));
        this._rows[next].button.grab_key_focus();
    }

    _rowHasFocus(row, focus) {
        return row.button === focus || row.pin === focus || row.remove === focus;
    }

    _moveControlFocus(backwards) {
        const controls = [
            this._closeButton,
            ...this._rows.flatMap(row => [row.button, row.pin, row.remove]),
            this._clearButton,
        ].filter(button => button.can_focus);
        const current = controls.indexOf(global.stage.get_key_focus());
        const next = current < 0
            ? (backwards ? controls.length - 1 : 0)
            : (current + (backwards ? -1 : 1) + controls.length) % controls.length;
        controls[next].grab_key_focus();
    }

    _scrollTo(row) {
        if (!row.has_allocation())
            return;

        const {y1, y2} = row.get_allocation_box();
        const adjustment = this._scroll.get_vadjustment();
        const value = adjustment.get_value();
        const pageSize = adjustment.page_size;
        if (y1 < value)
            adjustment.set_value(y1);
        else if (y2 > value + pageSize)
            adjustment.set_value(y2 - pageSize);
    }
}
