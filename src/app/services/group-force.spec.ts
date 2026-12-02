import { describe, expect, test } from 'bun:test'
import { createGroupForce, GROUP_FORCE_PADDING, type ForceGroup } from './group-force'
import type { AvoidNode } from './card-avoid-force'

function run(nodes: AvoidNode[], groups: ForceGroup[], alpha = 1, strength = 1): void {
    const force = createGroupForce(
        () => groups,
        () => strength
    )
    force.initialize(nodes)
    force(alpha)
}

describe('createGroupForce', () => {
    test('pulls members toward their centroid', () => {
        const a: AvoidNode = { id: 'a', x: -100, y: 0 }
        const b: AvoidNode = { id: 'b', x: 100, y: 0 }
        run([a, b], [{ ids: new Set(['a', 'b']) }])
        expect(a.vx).toBeGreaterThan(0)
        expect(b.vx).toBeLessThan(0)
    })

    test('pulls members toward a saved center', () => {
        const a: AvoidNode = { id: 'a', x: 0, y: 0 }
        run([a], [{ ids: new Set(['a']), center: { x: 0, y: 500 } }])
        expect(a.vy).toBeGreaterThan(0)
        expect(a.vx ?? 0).toBe(0)
    })

    test('one far member does not stretch the group circle over the graph', () => {
        const close = Array.from({ length: 9 }, (_, i): AvoidNode => ({ id: `m${i}`, x: 0, y: 0 }))
        const far: AvoidNode = { id: 'far', x: 1000, y: 0 }
        const between: AvoidNode = { id: 'between', x: 600, y: 0 }
        run([...close, far, between], [{ ids: new Set([...close.map((n) => n.id), 'far']) }])
        expect(between.vx).toBeUndefined()
    })

    test('pushes a non-member out of the group, never a pinned one', () => {
        const a: AvoidNode = { id: 'a', x: -50, y: 0 }
        const b: AvoidNode = { id: 'b', x: 50, y: 0 }
        const out: AvoidNode = { id: 'out', x: 0, y: 10 }
        const pinned: AvoidNode = { id: 'p', x: 0, y: -10, fx: 0, fy: -10 }
        run([a, b, out, pinned], [{ ids: new Set(['a', 'b']) }])
        expect(out.vy).toBeGreaterThan(0)
        expect(pinned.vx).toBeUndefined()
        expect(pinned.vy).toBeUndefined()
    })

    test('leaves notes outside the group circle alone', () => {
        const a: AvoidNode = { id: 'a', x: 0, y: 0 }
        const far: AvoidNode = { id: 'far', x: GROUP_FORCE_PADDING + 1, y: 0 }
        run([a, far], [{ ids: new Set(['a']) }])
        expect(far.vx).toBeUndefined()
    })

    test('scales with alpha and strength; strength 0 does nothing', () => {
        const at = (alpha: number, strength: number): number => {
            const a: AvoidNode = { id: 'a', x: -100, y: 0 }
            const b: AvoidNode = { id: 'b', x: 100, y: 0 }
            run([a, b], [{ ids: new Set(['a', 'b']) }], alpha, strength)
            return a.vx ?? 0
        }
        expect(at(0.5, 1)).toBeCloseTo(at(1, 1) / 2)
        expect(at(1, 2)).toBeCloseTo(at(1, 1) * 2)
        expect(at(1, 0)).toBe(0)
    })

    test('separate groups that overlap push apart; nested groups do not', () => {
        const nodes = (): AvoidNode[] => [
            { id: 'a', x: 0, y: 0 },
            { id: 'b', x: 30, y: 0 }
        ]
        const sep = nodes()
        run(sep, [{ ids: new Set(['a']) }, { ids: new Set(['b']) }])
        expect(sep[0]!.vx).toBeLessThan(0)
        expect(sep[1]!.vx).toBeGreaterThan(0)

        const nested = nodes()
        run(nested, [{ ids: new Set(['a', 'b']) }, { ids: new Set(['b']) }])
        // Only the parent's cohesion acts on b: toward the centroid (left)
        expect(nested[1]!.vx).toBeLessThan(0)
    })
})
