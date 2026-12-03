import type { CardSize } from '../utils/expanded-cards'

/** The node fields the force reads and writes (d3 simulation node shape). */
export interface AvoidNode {
    id: string
    x?: number
    y?: number
    vx?: number
    vy?: number
    fx?: number | null
    fy?: number | null
}

export interface CardAvoidForce {
    (alpha: number): void
    initialize(nodes: AvoidNode[]): void
}

/** Share of the overlap removed per tick; collision forces in d3 are not scaled by alpha */
const STRENGTH = 0.6

/**
 * d3 force keeping nodes out of expanded cards. Each card is a rectangle
 * (size in graph units, centered on its node, plus `padding`). A node inside
 * a card is pushed out along the shorter way; two overlapping cards push each
 * other apart. Pinned nodes (fx/fy set) do not move; the other side takes the
 * whole push instead.
 */
export function createCardAvoidForce(
    getCardSize: (id: string) => CardSize | null,
    padding = 16
): CardAvoidForce {
    let nodes: AvoidNode[] = []

    const isPinned = (n: AvoidNode): boolean => n.fx != null && n.fy != null

    const push = (n: AvoidNode, dx: number, dy: number): void => {
        n.vx = (n.vx ?? 0) + dx
        n.vy = (n.vy ?? 0) + dy
    }

    const tick = (): void => {
        // Sizes are read once per tick: title mode makes every node a box, and
        // comparing all pairs with a lookup each froze the graph at ~2000 notes
        const placed: { n: AvoidNode; size: CardSize | null; index: number }[] = []
        let maxHalfW = 0
        let maxHalfH = 0
        for (const n of nodes) {
            if (n.x == null || n.y == null) continue
            const size = getCardSize(n.id)
            if (size) {
                maxHalfW = Math.max(maxHalfW, size.w / 2)
                maxHalfH = Math.max(maxHalfH, size.h / 2)
            }
            placed.push({ n, size, index: placed.length })
        }
        if (maxHalfW === 0 && maxHalfH === 0) return

        // Two shapes can only overlap within one cell of each other
        const cellW = maxHalfW * 2 + padding
        const cellH = maxHalfH * 2 + padding
        const grid = new Map<string, (typeof placed)[number][]>()
        const key = (cx: number, cy: number): string => `${cx},${cy}`
        for (const item of placed) {
            const k = key(Math.floor(item.n.x! / cellW), Math.floor(item.n.y! / cellH))
            const bucket = grid.get(k)
            if (bucket) bucket.push(item)
            else grid.set(k, [item])
        }

        for (const a of placed) {
            const size = a.size
            if (!size) continue
            const card = a.n
            const cx = card.x!
            const cy = card.y!
            const gx = Math.floor(cx / cellW)
            const gy = Math.floor(cy / cellH)
            for (let i = -1; i <= 1; i++) {
                for (let j = -1; j <= 1; j++) {
                    for (const b of grid.get(key(gx + i, gy + j)) ?? []) {
                        const otherSize = b.size
                        // Each card pair once
                        if (b === a || (otherSize && b.index < a.index)) continue
                        const other = b.n
                        // Half extents of the combined rectangle (a card vs. a card, or a card vs. a point)
                        const hw = size.w / 2 + padding + (otherSize ? otherSize.w / 2 : 0)
                        const hh = size.h / 2 + padding + (otherSize ? otherSize.h / 2 : 0)
                        const dx = other.x! - cx
                        const dy = other.y! - cy
                        const overlapX = hw - Math.abs(dx)
                        const overlapY = hh - Math.abs(dy)
                        if (overlapX <= 0 || overlapY <= 0) continue

                        // Shorter way out; a node exactly at the center leaves to the right
                        let px = 0
                        let py = 0
                        if (overlapX < overlapY) px = (dx >= 0 ? 1 : -1) * overlapX * STRENGTH
                        else py = (dy >= 0 ? 1 : -1) * overlapY * STRENGTH

                        const otherPinned = isPinned(other)
                        const cardPinned = isPinned(card)
                        if (otherPinned && cardPinned) continue
                        if (otherSize) {
                            if (!otherPinned) push(other, px, py)
                            if (!cardPinned) push(card, -px, -py)
                        } else if (!otherPinned) {
                            push(other, px, py)
                        } else {
                            push(card, -px, -py)
                        }
                    }
                }
            }
        }
    }

    return Object.assign(tick, {
        initialize: (next: AvoidNode[]): void => {
            nodes = next
        }
    })
}
