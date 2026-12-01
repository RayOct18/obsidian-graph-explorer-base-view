import { describe, test, expect } from 'bun:test'
import { layoutTitleBox, parseNodeDisplay, titleBoxMetrics } from './title-box'

// Every character is 10 units wide
const measure = (text: string): number => [...text].length * 10
const metrics = { ...titleBoxMetrics(100), maxTextWidth: 50, padX: 5, padY: 2, lineHeight: 20 }

describe('layoutTitleBox', () => {
    test('a short title is one line sized to the text', () => {
        expect(layoutTitleBox('RAG', measure, metrics)).toEqual({ lines: ['RAG'], w: 40, h: 24 })
    })

    test('wraps at any character, Chinese included', () => {
        expect(layoutTitleBox('檢索增強生成流程', measure, metrics).lines).toEqual([
            '檢索增強生',
            '成流程'
        ])
    })

    test('cuts the last line with an ellipsis when the title is too long', () => {
        const layout = layoutTitleBox('abcdefghijklmnop', measure, metrics)
        expect(layout.lines).toEqual(['abcde', 'fghi…'])
        expect(layout.w).toBe(60)
        expect(layout.h).toBe(44)
    })

    test('an empty title still gives a box', () => {
        expect(layoutTitleBox('', measure, metrics).lines).toEqual([''])
    })
})

describe('parseNodeDisplay', () => {
    test('defaults to dots', () => {
        expect(parseNodeDisplay('title')).toBe('title')
        expect(parseNodeDisplay('dot')).toBe('dot')
        expect(parseNodeDisplay(undefined)).toBe('dot')
        expect(parseNodeDisplay('box')).toBe('dot')
    })
})
