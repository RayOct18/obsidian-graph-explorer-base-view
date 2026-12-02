import { describe, expect, test } from 'bun:test'
import type { AvoidNode } from './card-avoid-force'
import { createGravityForce } from './gravity-force'

describe('createGravityForce', () => {
    test('pulls toward the origin, scaled by strength and alpha', () => {
        const node: AvoidNode = { id: 'a', x: 100, y: -50, vx: 0, vy: 0 }
        const force = createGravityForce(0.1)
        force.initialize([node])
        force(0.5)
        expect(node.vx).toBeCloseTo(-5)
        expect(node.vy).toBeCloseTo(2.5)
    })

    test('leaves pinned and unplaced nodes alone', () => {
        const pinned: AvoidNode = { id: 'p', x: 100, y: 100, fx: 100, fy: 100, vx: 0, vy: 0 }
        const unplaced: AvoidNode = { id: 'u', vx: 0, vy: 0 }
        const force = createGravityForce(0.1)
        force.initialize([pinned, unplaced])
        force(1)
        expect(pinned.vx).toBe(0)
        expect(unplaced.vx).toBe(0)
    })
})
