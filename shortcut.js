const NOTIFICATIONS = 'toggle-message-tray';
const SAVED_SHORTCUTS = 'saved-notification-shortcuts';

function withoutSuperV(shortcuts) {
    return shortcuts.filter(shortcut => shortcut.toLowerCase() !== '<super>v');
}

export function setIfChanged(settings, key, value) {
    if (JSON.stringify(settings.get_strv(key)) === JSON.stringify(value))
        return;
    if (!settings.set_strv(key, value))
        throw new Error(`GNOME’s "${key}" setting is locked.`);
}

export function configureNotificationShortcut(notifications, settings, enable) {
    const shortcuts = notifications.get_strv(NOTIFICATIONS);
    if (enable) {
        const available = withoutSuperV(shortcuts);
        if (available.length === shortcuts.length)
            return;
        if (!notifications.is_writable(NOTIFICATIONS))
            throw new Error('The notification shortcut is locked. Free Super+V in GNOME Settings first.');
        setIfChanged(settings, SAVED_SHORTCUTS, shortcuts);
        setIfChanged(notifications, NOTIFICATIONS, available);
    } else {
        const saved = settings.get_strv(SAVED_SHORTCUTS);
        if (saved.length && JSON.stringify(shortcuts) === JSON.stringify(withoutSuperV(saved)))
            setIfChanged(notifications, NOTIFICATIONS, saved);
        setIfChanged(settings, SAVED_SHORTCUTS, []);
    }
}
