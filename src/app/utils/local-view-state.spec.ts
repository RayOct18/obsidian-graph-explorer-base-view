import { describe, expect, test } from 'bun:test'
import { localViewStateKey, parseLocalViewState } from './local-view-state'

describe('parseLocalViewState', () => {
    test('keeps fields of the right type', () => {
        expect(
            parseLocalViewState({
                camera: '{"k":1,"x":0,"y":0}',
                selectedNode: 'a.md',
                sidePanelOpen: true,
                sidePanelCompare: 'b.md',
                leftPanelHidden: false
            })
        ).toEqual({
            camera: '{"k":1,"x":0,"y":0}',
            selectedNode: 'a.md',
            sidePanelOpen: true,
            sidePanelCompare: 'b.md',
            leftPanelHidden: false
        })
    })

    test('a cleared selection stays null', () => {
        expect(parseLocalViewState({ selectedNode: null })).toEqual({ selectedNode: null })
    })

    test('drops fields of the wrong type and anything that is not an object', () => {
        expect(parseLocalViewState({ camera: 3, sidePanelOpen: 'yes' })).toEqual({})
        expect(parseLocalViewState(null)).toEqual({})
        expect(parseLocalViewState('x')).toEqual({})
    })
})

describe('localViewStateKey', () => {
    test('differs per base file and per view', () => {
        expect(localViewStateKey('a.base', 'v')).not.toBe(localViewStateKey('b.base', 'v'))
        expect(localViewStateKey('a.base', 'v')).not.toBe(localViewStateKey('a.base', 'w'))
    })
})
