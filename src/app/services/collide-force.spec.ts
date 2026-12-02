import { describe, expect, test } from 'bun:test'
import { createCollideForce } from './collide-force'
import type { AvoidNode } from './card-avoid-force'

function run(nodes: AvoidNode[], radius = 10, padding = 0): void {
    const force = createCollideForce(() => radius, padding)
    force.initialize(nodes)
    force(1)
}

describe('createCollideForce', () => {
    test('pushes overlapping nodes apart along their line', () => {
        const a: AvoidNode = { id: 'a', x: 0, y: 0 }
        const b: AvoidNode = { id: 'b', x: 10, y: 0 }
        run([a, b])
        expect(a.vx).toBeLessThan(0)
        expect(b.vx).toBeGreaterThan(0)
        expect(a.vy).toBeCloseTo(0)
    })

    test('leaves nodes that do not touch alone', () => {
        const a: AvoidNode = { id: 'a', x: 0, y: 0 }
        const b: AvoidNode = { id: 'b', x: 25, y: 0 }
        run([a, b])
        expect(a.vx).toBeUndefined()
        expect(b.vx).toBeUndefined()
    })

    test('a pinned node stays; the other takes the whole push', () => {
        const pinned: AvoidNode = { id: 'a', x: 0, y: 0, fx: 0, fy: 0 }
        const free: AvoidNode = { id: 'b', x: 10, y: 0 }
        run([pinned, free])
        expect(pinned.vx).toBeUndefined()
        expect(free.vx).toBeCloseTo(7)
    })

    test('nodes on the same spot still separate', () => {
        const a: AvoidNode = { id: 'a', x: 5, y: 5 }
        const b: AvoidNode = { id: 'b', x: 5, y: 5 }
        run([a, b])
        expect(a.vx).not.toBe(b.vx)
    })

    test('a radius of 0 opts a node out', () => {
        const a: AvoidNode = { id: 'a', x: 0, y: 0 }
        const b: AvoidNode = { id: 'b', x: 1, y: 0 }
        const force = createCollideForce(() => 0)
        force.initialize([a, b])
        force(1)
        expect(a.vx).toBeUndefined()
    })
})
