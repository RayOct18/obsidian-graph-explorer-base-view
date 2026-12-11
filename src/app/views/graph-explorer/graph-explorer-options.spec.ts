import { describe, expect, test } from 'bun:test'
import type { BasesAllOptions, BasesOptions } from 'obsidian'
import {
    getGraphExplorerViewOptions,
    GROUP_STRENGTH_DEFAULT,
    parseGroupStrength,
    resolveColorBy,
    resolveOptionalProperty,
    resolveSizeBy
} from './graph-explorer-options'
import { DEFAULT_SETTINGS } from '../../types/plugin-settings.intf'
import { NODE_SPACING_MAX, NODE_SPACING_MIN, NODE_SPACING_STEP } from '../../types/graph-types'

/** Narrows away option groups, which have no `key` */
function isOption(option: BasesAllOptions): option is BasesOptions {
    return 'key' in option
}

function getOptions(settings?: Parameters<typeof getGraphExplorerViewOptions>[0]): BasesOptions[] {
    return getGraphExplorerViewOptions(settings).filter(isOption)
}

describe('parseGroupStrength', () => {
    test('maps percent to a multiplier and clamps it', () => {
        expect(parseGroupStrength(100)).toBe(1)
        expect(parseGroupStrength(30)).toBe(0.3)
        expect(parseGroupStrength(50)).toBe(0.5)
        expect(parseGroupStrength(-10)).toBe(0)
        expect(parseGroupStrength(500)).toBe(2)
    })

    test('falls back to the default for missing or invalid values', () => {
        expect(parseGroupStrength(undefined)).toBe(GROUP_STRENGTH_DEFAULT / 100)
        expect(parseGroupStrength('x')).toBe(GROUP_STRENGTH_DEFAULT / 100)
        expect(parseGroupStrength(Number.NaN)).toBe(GROUP_STRENGTH_DEFAULT / 100)
    })
})

describe('resolveColorBy', () => {
    test('built-in choices pass through; missing means explored', () => {
        expect(resolveColorBy('tags', 'status')).toBe('tags')
        expect(resolveColorBy(undefined, undefined)).toBe('explored')
    })

    test('Property uses the typed name, trimmed; empty falls back to explored', () => {
        expect(resolveColorBy('property', ' status ')).toBe('status')
        expect(resolveColorBy('property', '  ')).toBe('explored')
        expect(resolveColorBy('property', undefined)).toBe('explored')
    })
})

describe('resolveSizeBy', () => {
    test('built-in choices pass through, connections by default', () => {
        expect(resolveSizeBy('uniform', 'formula.x')).toBe('uniform')
        expect(resolveSizeBy(undefined, undefined)).toBe('connections')
    })

    test('Property uses the picked property, connections while none is picked', () => {
        expect(resolveSizeBy('property', 'formula.urgency')).toBe('formula.urgency')
        expect(resolveSizeBy('property', '')).toBe('connections')
        expect(resolveSizeBy('property', null)).toBe('connections')
    })
})

describe('resolveOptionalProperty', () => {
    test('a picked property is used, nothing picked means off', () => {
        expect(resolveOptionalProperty('formula.waiting')).toBe('formula.waiting')
        expect(resolveOptionalProperty(' ')).toBeNull()
        expect(resolveOptionalProperty(undefined)).toBeNull()
    })
})

describe('size and ring property options', () => {
    const find = (key: string, sizeBy: unknown): BasesOptions | undefined =>
        getGraphExplorerViewOptions(undefined, { get: () => sizeBy })
            .filter(isOption)
            .find((o) => o.key === key)

    test('both are property pickers', () => {
        expect(find('sizeProperty', 'property')?.type).toBe('property')
        expect(find('ringProperty', 'property')?.type).toBe('property')
        expect(find('labelProperty', 'property')?.type).toBe('property')
    })

    test('size property shown only while Size nodes by is Property', () => {
        expect(find('sizeProperty', 'property')?.shouldHide?.()).toBe(false)
        expect(find('sizeProperty', 'connections')?.shouldHide?.()).toBe(true)
    })
})

describe('color property option', () => {
    const find = (colorBy: unknown): BasesOptions | undefined =>
        getGraphExplorerViewOptions(undefined, { get: () => colorBy })
            .filter(isOption)
            .find((o) => o.key === 'colorProperty')

    test('shown only while Color nodes by is Property', () => {
        expect(find('property')?.shouldHide?.()).toBe(false)
        expect(find('tags')?.shouldHide?.()).toBe(true)
    })
})

describe('getGraphExplorerViewOptions', () => {
    test('exposes the group options', () => {
        const options = getOptions()
        expect(options.find((o) => o.key === 'showGroups')).toMatchObject({
            type: 'toggle',
            default: true
        })
        expect(options.find((o) => o.key === 'groupStrength')).toMatchObject({
            type: 'slider',
            default: GROUP_STRENGTH_DEFAULT
        })
    })

    test('only returns flat options, never groups', () => {
        const options = getGraphExplorerViewOptions()
        expect(getOptions().length).toBe(options.length)
    })

    test('exposes unique keys', () => {
        const keys = getOptions().map((option) => option.key)
        expect(new Set(keys).size).toBe(keys.length)
    })

    test('exposes node spacing as a slider bounded by the shared constants', () => {
        const spacing = getOptions().find((option) => option.key === 'nodeSpacing')
        expect(spacing).toBeDefined()
        expect(spacing).toMatchObject({
            type: 'slider',
            min: NODE_SPACING_MIN,
            max: NODE_SPACING_MAX,
            step: NODE_SPACING_STEP,
            default: DEFAULT_SETTINGS.nodeSpacing
        })
    })

    test('defaults come from the provided plugin settings', () => {
        const options = getOptions({
            ...DEFAULT_SETTINGS,
            exploredPropertyName: 'reviewed',
            defaultEdgeSource: 'frontmatter',
            nodeSpacing: 3000
        })
        expect(options.find((option) => option.key === 'exploredProperty')).toMatchObject({
            default: 'reviewed'
        })
        expect(options.find((option) => option.key === 'nodeSpacing')).toMatchObject({
            default: 3000
        })
        expect(options.find((option) => option.key === 'edgeSource')).toMatchObject({
            type: 'dropdown',
            default: 'frontmatter'
        })
    })
})
