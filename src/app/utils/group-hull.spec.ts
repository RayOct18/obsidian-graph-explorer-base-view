import { describe, expect, test } from 'bun:test'
import {
    boundingCircle,
    convexHull,
    distanceToOutline,
    labelAnchor,
    pointInPolygon,
    shapePoints,
    traceRoundedHull
} from './group-hull'

describe('convexHull', () => {
    test('keeps only the outer points of a square with a point inside', () => {
        const hull = convexHull([
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
            { x: 5, y: 5 }
        ])
        expect(hull).toHaveLength(4)
        expect(hull).not.toContainEqual({ x: 5, y: 5 })
    })

    test('collinear and repeated points collapse to the end points', () => {
        const hull = convexHull([
            { x: 0, y: 0 },
            { x: 5, y: 0 },
            { x: 5, y: 0 },
            { x: 10, y: 0 }
        ])
        expect(hull).toEqual([
            { x: 0, y: 0 },
            { x: 10, y: 0 }
        ])
    })
})

describe('shapePoints', () => {
    test('one dot gives a ring around it, big enough for the padding', () => {
        const hull = convexHull(shapePoints([{ kind: 'circle', x: 0, y: 0, r: 10 }], 5))
        expect(hull.length).toBeGreaterThanOrEqual(8)
        for (const p of hull) expect(Math.hypot(p.x, p.y)).toBeCloseTo(15)
    })

    test('two dots give an outline holding both', () => {
        const hull = convexHull(
            shapePoints(
                [
                    { kind: 'circle', x: 0, y: 0, r: 5 },
                    { kind: 'circle', x: 100, y: 0, r: 5 }
                ],
                5
            )
        )
        expect(pointInPolygon({ x: 0, y: 0 }, hull)).toBe(true)
        expect(pointInPolygon({ x: 100, y: 0 }, hull)).toBe(true)
        expect(pointInPolygon({ x: 50, y: 30 }, hull)).toBe(false)
    })

    test('title boxes contribute their padded corners', () => {
        const pts = shapePoints([{ kind: 'rect', x: 0, y: 0, w: 100, h: 40 }], 10)
        expect(pts).toContainEqual({ x: -60, y: -30 })
        expect(pts).toContainEqual({ x: 60, y: 30 })
    })
})

describe('labelAnchor / boundingCircle', () => {
    const square = [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 20 },
        { x: 0, y: 20 }
    ]

    test('label sits at the top center', () => {
        expect(labelAnchor(square)).toEqual({ x: 5, y: 0 })
        expect(labelAnchor([])).toBeNull()
    })

    test('circle around the centroid holds every point', () => {
        const c = boundingCircle(square)!
        expect(c.x).toBe(5)
        expect(c.y).toBe(10)
        expect(c.r).toBeCloseTo(Math.hypot(5, 10))
    })
})

describe('traceRoundedHull', () => {
    test('draws one rounded corner per hull point', () => {
        const calls: string[] = []
        traceRoundedHull(
            {
                moveTo: () => calls.push('move'),
                arcTo: () => calls.push('arc'),
                closePath: () => calls.push('close')
            },
            [
                { x: 0, y: 0 },
                { x: 10, y: 0 },
                { x: 5, y: 10 }
            ],
            2
        )
        expect(calls).toEqual(['move', 'arc', 'arc', 'arc', 'close'])
    })
})

describe('distanceToOutline', () => {
    const square = [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 }
    ]

    test('measures to the nearest edge from inside and outside', () => {
        expect(distanceToOutline({ x: 5, y: 1 }, square)).toBeCloseTo(1)
        expect(distanceToOutline({ x: 5, y: -3 }, square)).toBeCloseTo(3)
        expect(distanceToOutline({ x: 13, y: 14 }, square)).toBeCloseTo(5)
    })
})
