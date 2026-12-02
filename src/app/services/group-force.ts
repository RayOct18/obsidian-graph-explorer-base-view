import type { AvoidNode } from './card-avoid-force'

export interface ForceGroup {
    ids: Set<string>
    /** Saved center (after a group drag); members are pulled here instead of to their centroid */
    center?: { x: number; y: number }
}

export interface GroupForce {
    (alpha: number): void
    initialize(nodes: AvoidNode[]): void
}

/** Pull toward the group center per tick at strength 1 (d3's forceX default is 0.1) */
const COHESION = 0.1
/** Share of a non-member's depth inside a group removed per tick, before alpha */
const SEPARATION = 0.3
/** Group circle radius as a multiple of the members' RMS distance from their centroid */
const SPREAD_RADIUS = 1.2
/** Room added around the group circle, in graph units */
export const GROUP_FORCE_PADDING = 40

/**
 * d3 force for groups. Members are pulled toward the group's saved center or
 * their own centroid; notes outside the group are pushed out of its circle (sized by
 * the members' spread, so a few far members don't make it huge);
 * groups that share no member push each other apart. Everything changes
 * velocity (scaled by alpha), so the layout settles instead of jumping.
 * Pinned nodes (fx/fy set) do not move.
 */
export function createGroupForce(
    getGroups: () => ForceGroup[],
    getStrength: () => number
): GroupForce {
    let nodes: AvoidNode[] = []

    const isPinned = (n: AvoidNode): boolean => n.fx != null && n.fy != null
    const placed = (n: AvoidNode | undefined): n is AvoidNode & { x: number; y: number } =>
        n?.x != null && n.y != null

    const tick = (alpha: number): void => {
        const strength = getStrength()
        const groups = getGroups()
        if (strength <= 0 || groups.length === 0) return
        const byId = new Map(nodes.map((n) => [n.id, n]))

        const circles: {
            ids: Set<string>
            x: number
            y: number
            r: number
            members: AvoidNode[]
        }[] = []

        for (const group of groups) {
            const members = [...group.ids].map((id) => byId.get(id)).filter(placed)
            if (members.length === 0) continue
            let cx = 0
            let cy = 0
            for (const m of members) {
                cx += m.x
                cy += m.y
            }
            cx /= members.length
            cy /= members.length
            // Spread (RMS distance), not the farthest member: one member linked from
            // far away made the circle cover the whole graph, and the pushes it
            // caused blew the layout up to ten times its size
            let spread = 0
            for (const m of members) spread += (m.x - cx) ** 2 + (m.y - cy) ** 2
            const r = Math.sqrt(spread / members.length) * SPREAD_RADIUS + GROUP_FORCE_PADDING

            const target = group.center ?? { x: cx, y: cy }
            const pull = COHESION * strength * alpha
            for (const m of members) {
                if (isPinned(m)) continue
                m.vx = (m.vx ?? 0) + (target.x - m.x) * pull
                m.vy = (m.vy ?? 0) + (target.y - m.y) * pull
            }

            const push = SEPARATION * strength * alpha
            for (const other of nodes) {
                if (group.ids.has(other.id) || isPinned(other) || !placed(other)) continue
                const dx = other.x - cx
                const dy = other.y - cy
                const d = Math.hypot(dx, dy)
                if (d >= r) continue
                // A node exactly at the center leaves to the right
                const ux = d > 0 ? dx / d : 1
                const uy = d > 0 ? dy / d : 0
                other.vx = (other.vx ?? 0) + ux * (r - d) * push
                other.vy = (other.vy ?? 0) + uy * (r - d) * push
            }

            circles.push({ ids: group.ids, x: cx, y: cy, r, members })
        }

        // Groups that share no member keep apart; nested or overlapping groups are left alone
        const push = SEPARATION * strength * alpha
        for (let i = 0; i < circles.length; i++) {
            for (let j = i + 1; j < circles.length; j++) {
                const a = circles[i]!
                const b = circles[j]!
                if ([...a.ids].some((id) => b.ids.has(id))) continue
                const dx = b.x - a.x
                const dy = b.y - a.y
                const d = Math.hypot(dx, dy)
                const overlap = a.r + b.r - d
                if (overlap <= 0) continue
                const ux = d > 0 ? dx / d : 1
                const uy = d > 0 ? dy / d : 0
                const step = (overlap / 2) * push
                for (const m of a.members) {
                    if (isPinned(m)) continue
                    m.vx = (m.vx ?? 0) - ux * step
                    m.vy = (m.vy ?? 0) - uy * step
                }
                for (const m of b.members) {
                    if (isPinned(m)) continue
                    m.vx = (m.vx ?? 0) + ux * step
                    m.vy = (m.vy ?? 0) + uy * step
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
