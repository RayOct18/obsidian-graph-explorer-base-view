import { describe, expect, it } from 'bun:test'
import type { App } from 'obsidian'
import { getNoteReviewApi, pickReviewNode } from './note-review'

const appWith = (plugin: unknown): App =>
    ({
        plugins: { getPlugin: (id: string) => (id === 'note-review' ? plugin : null) }
    }) as unknown as App

const fullApi = {
    version: 1,
    isCandidate: () => true,
    isRecentlyReviewed: () => false,
    markReviewed: () => Promise.resolve(),
    archive: () => Promise.resolve(true)
}

describe('getNoteReviewApi', () => {
    it('returns the api of an enabled Note Review', () => {
        expect(getNoteReviewApi(appWith({ api: fullApi }))).toBe(fullApi as never)
    })

    it('is null when the plugin is off', () => {
        expect(getNoteReviewApi(appWith(null))).toBeNull()
        expect(getNoteReviewApi({} as App)).toBeNull()
    })

    it('is null for an older plugin without the api or another version', () => {
        expect(getNoteReviewApi(appWith({}))).toBeNull()
        expect(getNoteReviewApi(appWith({ api: { ...fullApi, version: 2 } }))).toBeNull()
        expect(getNoteReviewApi(appWith({ api: { ...fullApi, archive: undefined } }))).toBeNull()
    })
})

describe('pickReviewNode', () => {
    const nodes = [
        { id: 'a.md' },
        { id: 'b.md' },
        { id: 'c.md', frontier: true },
        { id: 'd.md', external: true },
        { id: 'e.md' }
    ]

    it('picks among candidates on the graph only', () => {
        const picked = new Set<string>()
        for (const r of [0, 0.5, 0.99]) {
            picked.add(
                pickReviewNode(
                    nodes,
                    (p) => p !== 'b.md',
                    null,
                    () => r
                )!.id
            )
        }
        expect([...picked].sort()).toEqual(['a.md', 'e.md'])
    })

    it('skips the note just handled', () => {
        expect(
            pickReviewNode(
                nodes,
                (p) => p === 'a.md' || p === 'e.md',
                'a.md',
                () => 0
            )?.id
        ).toBe('e.md')
    })

    it('is null when nothing is left', () => {
        expect(pickReviewNode(nodes, () => false)).toBeNull()
        expect(pickReviewNode([{ id: 'a.md' }], () => true, 'a.md')).toBeNull()
    })
})
