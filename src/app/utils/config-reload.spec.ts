import { describe, expect, test } from 'bun:test'
import { configUpdatesFromFile, SHARED_CONFIG_KEYS } from './config-reload'
import { LOCAL_VIEW_KEYS } from './local-view-state'
import { getGraphExplorerViewOptions } from '../views/graph-explorer/graph-explorer-options'

const file = (view: Record<string, unknown>): unknown => ({
    views: [
        { type: 'table', name: 'Table' },
        { type: 'graph-explorer', name: 'All', ...view }
    ]
})

describe('configUpdatesFromFile', () => {
    test('returns the shared keys that differ from the open view', () => {
        const current: Record<string, unknown> = { colorBy: 'folder', linkPull: 0 }
        expect(
            configUpdatesFromFile(
                file({ colorBy: 'top_folder', linkPull: 0 }),
                'graph-explorer',
                'All',
                (k) => current[k]
            )
        ).toEqual([['colorBy', 'top_folder']])
    })

    test('clears a key the file no longer has', () => {
        expect(
            configUpdatesFromFile(file({}), 'graph-explorer', 'All', (k) =>
                k === 'nodeDisplay' ? 'title' : undefined
            )
        ).toEqual([['nodeDisplay', null]])
    })

    test('nothing when the view already matches the file', () => {
        const view = { canvasGroups: '[{"id":"g"}]', nodeSpacing: 200 }
        expect(
            configUpdatesFromFile(
                file(view),
                'graph-explorer',
                'All',
                (k) => (view as Record<string, unknown>)[k]
            )
        ).toEqual([])
    })

    test('ignores device-only keys and other views', () => {
        expect(
            configUpdatesFromFile(
                file({ camera: '{"k":1,"x":0,"y":0}', selectedNode: 'a.md' }),
                'graph-explorer',
                'All',
                () => undefined
            )
        ).toEqual([])
        expect(
            configUpdatesFromFile(
                file({ colorBy: 'x' }),
                'graph-explorer',
                'Other',
                () => undefined
            )
        ).toEqual([])
    })

    test('nothing for a file without views', () => {
        expect(configUpdatesFromFile(null, 'graph-explorer', 'All', () => 1)).toEqual([])
        expect(configUpdatesFromFile({ views: 3 }, 'graph-explorer', 'All', () => 1)).toEqual([])
    })
})

describe('SHARED_CONFIG_KEYS', () => {
    test('covers every view option', () => {
        const optionKeys: string[] = []
        const collect = (items: unknown[]): void => {
            for (const item of items as Record<string, unknown>[]) {
                if (typeof item['key'] === 'string') optionKeys.push(item['key'])
                if (Array.isArray(item['items'])) collect(item['items'])
            }
        }
        collect(getGraphExplorerViewOptions())
        expect(optionKeys.filter((k) => !SHARED_CONFIG_KEYS.includes(k))).toEqual([])
    })

    test('has no device-only key', () => {
        expect(SHARED_CONFIG_KEYS.filter((k) => (LOCAL_VIEW_KEYS as string[]).includes(k))).toEqual(
            []
        )
    })
})
