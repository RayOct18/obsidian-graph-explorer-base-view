import { describe, expect, test } from 'bun:test'
import { refreshInPlace } from './graph-refresh'
import type { GraphLink, GraphNode } from '../types/graph-types'

function node(id: string, extra: Partial<GraphNode> = {}): GraphNode {
    return {
        id,
        name: id,
        explored: false,
        connectionCount: 0,
        external: false,
        confidence: null,
        wikiRole: null,
        maturity: null,
        graduatedNotes: [],
        created: null,
        tags: [],
        frontmatter: {},
        frontier: false,
        ...extra
    } as GraphNode
}

describe('refreshInPlace', () => {
    test('copies properties but keeps the layout of the existing node', () => {
        const old = node('a', { x: 10, y: 20, vx: 1, explored: false })
        refreshInPlace(
            { nodes: [old], links: [] },
            { nodes: [node('a', { x: 0, y: 0, explored: true })], links: [] },
            new Map()
        )
        expect(old).toMatchObject({ x: 10, y: 20, vx: 1, explored: true })
    })

    test('re-applies saved positions as pins', () => {
        const old = node('a', { x: 10, y: 20 })
        refreshInPlace(
            { nodes: [old], links: [] },
            { nodes: [node('a')], links: [] },
            new Map([['a', { x: 5, y: 6 }]])
        )
        expect(old).toMatchObject({ x: 10, y: 20, fx: 5, fy: 6 })
    })

    test('updates link properties but keeps the resolved ends', () => {
        const a = node('a')
        const b = node('b')
        const old = { source: a, target: b, sourceRole: null } as unknown as GraphLink
        refreshInPlace(
            { nodes: [a, b], links: [old] },
            {
                nodes: [node('a'), node('b')],
                links: [{ source: 'a', target: 'b', sourceRole: 'hub' } as unknown as GraphLink]
            },
            new Map()
        )
        expect(old.source).toBe(a as unknown as GraphLink['source'])
        expect((old as unknown as { sourceRole: string }).sourceRole).toBe('hub')
    })
})
