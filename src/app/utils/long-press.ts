/** How long a touch must stay down to open the context menu */
export const LONG_PRESS_MS = 500
/** How far the finger may drift before the press counts as a pan or drag instead */
export const LONG_PRESS_SLOP_PX = 10

interface Press {
    pointerId: number
    x: number
    y: number
    timer: number
}

/**
 * Touch long-press for the context menu. iOS fires no `contextmenu` event on a
 * long press, so it is timed here: one finger held still for LONG_PRESS_MS.
 * Moving, lifting early or a second finger (pinch) cancels it.
 */
export class LongPress {
    private press: Press | null = null
    private touches = new Set<number>()

    constructor(
        private readonly onLongPress: (x: number, y: number) => void,
        private readonly timers: {
            set: (fn: () => void, ms: number) => number
            clear: (t: number) => void
        } = { set: (fn, ms) => window.setTimeout(fn, ms), clear: (t) => window.clearTimeout(t) }
    ) {}

    down(pointerId: number, x: number, y: number): void {
        this.touches.add(pointerId)
        this.cancel()
        if (this.touches.size > 1) return
        const timer = this.timers.set(() => {
            this.press = null
            this.onLongPress(x, y)
        }, LONG_PRESS_MS)
        this.press = { pointerId, x, y, timer }
    }

    move(pointerId: number, x: number, y: number): void {
        const press = this.press
        if (!press || press.pointerId !== pointerId) return
        if (Math.hypot(x - press.x, y - press.y) > LONG_PRESS_SLOP_PX) this.cancel()
    }

    up(pointerId: number): void {
        this.touches.delete(pointerId)
        if (this.press?.pointerId === pointerId) this.cancel()
    }

    cancel(): void {
        if (this.press) this.timers.clear(this.press.timer)
        this.press = null
    }
}
