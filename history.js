import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

const CLIPBOARD = Meta.SelectionType.SELECTION_CLIPBOARD;
const TEXT = 'text/plain;charset=utf-8';
const IMAGE_TYPES = new Map([
    ['png', 'image/png'],
    ['jpg', 'image/jpeg'],
    ['webp', 'image/webp'],
    ['gif', 'image/gif'],
    ['bmp', 'image/bmp'],
    ['tiff', 'image/tiff'],
]);
const TEXT_TYPES = [TEXT, 'UTF8_STRING', 'text/plain'];
const SKIP_TYPES = new Set([
    'application/x-kde-passwordmanagerhint',
    'x-kde-passwordmanagerhint',
    'x-special/gnome-copied-files',
]);
const MAX_TEXT = 1024 * 1024;
const MAX_IMAGE = 12 * 1024 * 1024;
const MAX_RECENT_BYTES = 48 * 1024 * 1024;
const MAX_RECENT_ITEMS = 30;
const MAX_PINS = 12;
const MAX_TRANSFERS = 4;

function makeEntry(format, bytes, sequence) {
    const size = bytes.get_size();
    if (size === 0 || size > (format === 'txt' ? MAX_TEXT : MAX_IMAGE))
        return null;

    let text = null;
    if (format === 'txt') {
        try {
            text = new TextDecoder('utf-8', {fatal: true}).decode(bytes.get_data());
        } catch {
            return null;
        }
        if (!text || text.includes('\0'))
            return null;
    }

    const checksum = GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, bytes);
    return {id: `${checksum}.${format}`, format, bytes, size, text, sequence, pinned: false};
}

