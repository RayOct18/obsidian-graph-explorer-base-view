import { describe, expect, test } from 'bun:test'
import {
    DISPLAY_SCALE_DEFAULT,
    DISPLAY_SCALE_MAX,
    DISPLAY_SCALE_MIN,
    LINK_PULL_DEFAULT,
    LINK_PULL_MAX,
    LINK_PULL_MIN,
    NODE_SPACING_MAX,
    NODE_SPACING_MIN,
    clampDisplayScale,
    clampLinkPull,
    clampNodeSpacing,
    linkPullMultiplier
} from './graph-types'

describe('clampDisplayScale', () => {
    test('keeps saved values inside the slider range', () => {
        expect(clampDisplayScale(150)).toBe(150)
        expect(clampDisplayScale(5)).toBe(DISPLAY_SCALE_MIN)
        expect(clampDisplayScale(999)).toBe(DISPLAY_SCALE_MAX)
    })

    test('falls back to the default when nothing usable is saved', () => {
        expect(clampDisplayScale(undefined)).toBe(DISPLAY_SCALE_DEFAULT)
        expect(clampDisplayScale('150')).toBe(DISPLAY_SCALE_DEFAULT)
        expect(clampDisplayScale(Number.NaN)).toBe(DISPLAY_SCALE_DEFAULT)
    })
})

describe('clampNodeSpacing', () => {
    test('keeps values inside the supported range', () => {
        expect(clampNodeSpacing(1500)).toBe(1500)
        expect(clampNodeSpacing(NODE_SPACING_MIN)).toBe(NODE_SPACING_MIN)
        expect(clampNodeSpacing(NODE_SPACING_MAX)).toBe(NODE_SPACING_MAX)
    })

    test('clamps values outside the supported range', () => {
        expect(clampNodeSpacing(0)).toBe(NODE_SPACING_MIN)
        expect(clampNodeSpacing(-100)).toBe(NODE_SPACING_MIN)
        expect(clampNodeSpacing(99999)).toBe(NODE_SPACING_MAX)
    })
})

describe('clampLinkPull / linkPullMultiplier', () => {
    test('keeps saved values in range and falls back to the default', () => {
        expect(clampLinkPull(150)).toBe(150)
        expect(clampLinkPull(-5)).toBe(LINK_PULL_MIN)
        expect(clampLinkPull(999)).toBe(LINK_PULL_MAX)
        expect(clampLinkPull(undefined)).toBe(LINK_PULL_DEFAULT)
        expect(clampLinkPull('x')).toBe(LINK_PULL_DEFAULT)
    })

    test('100% doubles the d3 link strength; 0% turns links off', () => {
        expect(linkPullMultiplier(LINK_PULL_DEFAULT)).toBe(2)
        expect(linkPullMultiplier(0)).toBe(0)
        expect(linkPullMultiplier(50)).toBe(1)
    })
})
