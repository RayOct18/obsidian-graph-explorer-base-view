import { describe, expect, test } from 'bun:test'
import { BASE_CLICK_WINDOW_MS, newNoteMoveTarget } from './base-new-note-folder'

const note = {
    extension: 'md',
    parentPath: '/',
    defaultParentPath: '/',
    clickAgeMs: 100,
    folder: 'Tasks',
    folderExists: true
}

describe('newNoteMoveTarget', () => {
    test("moves a note made in the default folder right after a click into the base's folder", () => {
        expect(newNoteMoveTarget(note)).toBe('Tasks')
    })

    test('leaves notes created too long after the click (Sync, other plugins)', () => {
        expect(newNoteMoveTarget({ ...note, clickAgeMs: BASE_CLICK_WINDOW_MS + 1 })).toBeNull()
    })

    test('leaves notes made somewhere other than the default folder', () => {
        expect(newNoteMoveTarget({ ...note, parentPath: 'Inbox' })).toBeNull()
    })

    test('leaves non-Markdown files', () => {
        expect(newNoteMoveTarget({ ...note, extension: 'canvas' })).toBeNull()
    })

    test('leaves the note when the base names no folder, a missing one, or the one it is in', () => {
        expect(newNoteMoveTarget({ ...note, folder: null })).toBeNull()
        expect(newNoteMoveTarget({ ...note, folderExists: false })).toBeNull()
        expect(
            newNoteMoveTarget({ ...note, parentPath: 'Tasks', defaultParentPath: 'Tasks' })
        ).toBeNull()
    })
})
