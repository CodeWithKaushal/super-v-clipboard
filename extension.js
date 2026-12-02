import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ClipboardHistory} from './history.js';
import {ClipboardPicker} from './picker.js';
import {configureNotificationShortcut} from './shortcut.js';

const SHORTCUT = 'show-clipboard-history';
const TERMINALS = new Set(['org.gnome.Terminal.desktop', 'org.gnome.Console.desktop']);
const PASTE_MODIFIERS = Clutter.ModifierType.SHIFT_MASK |
    Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK |
    Clutter.ModifierType.MOD4_MASK | Clutter.ModifierType.SUPER_MASK |
    Clutter.ModifierType.META_MASK | Clutter.ModifierType.HYPER_MASK;

export default class SuperVClipboard extends Extension {
    enable() {
        this._picker = null;
        this._pasteTimeout = 0;
        this._settings = this.getSettings();
        this._notifications = new Gio.Settings({schema_id: 'org.gnome.shell.keybindings'});
        try {
            configureNotificationShortcut(this._notifications, this._settings, true);
            this._history = new ClipboardHistory(global.display.get_selection(), () => {
                this._picker?.update(this._history.entries);
            });
            this._monitorChangedId = Main.layoutManager.connect('monitors-changed', () => this._closePicker());
            const binding = Main.wm.addKeybinding(SHORTCUT, this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL, () => this._openPicker());
            this._shortcutActive = binding !== Meta.KeyBindingAction.NONE;
            if (!this._shortcutActive)
                throw new Error('Could not register the clipboard history shortcut.');
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    disable() {
        if (this._shortcutActive)
            Main.wm.removeKeybinding(SHORTCUT);
        if (this._monitorChangedId)
            Main.layoutManager.disconnect(this._monitorChangedId);
        this._cancelPaste();
        this._closePicker();
        this._history?.destroy();
        try {
            configureNotificationShortcut(this._notifications, this._settings, false);
        } finally {
            this._shortcutActive = false;
            this._monitorChangedId = 0;
            this._history = null;
            this._settings = null;
            this._notifications = null;
            this._keyboard = null;
        }
    }

    _openPicker() {
        if (this._picker)
            return;

        this._cancelPaste();
        const window = global.display.focus_window;
        this._picker = new ClipboardPicker({
            close: () => this._closePicker(),
            paste: entry => this._select(entry, window),
            togglePin: entry => this._editHistory(() => this._history.togglePin(entry)),
            remove: entry => this._editHistory(() => this._history.remove(entry)),
            clearRecent: () => this._history.clearRecent(),
        });
        if (!this._picker.open(this._history.entries))
            this._closePicker();
    }

    _closePicker() {
        this._picker?.destroy();
        this._picker = null;
    }

    _editHistory(edit) {
        try {
            edit();
        } catch (error) {
            Main.notify('Clipboard history', error.message);
        }
    }

    _select(entry, window) {
        let owner;
        try {
            owner = this._history.restore(entry);
        } catch {
            Main.notify('Clipboard history', 'Could not restore this item.');
            return;
        }
        this._closePicker();

        if (!window) {
            Main.notify('Clipboard history', 'Item copied to the clipboard.');
            return;
        }

        const deadline = GLib.get_monotonic_time() + 1_000_000;
        this._pasteTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
            // Focus or clipboard ownership may change while the popup is closing.
            if (!owner.is_active() || window !== global.display.focus_window ||
                Main.actionMode !== Shell.ActionMode.NORMAL ||
                global.stage.get_key_focus() !== global.stage) {
                this._pasteTimeout = 0;
                return GLib.SOURCE_REMOVE;
            }
            if (global.get_pointer()[2] & PASTE_MODIFIERS) {
                if (GLib.get_monotonic_time() < deadline)
                    return GLib.SOURCE_CONTINUE;
                Main.notify('Clipboard history', 'Item copied to the clipboard.');
            } else {
                this._sendPaste(window);
            }
            this._pasteTimeout = 0;
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelPaste() {
        if (this._pasteTimeout) {
            GLib.Source.remove(this._pasteTimeout);
            this._pasteTimeout = 0;
        }
    }

    _sendPaste(window) {
        const app = Shell.WindowTracker.get_default().get_window_app(window);
        const keys = [Clutter.KEY_Control_L];
        if (TERMINALS.has(app?.get_id()))
            keys.push(Clutter.KEY_Shift_L);
        keys.push(Clutter.KEY_v);

        this._keyboard ??= Clutter.get_default_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const timestamp = GLib.get_monotonic_time();
        for (const key of keys)
            this._keyboard.notify_keyval(timestamp, key, Clutter.KeyState.PRESSED);
        for (const key of keys.reverse())
            this._keyboard.notify_keyval(timestamp, key, Clutter.KeyState.RELEASED);
    }
}
