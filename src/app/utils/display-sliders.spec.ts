import { describe, expect, test } from 'bun:test'
import { DISPLAY_SLIDER_KEYS, resetDisplaySliders } from './display-sliders'
import { clampDisplayScale, DISPLAY_SCALE_DEFAULT } from '../types/graph-types'
import { CARD_FONT_SIZE_DEFAULT, clampCardFontSize } from './expanded-cards'

describe('resetDisplaySliders', () => {
    test('clears every slider key and leaves other keys alone', () => {
        const store = new Map<string, unknown>([
            ['nodeSpacing', 420],
            ['linkPull', 250],
            ['nodeScale', 150],
            ['textScale', 200],
            ['cardFontSize', 32],
            ['colorBy', 'status']
        ])
        resetDisplaySliders({
            set: (key, value) => {
                if (value === null) store.delete(key)
                else store.set(key, value)
            }
        })
        for (const key of DISPLAY_SLIDER_KEYS) {
            expect(store.has(key)).toBe(false)
        }
        expect(store.get('colorBy')).toBe('status')
    })

    test('cleared values resolve to the defaults', () => {
        expect(clampDisplayScale(null)).toBe(DISPLAY_SCALE_DEFAULT)
        expect(clampDisplayScale(undefined)).toBe(DISPLAY_SCALE_DEFAULT)
        expect(clampCardFontSize(null)).toBe(CARD_FONT_SIZE_DEFAULT)
        expect(clampCardFontSize(undefined)).toBe(CARD_FONT_SIZE_DEFAULT)
    })
})