export class ClipboardHistory {
    constructor(selection, onChanged) {
        this._selection = selection;
        this._onChanged = onChanged;
        this._entries = new Map();
        this._transfers = new Set();
        this._sequence = 0;
        this._restoring = false;
        this._pinsDirectory = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_data_dir(), 'super-v-clipboard', 'pins',
        ]));
        this._loadPins();
        this._ownerChangedId = selection.connect('owner-changed', (_selection, type, owner) => {
            if (type === CLIPBOARD && owner && !this._restoring)
                this._capture(owner.get_mimetypes());
        });
        this._capture(selection.get_mimetypes(CLIPBOARD));
    }

    get entries() {
        return [...this._entries.values()].sort((a, b) =>
            Number(b.pinned) - Number(a.pinned) || b.sequence - a.sequence);
    }

    destroy() {
        this._selection.disconnect(this._ownerChangedId);
        this._cancelTransfers();
        this._entries.clear();
    }

    restore(entry) {
        const mime = entry.format === 'txt' ? TEXT : IMAGE_TYPES.get(entry.format);
        const owner = Meta.SelectionSourceMemory.new(mime, entry.bytes);
        this._restoring = true;
        try {
            this._selection.set_owner(CLIPBOARD, owner);
        } finally {
            this._restoring = false;
        }
        return owner;
    }

    togglePin(entry) {
        if (entry.pinned) {
            this._deletePin(entry);
        } else {
            if (this.entries.filter(item => item.pinned).length >= MAX_PINS)
                throw new Error(`You can pin up to ${MAX_PINS} items.`);
            if (GLib.mkdir_with_parents(this._pinsDirectory.get_path(), 0o700) !== 0)
                throw new Error('Could not create the pinned items folder.');
            this._pinsDirectory.get_child(entry.id).replace_contents(
                entry.bytes.get_data(), null, false, Gio.FileCreateFlags.PRIVATE, null);
        }
        entry.pinned = !entry.pinned;
        if (!entry.pinned) {
            entry.sequence = ++this._sequence;
            this._trimRecent();
        }
        this._onChanged();
    }

    remove(entry) {
        if (entry.pinned)
            this._deletePin(entry);
        this._entries.delete(entry.id);
        this._onChanged();
    }

    clearRecent() {
        this._cancelTransfers();
        for (const entry of this._entries.values()) {
            if (!entry.pinned)
                this._entries.delete(entry.id);
        }
        this._onChanged();
    }

    _deletePin(entry) {
        try {
            this._pinsDirectory.get_child(entry.id).delete(null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                throw error;
        }
    }

    _cancelTransfers() {
        for (const transfer of this._transfers)
            transfer.cancel();
        this._transfers.clear();
    }

    _loadPins() {
        let files;
        try {
            files = this._pinsDirectory.enumerate_children(
                'standard::name,standard::type,standard::size,time::modified',
                Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                console.warn('Clipboard History could not open the pinned items folder.');
            return;
        }

        const candidates = [];
        try {
            for (let info = files.next_file(null); info; info = files.next_file(null)) {
                const name = info.get_name();
                const format = name.match(/^[a-f0-9]{64}\.([a-z]+)$/u)?.[1];
                if (info.get_file_type() === Gio.FileType.REGULAR &&
                    (format === 'txt' || IMAGE_TYPES.has(format)) &&
                    info.get_size() <= (format === 'txt' ? MAX_TEXT : MAX_IMAGE))
                    candidates.push({name, format, modified: info.get_attribute_uint64('time::modified')});
            }
        } catch {
            console.warn('Clipboard History could not list all pinned items.');
        } finally {
            files.close(null);
        }

        candidates.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
        for (const {name, format} of candidates.slice(0, MAX_PINS).reverse()) {
            try {
                const [bytes] = this._pinsDirectory.get_child(name).load_bytes(null);
                const entry = makeEntry(format, bytes, ++this._sequence);
                if (entry?.id === name) {
                    entry.pinned = true;
                    this._entries.set(entry.id, entry);
                }
            } catch {
                console.warn('Clipboard History could not load a pinned item.');
            }
        }
    }

    _capture(mimes) {
        if (!mimes?.length || mimes.some(mime => SKIP_TYPES.has(mime.toLowerCase())))
            return;

        const image = [...IMAGE_TYPES].find(([, mime]) => mimes.includes(mime));
        const format = image?.[0] ?? 'txt';
        const mime = image?.[1] ?? TEXT_TYPES.find(type => mimes.includes(type));
        if (!mime)
            return;

        if (this._transfers.size >= MAX_TRANSFERS) {
            const oldest = this._transfers.values().next().value;
            oldest.cancel();
            this._transfers.delete(oldest);
        }
        const sequence = ++this._sequence;
        const transfer = new Gio.Cancellable();
        const stream = Gio.MemoryOutputStream.new_resizable();
        const limit = format === 'txt' ? MAX_TEXT : MAX_IMAGE;
        this._transfers.add(transfer);

        // Request one extra byte so an oversized payload is never stored truncated.
        this._selection.transfer_async(CLIPBOARD, mime, limit + 1, stream, transfer, (selection, result) => {
            this._transfers.delete(transfer);
            let entry;
            try {
                selection.transfer_finish(result);
                stream.close(null);
                if (transfer.is_cancelled())
                    return;
                entry = makeEntry(format, stream.steal_as_bytes(), sequence);
            } catch {
                // A clipboard owner can disappear before finishing its transfer.
                return;
            }
            if (!entry)
                return;

            const existing = this._entries.get(entry.id);
            if (existing) {
                if (existing.pinned || existing.sequence >= sequence)
                    return;
                existing.sequence = sequence;
            } else {
                this._entries.set(entry.id, entry);
            }
            this._trimRecent();
            this._onChanged();
        });
    }

    _trimRecent() {
        let bytes = 0;
        let count = 0;
        for (const entry of this.entries) {
            if (entry.pinned)
                continue;
            if (++count > MAX_RECENT_ITEMS || (bytes += entry.size) > MAX_RECENT_BYTES)
                this._entries.delete(entry.id);
        }
    }
}
