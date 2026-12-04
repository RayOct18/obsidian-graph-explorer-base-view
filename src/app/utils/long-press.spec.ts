import { describe, expect, it } from 'bun:test'
import { LONG_PRESS_MS, LongPress } from './long-press'

function setup() {
    const pending = new Map<number, { fn: () => void; ms: number }>()
    let next = 1
    const fired: { x: number; y: number }[] = []
    const lp = new LongPress((x, y) => fired.push({ x, y }), {
        set: (fn, ms) => {
            const id = next++
            pending.set(id, { fn, ms })
            return id
        },
        clear: (t) => {
            pending.delete(t)
        }
    })
    const elapse = () => {
        for (const [id, { fn, ms }] of [...pending]) {
            expect(ms).toBe(LONG_PRESS_MS)
            pending.delete(id)
            fn()
        }
    }
    return { lp, fired, elapse }
}

describe('LongPress', () => {
    it('fires at the press point when held still', () => {
        const { lp, fired, elapse } = setup()
        lp.down(1, 100, 200)
        lp.move(1, 104, 203)
        elapse()
        expect(fired).toEqual([{ x: 100, y: 200 }])
    })

    it('does not fire when lifted early', () => {
        const { lp, fired, elapse } = setup()
        lp.down(1, 100, 200)
        lp.up(1)
        elapse()
        expect(fired).toEqual([])
    })

    it('does not fire after the finger moves away (pan or drag)', () => {
        const { lp, fired, elapse } = setup()
        lp.down(1, 100, 200)
        lp.move(1, 120, 200)
        elapse()
        expect(fired).toEqual([])
    })

    it('does not fire when a second finger comes down (pinch)', () => {
        const { lp, fired, elapse } = setup()
        lp.down(1, 100, 200)
        lp.down(2, 300, 200)
        elapse()
        expect(fired).toEqual([])
    })

    it('works again after a pinch ends', () => {
        const { lp, fired, elapse } = setup()
        lp.down(1, 0, 0)
        lp.down(2, 50, 0)
        lp.up(1)
        lp.up(2)
        lp.down(3, 10, 10)
        elapse()
        expect(fired).toEqual([{ x: 10, y: 10 }])
    })
})
