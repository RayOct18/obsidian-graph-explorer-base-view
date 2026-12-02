/**
 * Geometry for group outlines: a convex hull around the members' shapes,
 * drawn with rounded corners.
 */

export interface Pt {
    x: number
    y: number
}

/** What a member occupies on the graph: a dot (circle) or a title box (rectangle) */
export type MemberShape =
    | { kind: 'circle'; x: number; y: number; r: number }
    | { kind: 'rect'; x: number; y: number; w: number; h: number }

const CIRCLE_SAMPLES = 12

/** Points around each shape, grown by `padding`. */
export function shapePoints(shapes: MemberShape[], padding: number): Pt[] {
    const points: Pt[] = []
    for (const s of shapes) {
        if (s.kind === 'circle') {
            const r = s.r + padding
            for (let i = 0; i < CIRCLE_SAMPLES; i++) {
                const a = (i / CIRCLE_SAMPLES) * Math.PI * 2
                points.push({ x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r })
            }
        } else {
            const hw = s.w / 2 + padding
            const hh = s.h / 2 + padding
            points.push(
                { x: s.x - hw, y: s.y - hh },
                { x: s.x + hw, y: s.y - hh },
                { x: s.x + hw, y: s.y + hh },
                { x: s.x - hw, y: s.y + hh }
            )
        }
    }
    return points
}

function cross(o: Pt, a: Pt, b: Pt): number {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

/** Convex hull (monotone chain), counter-clockwise in screen terms, no repeated end point. */
export function convexHull(points: Pt[]): Pt[] {
    const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
    const unique: Pt[] = []
    for (const p of sorted) {
        const last = unique[unique.length - 1]
        if (!last || last.x !== p.x || last.y !== p.y) unique.push(p)
    }
    if (unique.length <= 2) return unique
    const lower: Pt[] = []
    for (const p of unique) {
        while (
            lower.length >= 2 &&
            cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0
        ) {
            lower.pop()
        }
        lower.push(p)
    }
    const upper: Pt[] = []
    for (let i = unique.length - 1; i >= 0; i--) {
        const p = unique[i]!
        while (
            upper.length >= 2 &&
            cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0
        ) {
            upper.pop()
        }
        upper.push(p)
    }
    lower.pop()
    upper.pop()
    return [...lower, ...upper]
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]!
        const b = poly[j]!
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
            inside = !inside
        }
    }
    return inside
}

/** Shortest distance from a point to the polygon's outline (inside or outside). */
export function distanceToOutline(p: Pt, poly: Pt[]): number {
    let best = Infinity
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[j]!
        const b = poly[i]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        const len2 = dx * dx + dy * dy
        const t =
            len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
        best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)))
    }
    return best
}

/** Top-center of the hull, where the label sits. */
export function labelAnchor(poly: Pt[]): Pt | null {
    if (poly.length === 0) return null
    let minY = Infinity
    let minX = Infinity
    let maxX = -Infinity
    for (const p of poly) {
        minY = Math.min(minY, p.y)
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
    }
    return { x: (minX + maxX) / 2, y: minY }
}

/** Traces the hull with rounded corners (radius in graph units) into `ctx`'s current path. */
export function traceRoundedHull(
    ctx: Pick<CanvasRenderingContext2D, 'moveTo' | 'arcTo' | 'closePath'>,
    poly: Pt[],
    radius: number
): void {
    const n = poly.length
    if (n < 3) return
    const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    const start = mid(poly[n - 1]!, poly[0]!)
    ctx.moveTo(start.x, start.y)
    for (let i = 0; i < n; i++) {
        const corner = poly[i]!
        const next = poly[(i + 1) % n]!
        const m = mid(corner, next)
        ctx.arcTo(corner.x, corner.y, m.x, m.y, radius)
    }
    ctx.closePath()
}

/** Center and radius of the smallest circle around the centroid that holds every point. */
export function boundingCircle(points: Pt[]): { x: number; y: number; r: number } | null {
    if (points.length === 0) return null
    let x = 0
    let y = 0
    for (const p of points) {
        x += p.x
        y += p.y
    }
    x /= points.length
    y /= points.length
    let r = 0
    for (const p of points) r = Math.max(r, Math.hypot(p.x - x, p.y - y))
    return { x, y, r }
}
