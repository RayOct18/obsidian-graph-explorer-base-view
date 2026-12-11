import { describe, expect, test } from 'bun:test'
import { createValueReader, isPropertyId, snapshotValue, type BasesValueLike } from './bases-values'

const value = (text: string, truthy = text !== ''): BasesValueLike => ({
    toString: () => text,
    isTruthy: () => truthy
})

describe('isPropertyId', () => {
    test('prefixed ids are property ids', () => {
        expect(isPropertyId('note.status')).toBe(true)
        expect(isPropertyId('formula.waiting_on_me')).toBe(true)
        expect(isPropertyId('file.name')).toBe(true)
    })

    test('plain frontmatter names are not', () => {
        expect(isPropertyId('status')).toBe(false)
        expect(isPropertyId('notes.x')).toBe(false)
        expect(isPropertyId('formula.')).toBe(false)
    })
})

describe('snapshotValue', () => {
    test('missing values are empty', () => {
        expect(snapshotValue(null)).toEqual({ text: null, number: null, truthy: false })
        expect(snapshotValue(undefined)).toEqual({ text: null, number: null, truthy: false })
    })

    test('null and empty text read as no text', () => {
        expect(snapshotValue(value('null', false)).text).toBeNull()
        expect(snapshotValue(value('', false)).text).toBeNull()
    })

    test('numbers parse, text does not', () => {
        expect(snapshotValue(value('4')).number).toBe(4)
        expect(snapshotValue(value('-1.5')).number).toBe(-1.5)
        expect(snapshotValue(value('0', false))).toEqual({ text: '0', number: 0, truthy: false })
        expect(snapshotValue(value('P1')).number).toBeNull()
        expect(snapshotValue(value('true')).number).toBeNull()
    })

    test('truthiness comes from the value', () => {
        expect(snapshotValue(value('true', true)).truthy).toBe(true)
        expect(snapshotValue(value('false', false))).toEqual({
            text: 'false',
            number: null,
            truthy: false
        })
    })
})

describe('createValueReader', () => {
    test('reads each property once', () => {
        let calls = 0
        const read = createValueReader((id) => {
            calls++
            return value(id === 'formula.size' ? '3' : 'x')
        })
        expect(read('formula.size').number).toBe(3)
        expect(read('formula.size').number).toBe(3)
        expect(read('note.status').text).toBe('x')
        expect(calls).toBe(2)
    })

    test('a throwing lookup reads as empty', () => {
        const read = createValueReader(() => {
            throw new Error('bad formula')
        })
        expect(read('formula.broken')).toEqual({ text: null, number: null, truthy: false })
    })
})
