import { describe, expect, test } from 'bun:test'
import {
    addToGroup,
    createGroup,
    groupsByPropertyValues,
    hasSameRule,
    noteTags,
    parseCanvasGroups,
    prunePaths,
    removeFromGroup,
    renamePath,
    resolveGroupMembers,
    serializeCanvasGroups,
    type CanvasGroup,
    type GroupableNode,
    withoutCenters,
    withoutPositions
} from './canvas-groups'

function note(id: string, extra: Partial<GroupableNode> = {}): GroupableNode {
    return { id, tags: [], frontmatter: {}, frontier: false, ...extra }
}

function group(partial: Partial<CanvasGroup> & Pick<CanvasGroup, 'rule'>): CanvasGroup {
    return { id: 'g1', name: 'G', include: [], exclude: [], color: '#3b82f6', ...partial }
}

describe('parseCanvasGroups', () => {
    test('round-trips through serializeCanvasGroups', () => {
        const groups = [
            group({ rule: { kind: 'tag', tag: '#rag' }, center: { x: 1, y: 2 } }),
            group({ id: 'g2', rule: { kind: 'manual' }, include: ['a.md'] })
        ]
        expect(parseCanvasGroups(serializeCanvasGroups(groups))).toEqual(groups)
    })

    test('converts the earlier folder and members format', () => {
        const groups = parseCanvasGroups(
            '[{"name":"Journal","folder":"Journal"},{"name":"Picked","members":["a.md","b.md"]}]'
        )
        expect(groups).toHaveLength(2)
        expect(groups[0]).toMatchObject({
            name: 'Journal',
            rule: { kind: 'folder', folder: 'Journal' }
        })
        expect(groups[1]).toMatchObject({ rule: { kind: 'manual' }, include: ['a.md', 'b.md'] })
        expect(groups[0]!.id).not.toBe(groups[1]!.id)
        expect(groups[0]!.color).not.toBe(groups[1]!.color)
    })

    test('drops malformed entries and values', () => {
        expect(parseCanvasGroups(undefined)).toEqual([])
        expect(parseCanvasGroups('nope')).toEqual([])
        expect(parseCanvasGroups('{}')).toEqual([])
        const groups = parseCanvasGroups(
            '[1, {"name":"x"}, {"rule":{"kind":"tag","tag":""}}, {"rule":{"kind":"manual"},"color":"red","center":{"x":"1"}}]'
        )
        expect(groups).toHaveLength(1)
        expect(groups[0]!.color).toMatch(/^#[0-9a-f]{6}$/)
        expect(groups[0]!.center).toBeUndefined()
    })
})

describe('resolveGroupMembers', () => {
    const nodes = [
        note('Journal/a.md'),
        note('Journal/Archive/b.md'),
        note('Other/c.md', { tags: ['#rag/eval'] }),
        note('Other/d.md', { frontmatter: { status: ['Doing', 'Blocked'], tags: 'rag' } }),
        note('frontier:x', { frontier: true })
    ]

    test('a note can be in nested folder groups', () => {
        const members = resolveGroupMembers(
            [
                group({ id: 'j', rule: { kind: 'folder', folder: 'Journal' } }),
                group({ id: 'a', rule: { kind: 'folder', folder: 'Journal/Archive' } })
            ],
            nodes
        )
        expect([...members.get('j')!]).toEqual(['Journal/a.md', 'Journal/Archive/b.md'])
        expect([...members.get('a')!]).toEqual(['Journal/Archive/b.md'])
    })

    test('tags match nested tags and frontmatter tags', () => {
        const members = resolveGroupMembers([group({ rule: { kind: 'tag', tag: '#RAG' } })], nodes)
        expect([...members.get('g1')!]).toEqual(['Other/c.md', 'Other/d.md'])
    })

    test('property values match list items', () => {
        const members = resolveGroupMembers(
            [group({ rule: { kind: 'property', property: 'status', value: 'Blocked' } })],
            nodes
        )
        expect([...members.get('g1')!]).toEqual(['Other/d.md'])
    })

    test('include and exclude override the rule; frontier nodes never join', () => {
        const members = resolveGroupMembers(
            [
                group({
                    rule: { kind: 'folder', folder: 'Journal' },
                    include: ['Other/c.md', 'frontier:x'],
                    exclude: ['Journal/a.md']
                })
            ],
            nodes
        )
        expect([...members.get('g1')!]).toEqual(['Journal/Archive/b.md', 'Other/c.md'])
    })
})

describe('groupsByPropertyValues', () => {
    test('makes one group per value and skips values that already have one', () => {
        let n = 0
        const existing = [group({ rule: { kind: 'property', property: 'status', value: 'Done' } })]
        const created = groupsByPropertyValues(
            existing,
            'status',
            [
                note('a.md', { frontmatter: { status: 'Doing' } }),
                note('b.md', { frontmatter: { status: ['Done', 'Blocked'] } }),
                note('c.md', { frontmatter: { status: '' } })
            ],
            () => `id${n++}`
        )
        expect(created.map((g) => g.name)).toEqual(['status: Blocked', 'status: Doing'])
        expect(new Set(created.map((g) => g.color)).size).toBe(2)
    })
})

describe('addToGroup / removeFromGroup', () => {
    const base = group({ rule: { kind: 'folder', folder: 'F' } })

    test('removing a rule match excludes it; adding it back clears the exclusion', () => {
        const removed = removeFromGroup(base, 'F/a.md', true)
        expect(removed.exclude).toEqual(['F/a.md'])
        expect(addToGroup(removed, 'F/a.md', true)).toMatchObject({ include: [], exclude: [] })
    })

    test('notes outside the rule go to include', () => {
        const added = addToGroup(base, 'X/b.md', false)
        expect(added.include).toEqual(['X/b.md'])
        expect(removeFromGroup(added, 'X/b.md', false)).toMatchObject({ include: [], exclude: [] })
    })
})

describe('renamePath / prunePaths', () => {
    test('follows a renamed note', () => {
        const groups = [group({ rule: { kind: 'manual' }, include: ['a.md', 'b.md'] })]
        expect(renamePath(groups, 'a.md', 'z.md')[0]!.include).toEqual(['z.md', 'b.md'])
    })

    test('follows a renamed folder, including folder rules under it', () => {
        const groups = [
            group({ rule: { kind: 'folder', folder: 'Old/Sub' }, exclude: ['Old/x.md'] })
        ]
        const next = renamePath(groups, 'Old', 'New')
        expect(next[0]).toMatchObject({
            rule: { kind: 'folder', folder: 'New/Sub' },
            exclude: ['New/x.md']
        })
    })

    test('returns the same array when nothing changed', () => {
        const groups = [group({ rule: { kind: 'manual' }, include: ['a.md'] })]
        expect(renamePath(groups, 'q.md', 'r.md')).toBe(groups)
        expect(prunePaths(groups, () => true)).toBe(groups)
    })

    test('drops missing paths', () => {
        const groups = [group({ rule: { kind: 'manual' }, include: ['a.md', 'gone.md'] })]
        expect(prunePaths(groups, (p) => p !== 'gone.md')[0]!.include).toEqual(['a.md'])
    })
})

describe('withoutPositions', () => {
    test('drops the given notes and counts them', () => {
        const result = withoutPositions({ 'a.md': { x: 1, y: 1 }, 'b.md': { x: 2, y: 2 } }, [
            'a.md',
            'missing.md'
        ])
        expect(result).toEqual({ positions: { 'b.md': { x: 2, y: 2 } }, removed: 1 })
    })
})

describe('helpers', () => {
    test('noteTags merges body and frontmatter tags, normalized', () => {
        expect(
            noteTags({ tags: ['#a'], frontmatter: { tags: ['b', '#a'], tag: 'c' } }).sort()
        ).toEqual(['#a', '#b', '#c'])
    })

    test('hasSameRule ignores manual groups', () => {
        const groups = [
            group({ rule: { kind: 'tag', tag: '#a' } }),
            group({ rule: { kind: 'manual' } })
        ]
        expect(hasSameRule(groups, { kind: 'tag', tag: '#A' })).toBe(true)
        expect(hasSameRule(groups, { kind: 'manual' })).toBe(false)
    })

    test('createGroup names groups from their rule when no name is given', () => {
        expect(createGroup([], '', { kind: 'folder', folder: 'Work/Tasks' }).name).toBe('Tasks')
        expect(createGroup([], ' Mine ', { kind: 'manual' }).name).toBe('Mine')
    })
})

describe('withoutCenters', () => {
    test('drops every saved center and counts them', () => {
        const a = { ...createGroup([], 'A', { kind: 'manual' }, [], 'a'), center: { x: 1, y: 2 } }
        const b = createGroup([a], 'B', { kind: 'manual' }, [], 'b')
        const { groups, released } = withoutCenters([a, b])
        expect(released).toBe(1)
        expect(groups.every((g) => g.center === undefined)).toBe(true)
        expect(groups[1]).toBe(b)
    })

    test('returns the same array when no group has a center', () => {
        const groups = [createGroup([], 'A', { kind: 'manual' }, [], 'a')]
        expect(withoutCenters(groups).groups).toBe(groups)
    })
})
