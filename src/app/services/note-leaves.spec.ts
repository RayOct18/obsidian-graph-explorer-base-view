import { describe, expect, test } from 'bun:test'
import { TFile } from 'obsidian'
import type { OpenViewState } from 'obsidian'
import { NoteLeaves, type NoteLeaf, type NoteLeafHost } from './note-leaves'

class FakeLeaf implements NoteLeaf {
    opened: { path: string; active: boolean | undefined }[] = []
    constructor(readonly name: string) {}
    openFile(file: TFile, openState?: OpenViewState): Promise<void> {
        this.opened.push({ path: file.path, active: openState?.active })
        return Promise.resolve()
    }
}

function setup(): { leaves: NoteLeaves<FakeLeaf>; made: FakeLeaf[]; closed: Set<FakeLeaf> } {
    const made: FakeLeaf[] = []
    const closed = new Set<FakeLeaf>()
    const host: NoteLeafHost<FakeLeaf> = {
        newSideLeaf: () => {
            const leaf = new FakeLeaf(`side${made.length}`)
            made.push(leaf)
            return leaf
        },
        splitBelow: () => {
            const leaf = new FakeLeaf(`below${made.length}`)
            made.push(leaf)
            return leaf
        },
        isAttached: (leaf) => !closed.has(leaf)
    }
    return { leaves: new NoteLeaves(host), made, closed }
}

const file = (path: string): TFile => Object.assign(new TFile(), { path })

describe('NoteLeaves', () => {
    test('reuses one tab beside the graph, without taking focus', async () => {
        const { leaves, made } = setup()
        expect(leaves.isOpen()).toBe(false)
        await leaves.open(file('a.md'))
        await leaves.open(file('b.md'))
        expect(made.length).toBe(1)
        expect(made[0]?.opened).toEqual([
            { path: 'a.md', active: false },
            { path: 'b.md', active: false }
        ])
        expect(leaves.isOpen()).toBe(true)
    })

    test('opens a new tab once the user closed it', async () => {
        const { leaves, made, closed } = setup()
        await leaves.open(file('a.md'))
        closed.add(made[0] as FakeLeaf)
        expect(leaves.isOpen()).toBe(false)
        await leaves.open(file('b.md'))
        expect(made.length).toBe(2)
        expect(made[1]?.opened[0]?.path).toBe('b.md')
    })

    test('open below needs the side tab first', async () => {
        const { leaves, made } = setup()
        await leaves.openBelow(file('a.md'))
        expect(made.map((l) => l.name)).toEqual(['side0'])
        await leaves.openBelow(file('b.md'))
        await leaves.openBelow(file('c.md'))
        expect(made.map((l) => l.name)).toEqual(['side0', 'below1'])
        expect(made[1]?.opened.map((o) => o.path)).toEqual(['b.md', 'c.md'])
    })

    test('a click follows the tab that last had the cursor', async () => {
        const { leaves, made } = setup()
        await leaves.open(file('a.md'))
        await leaves.openBelow(file('b.md'))
        await leaves.follow(file('c.md'))
        expect(made[1]?.opened.at(-1)?.path).toBe('c.md')
        leaves.noteActivated(made[0])
        await leaves.follow(file('d.md'))
        expect(made[0]?.opened.at(-1)?.path).toBe('d.md')
    })

    test('knows its own tabs, and adopts one after a reload', async () => {
        const { leaves } = setup()
        const restored = new FakeLeaf('restored')
        expect(leaves.owns(restored)).toBe(false)
        leaves.adopt(restored)
        expect(leaves.owns(restored)).toBe(true)
        await leaves.open(file('a.md'))
        expect(restored.opened[0]?.path).toBe('a.md')
    })
})
