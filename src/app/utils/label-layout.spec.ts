import { describe, expect, test } from 'bun:test'
import { placeLabels, type LabelBox } from './label-layout'

const box = (x: number, y: number, priority = 0, w = 100, h = 20): LabelBox => ({
    x,
    y,
    w,
    h,
    priority
})

describe('placeLabels', () => {
    test('keeps labels that do not overlap', () => {
        expect(placeLabels([box(0, 0), box(200, 0), box(0, 100)]).sort()).toEqual([0, 1, 2])
    })

    test('drops the lower-priority one of two overlapping labels', () => {
        expect(placeLabels([box(0, 0, 1), box(30, 5, 5)])).toEqual([1])
    })

    test('equal priority keeps the earlier label', () => {
        expect(placeLabels([box(0, 0), box(30, 5)])).toEqual([0])
    })

    test('gap counts as overlap', () => {
        expect(placeLabels([box(0, 0), box(104, 0)], 0)).toEqual([0, 1])
        expect(placeLabels([box(0, 0), box(104, 0)], 5)).toEqual([0])
    })

    test('labels stacked vertically only clash when their heights meet', () => {
        expect(placeLabels([box(0, 0), box(0, 25)])).toEqual([0, 1])
        expect(placeLabels([box(0, 0), box(0, 15)])).toEqual([0])
    })

    test('a crowd of mixed-size labels keeps the same set as checking every pair', () => {
        let seed = 7
        const rand = (): number => {
            seed = (seed * 1664525 + 1013904223) % 4294967296
            return seed / 4294967296
        }
        const labels = Array.from({ length: 400 }, () =>
            box(
                rand() * 2000,
                rand() * 2000,
                Math.floor(rand() * 10),
                20 + rand() * 300,
                10 + rand() * 40
            )
        )
        const gap = 3
        const clash = (a: LabelBox, b: LabelBox): boolean =>
            Math.abs(a.x - b.x) * 2 < a.w + b.w + gap * 2 &&
            a.y - a.h - gap < b.y &&
            b.y - b.h - gap < a.y
        const order = labels
            .map((_, i) => i)
            .sort((a, b) => labels[b]!.priority - labels[a]!.priority || a - b)
        const expected: number[] = []
        for (const i of order) {
            if (!expected.some((k) => clash(labels[i]!, labels[k]!))) expected.push(i)
        }
        expect(placeLabels(labels, gap)).toEqual(expected)
    })
})
