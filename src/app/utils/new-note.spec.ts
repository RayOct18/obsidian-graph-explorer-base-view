import { describe, test, expect } from 'bun:test'
import { appendLine, availableNotePath, cleanNoteName, newNoteFolderFromBase } from './new-note'

describe('newNoteFolderFromBase', () => {
    test('uses newNoteFolder first', () => {
        expect(
            newNoteFolderFromBase({
                newNoteFolder: ' /Work/Notes/ ',
                filters: { and: ['file.inFolder("Other")'] }
            })
        ).toBe('Work/Notes')
    })

    test('falls back to the only file.inFolder filter', () => {
        expect(
            newNoteFolderFromBase({
                filters: { and: ['file.inFolder("Work/ESMentor")', 'file.ext == "md"'] }
            })
        ).toBe('Work/ESMentor')
    })

    test('looks in view filters when the base has none', () => {
        expect(
            newNoteFolderFromBase({
                views: [{ type: 'table', filters: { or: ["file.inFolder('Tasks')"] } }]
            })
        ).toBe('Tasks')
    })

    test('ignores negated folders', () => {
        expect(
            newNoteFolderFromBase({
                filters: {
                    and: ['file.inFolder("Tasks")', '!file.inFolder("Tasks/Archive")'],
                    not: ['file.inFolder("Old")']
                }
            })
        ).toBe('Tasks')
    })

    test('returns null for several folders, none, or no config', () => {
        expect(
            newNoteFolderFromBase({
                filters: { or: ['file.inFolder("A")', 'file.inFolder("B")'] }
            })
        ).toBeNull()
        expect(newNoteFolderFromBase({ filters: { and: ['status == "Done"'] } })).toBeNull()
        expect(newNoteFolderFromBase(null)).toBeNull()
        expect(newNoteFolderFromBase('text')).toBeNull()
    })
})

describe('cleanNoteName', () => {
    test('trims and drops .md', () => {
        expect(cleanNoteName('  RAG 切塊策略.md ')).toBe('RAG 切塊策略')
    })

    test('rejects empty names and characters that break files or links', () => {
        expect(cleanNoteName('   ')).toBeNull()
        expect(cleanNoteName('a/b')).toBeNull()
        expect(cleanNoteName('a#b')).toBeNull()
        expect(cleanNoteName('a[b]')).toBeNull()
        expect(cleanNoteName('a:b')).toBeNull()
    })
})

describe('availableNotePath', () => {
    test('numbers the name when taken', () => {
        const taken = new Set(['F/Note.md', 'F/Note 1.md'])
        expect(availableNotePath('F', 'Note', (p) => taken.has(p))).toBe('F/Note 2.md')
    })

    test('vault root has no folder prefix', () => {
        expect(availableNotePath('/', 'Note', () => false)).toBe('Note.md')
        expect(availableNotePath('', 'Note', () => false)).toBe('Note.md')
    })
})

describe('appendLine', () => {
    test('adds the line on its own line', () => {
        expect(appendLine('text', '[[B]]')).toBe('text\n[[B]]\n')
        expect(appendLine('text\n', '[[B]]')).toBe('text\n[[B]]\n')
        expect(appendLine('', '[[B]]')).toBe('[[B]]\n')
    })
})
