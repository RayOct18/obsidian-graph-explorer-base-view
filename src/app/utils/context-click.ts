/**
 * True when a primary-button press is really a context click: on macOS,
 * Ctrl+click opens the context menu (the browser fires `contextmenu`), so it
 * must not also select, open or drag anything.
 */
export function isMacContextClick(
    event: Pick<MouseEvent, 'button' | 'ctrlKey'>,
    isMac: boolean
): boolean {
    return isMac && event.button === 0 && event.ctrlKey
}
