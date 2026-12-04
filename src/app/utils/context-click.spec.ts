import { describe, expect, it } from 'bun:test'
import { isMacContextClick } from './context-click'

describe('isMacContextClick', () => {
    it('treats Ctrl+click on macOS as a context click', () => {
        expect(isMacContextClick({ button: 0, ctrlKey: true }, true)).toBe(true)
    })

    it('leaves a plain click on macOS alone', () => {
        expect(isMacContextClick({ button: 0, ctrlKey: false }, true)).toBe(false)
    })

    it('leaves Ctrl+click elsewhere alone', () => {
        expect(isMacContextClick({ button: 0, ctrlKey: true }, false)).toBe(false)
    })

    it('ignores other buttons', () => {
        expect(isMacContextClick({ button: 2, ctrlKey: true }, true)).toBe(false)
    })
})
