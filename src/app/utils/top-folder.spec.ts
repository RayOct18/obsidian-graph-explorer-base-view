import { describe, expect, test } from 'bun:test'
import { topFolder } from './top-folder'

describe('topFolder', () => {
    test('first folder of a nested path', () => {
        expect(topFolder('Reference/Readwise/Articles/x.md')).toBe('Reference')
        expect(topFolder('Journal/2026-12-02.md')).toBe('Journal')
    })

    test('notes at the vault root give /', () => {
        expect(topFolder('Quick Notes.md')).toBe('/')
    })
})
