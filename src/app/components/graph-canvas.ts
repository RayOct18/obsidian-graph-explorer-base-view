import { Component, Platform } from 'obsidian'
import { isMacContextClick } from '../utils/context-click'
import { LongPress } from '../utils/long-press'
import { DEFAULT_SETTINGS } from '../types/plugin-settings.intf'
import ForceGraph from 'force-graph'
import { isPropertyId } from '../utils/bases-values'
import type {
    GraphData,
    GraphNode,
    GraphLink,
    ConfidenceLevel,
    WikiRole,
    MaturityLevel
} from '../types/graph-types'
import {
    clampNodeSpacing,
    DISPLAY_SCALE_DEFAULT,
    LINK_PULL_DEFAULT,
    linkPullMultiplier
} from '../types/graph-types'
import { assignValueColors, hexToRgba, type ValueColorEntry } from '../utils/value-colors'
import { carryOverPositions } from '../utils/layout-carry-over'
import { refreshInPlace } from '../utils/graph-refresh'
import type { CameraState } from '../utils/view-state'
import type { CardSize, ExpandedCards } from '../utils/expanded-cards'
import { createCardAvoidForce } from '../services/card-avoid-force'
import { createGroupForce, type ForceGroup } from '../services/group-force'
import { topFolder } from '../utils/top-folder'
import { placeLabels, type LabelBox } from '../utils/label-layout'
import { createGravityForce } from '../services/gravity-force'
import { createCollideForce } from '../services/collide-force'
import type { CanvasGroup } from '../utils/canvas-groups'
import {
    convexHull,
    distanceToOutline,
    labelAnchor,
    shapePoints,
    traceRoundedHull,
    type MemberShape,
    type Pt
} from '../utils/group-hull'
import {
    layoutTitleBox,
    titleBoxMetrics,
    type NodeDisplay,
    type TitleBoxLayout
} from '../utils/title-box'

/** The ring property's color: distinct from selection (violet), focus (amber), batch (blue) and explored (green) */
export const RING_COLOR = 'rgba(236, 72, 153, 0.95)'

export interface GraphCanvasCallbacks {
    onNodeClick: (node: GraphNode) => void
    onNodeDoubleClick: (node: GraphNode) => void
    onBackgroundClick: () => void
    onNodeRightClick: (node: GraphNode, event: MouseEvent) => void
    /** Right-click on empty canvas; position is in graph coordinates */
    onBackgroundRightClick?: (event: MouseEvent, position: { x: number; y: number }) => void
    onBatchSelectionChange: (selectedIds: Set<string>) => void
    onNodeDragEnd: (nodeId: string, x: number, y: number) => void
    /** Pointer entered (node) or left (null) a node; event is the latest pointer event */
    onNodeHover?: (node: GraphNode | null, event: MouseEvent | null) => void
    /** Zoom or pan finished (after the first-load camera has been applied) */
    onCameraChange?: (camera: CameraState) => void
    /** After every rendered frame (used to keep card overlays on their nodes) */
    onFrame?: () => void
    /**
     * A group was dragged by its label: `center` is where its members are now
     * pulled to, `pinned` the new positions of members that were pinned before
     */
    onGroupDragEnd?: (
        groupId: string,
        center: { x: number; y: number },
        pinned: Record<string, { x: number; y: number }>
    ) => void
}

/** Group outline and label as last drawn, for hit testing (graph units) */
interface DrawnGroup {
    group: CanvasGroup
    label: { left: number; top: number; right: number; bottom: number }
    /** Hull points (graph units), for grabbing the group by its outline */
    hull: Pt[]
}

interface GroupDrag {
    groupId: string
    start: Pt
    /** Member positions when the drag started, and whether each was pinned */
    members: Map<string, { x: number; y: number; pinned: boolean }>
    /** Where the members were pulled to when the drag started */
    origin: Pt
    moved: boolean
}

/** Room between a member's shape and the group outline, in graph units */
const GROUP_PADDING = 28
/** Group label text size in screen px at 100% text scale */
const GROUP_LABEL_PX = 13
/** How close to a group outline (screen px) the pointer grabs the group */
const OUTLINE_GRAB_PX = 8
/** Smallest dot radius on screen, so the structure stays visible when zoomed out */
const MIN_DOT_PX = 3
/** Pull toward the origin that keeps separate clusters from drifting apart */
const GRAVITY = 0.02
/** Link width on screen; links of the hovered / selected node are wider */
const LINK_PX = 1
const LINK_HIGHLIGHT_PX = 2.2

/** A link end before (id) or after (node object) force-graph resolves it */
function endpointId(end: unknown): string {
    if (typeof end === 'string') return end
    if (typeof end === 'object' && end !== null) {
        const id = (end as { id?: unknown }).id
        return typeof id === 'string' ? id : ''
    }
    return ''
}

/**
 * Minimal d3-force shapes for the three forces we configure. force-graph's
 * `d3Force()` returns `ForceFn<N> | undefined`, whose body is `[key: string]: any`,
 * so accessing `.strength` / `.distance` / `.distanceMax` would re-introduce
 * unsafe-any. Narrowing to these local interfaces at the call site keeps the
 * type system honest without pulling in `@types/d3-force`.
 */
interface ChargeForce {
    strength(value: (node: GraphNode) => number): ChargeForce
    distanceMax(value: number): ChargeForce
}
interface LinkForce {
    distance(value: (link: GraphLink) => number): LinkForce
    strength(value: (link: GraphLink) => number): LinkForce
}
interface CenterForce {
    strength(value: number): CenterForce
}

/**
 * Wraps force-graph Canvas renderer with custom node painting, shapes,
 * property-driven visualization, keyboard navigation, and batch selection.
 */
export class GraphCanvas extends Component {
    private graph: ForceGraph<GraphNode, GraphLink> | null = null
    private canvasContainerEl: HTMLElement
    private resizeObserver: ResizeObserver | null = null
    private hoveredNode: GraphNode | null = null
    private selectedNodeId: string | null = null
    private focusedNodeId: string | null = null
    private adjacencyMap: Map<string, Set<string>> = new Map()
    /** Labels collected while painting nodes, drawn after them in `paintLabels` */
    private pendingLabels: (LabelBox & { text: string; font: string; alpha: number })[] = []
    private nodeMap: Map<string, GraphNode> = new Map()
    private nodeList: GraphNode[] = []
    private callbacks: GraphCanvasCallbacks
    private isDark = false
    private searchMatchIds: Set<string> = new Set()
    private batchSelectedIds: Set<string> = new Set()
    private zoomTimer: number | null = null
    // Node under the last click, for the native dblclick (event.timeStamp clock)
    private lastClickTime = 0
    private lastClickNodeId: string | null = null

    // Fade transition state
    private nodeAlphas: Map<string, number> = new Map()
    private lastFrameTimeMs = 0
    private static readonly FADE_SPEED = 7 // exponential convergence rate

    // Topology fingerprint of the last setData() call. Used to detect
    // property-only updates (Obsidian indexing storm, frontmatter edits) so we
    // can skip the alpha reset + force-simulation reheat that would otherwise
    // cause visible flicker on every metadata change.
    private lastTopologyKey: string | null = null

    // Group drag state (Shift+drag moves neighbors)
    private shiftHeld = false
    private lastPointerEvent: MouseEvent | null = null
    private dragNeighborOffsets: Map<string, { dx: number; dy: number }> | null = null

    // Visualization config
    private colorByProperty = 'explored'
    private sizeByProperty = 'connections'
    private ringProperty: string | null = null
    private labelProperty: string | null = null
    private nodeSpacing = DEFAULT_SETTINGS.nodeSpacing
    private linkPull = LINK_PULL_DEFAULT
    private nodeScale = DISPLAY_SCALE_DEFAULT
    private textScale = DISPLAY_SCALE_DEFAULT
    private nodeDisplay: NodeDisplay = 'dot'
    private titleBoxes: Map<string, { key: string; layout: TitleBoxLayout }> = new Map()
    /** Notes drawn as title boxes this frame; the rest are dots (title mode only) */
    private shownTitles = new Set<string>()
    private measureCtx: CanvasRenderingContext2D | null = null
    private initialZoomDone = false
    /** Camera to restore on first load instead of zoom-to-fit */
    private initialCamera: CameraState | null = null
    /** False until the first-load camera is applied, so that default view is not saved */
    private cameraReady = false
    /** Expanded cards, sized in graph units; other nodes are kept out of them */
    private cardSizes: ExpandedCards = {}
    private propertyColorMap: Map<string, string> = new Map()
    private groups: CanvasGroup[] = []
    private groupMembers: Map<string, Set<string>> = new Map()
    private showGroups = true
    private groupStrength = 1
    private drawnGroups: DrawnGroup[] = []
    /** Group clicked by its label; notes outside it are faded */
    private focusedGroupId: string | null = null
    private groupDrag: GroupDrag | null = null
    /** Shift+drag rectangle on empty canvas (graph units) */
    private marquee: { start: Pt; end: Pt } | null = null
    /**
     * A group label or marquee gesture started; force-graph reports its release
     * as a background click one frame later, which must not clear the selection or focus
     */
    private suppressBackgroundClick = false
    /** Notes reviewed within Note Review's interval, and notes marked done; both get a check badge */
    private reviewedIds: ReadonlySet<string> = new Set()
    private doneIds: ReadonlySet<string> = new Set()
    /** When a touch long-press last opened the menu (event.timeStamp clock) */
    private longPressAt: number | null = null
    /** The lift that ends a long press is not a click; clicks before this time are dropped */
    private ignoreClicksUntil = 0
    /** Colors per value of the "color by" property, with counts (for the legend) */
    private valueColorEntries: ValueColorEntry[] = []
    private sizeMin = 0
    private sizeMax = 1

    constructor(containerEl: HTMLElement, callbacks: GraphCanvasCallbacks) {
        super()
        this.callbacks = callbacks
        this.canvasContainerEl = containerEl.createDiv({ cls: 'gr-canvas-container' })
    }

    override onload(): void {
        this.initGraph()
        this.setupGroupGestures()
        this.setupResizeObserver()
        this.registerDomEvent(activeDocument, 'keydown', (e) => {
            if (e.key === 'Shift') this.shiftHeld = true
        })
        this.registerDomEvent(activeDocument, 'keyup', (e) => {
            if (e.key === 'Shift') this.shiftHeld = false
        })
        this.registerDomEvent(this.canvasContainerEl, 'mousemove', (e) => {
            this.lastPointerEvent = e
        })
        this.registerDomEvent(this.canvasContainerEl, 'dblclick', (e) => this.handleDoubleClick(e))
    }

    /** Latest pointer event over the canvas, used to position hover previews */
    getLastPointerEvent(): MouseEvent | null {
        return this.lastPointerEvent
    }

    getHoveredNode(): GraphNode | null {
        return this.hoveredNode
    }

    override onunload(): void {
        if (this.zoomTimer) window.clearTimeout(this.zoomTimer)
        this.resizeObserver?.disconnect()
        this.resizeObserver = null
        if (this.graph) {
            this.graph._destructor()
            this.graph = null
        }
        this.canvasContainerEl.empty()
    }

    private initGraph(): void {
        const width = this.canvasContainerEl.clientWidth || 600
        const height = this.canvasContainerEl.clientHeight || 400

        this.graph = new ForceGraph<GraphNode, GraphLink>(this.canvasContainerEl)
            .width(width)
            .height(height)
            .backgroundColor('transparent')
            .nodeId('id')
            .linkSource('source')
            .linkTarget('target')
            .cooldownTicks(100)
            .warmupTicks(50)
            .d3AlphaDecay(0.02)
            .autoPauseRedraw(false)
            .minZoom(0.01)
            .maxZoom(20)
            .enableNodeDrag(true)
            .nodeLabel(() => '')
            .nodeCanvasObjectMode(() => 'replace')
            .nodeCanvasObject(
                (node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) =>
                    this.paintNode(node, ctx, globalScale)
            )
            .nodePointerAreaPaint((node: GraphNode, color: string, ctx: CanvasRenderingContext2D) =>
                this.paintNodePointerArea(node, color, ctx)
            )
            .linkCanvasObjectMode(() => 'replace')
            .linkCanvasObject(
                (link: GraphLink, ctx: CanvasRenderingContext2D, globalScale: number) =>
                    this.paintLink(link, ctx, globalScale)
            )
            .onNodeClick((node: GraphNode, event: MouseEvent) => this.handleNodeClick(node, event))
            .onNodeHover((node: GraphNode | null) => this.handleNodeHover(node))
            .onZoomEnd(() => this.emitCameraChange())
            .onRenderFramePre((ctx: CanvasRenderingContext2D, globalScale: number) => {
                this.pendingLabels = []
                this.shownTitles =
                    this.nodeDisplay === 'title' ? this.placeTitles(globalScale) : new Set()
                this.paintGroups(ctx, globalScale)
            })
            .onRenderFramePost((ctx: CanvasRenderingContext2D, globalScale: number) => {
                this.paintLabels(ctx, globalScale)
                this.callbacks.onFrame?.()
            })
            .onBackgroundClick((event: MouseEvent) => {
                if (isMacContextClick(event, Platform.isMacOS) || this.consumeLongPressLift())
                    return
                // The node may have moved away between the two clicks of a
                // double-click; that second click must not deselect it
                if (this.suppressBackgroundClick) {
                    this.suppressBackgroundClick = false
                    return
                }
                if (event.detail <= 1 && !this.isSecondClick(event)) {
                    this.focusedGroupId = null
                    this.callbacks.onBackgroundClick()
                }
            })
            .onNodeDrag((node: GraphNode) => {
                if (!this.shiftHeld) {
                    this.dragNeighborOffsets = null
                    return
                }
                if (node.x == null || node.y == null) return

                // First drag tick with shift — capture neighbor offsets
                if (!this.dragNeighborOffsets) {
                    this.dragNeighborOffsets = new Map()
                    const neighbors = this.adjacencyMap.get(node.id)
                    if (neighbors) {
                        for (const neighborId of neighbors) {
                            const neighbor = this.nodeMap.get(neighborId)
                            if (neighbor?.x != null && neighbor?.y != null) {
                                this.dragNeighborOffsets.set(neighborId, {
                                    dx: neighbor.x - node.x,
                                    dy: neighbor.y - node.y
                                })
                            }
                        }
                    }
                }

                // Move neighbors with the dragged node
                for (const [neighborId, offset] of this.dragNeighborOffsets) {
                    const neighbor = this.nodeMap.get(neighborId)
                    if (neighbor) {
                        neighbor.fx = node.x + offset.dx
                        neighbor.fy = node.y + offset.dy
                    }
                }
            })
            .onNodeDragEnd((node: GraphNode) => {
                // Handle group-dragged neighbors
                if (this.dragNeighborOffsets) {
                    for (const [neighborId] of this.dragNeighborOffsets) {
                        const neighbor = this.nodeMap.get(neighborId)
                        if (!neighbor) continue

                        if (this.savedPositions.has(neighborId)) {
                            // Was previously pinned — update saved position
                            if (neighbor.fx != null && neighbor.fy != null) {
                                this.callbacks.onNodeDragEnd(neighborId, neighbor.fx, neighbor.fy)
                            }
                        } else {
                            // Was not pinned — release to simulation
                            neighbor.fx = undefined
                            neighbor.fy = undefined
                        }
                    }
                    this.dragNeighborOffsets = null
                }

                // Pin the dragged node
                if (node.id && node.x != null && node.y != null) {
                    node.fx = node.x
                    node.fy = node.y
                    this.callbacks.onNodeDragEnd(node.id, node.x, node.y)
                }
            })

        this.applyForceConfig()
    }

    /** Reheats only on a real change: every view config write (camera, selection) re-applies the spacing */
    setNodeSpacing(spacing: number): void {
        const next = clampNodeSpacing(spacing)
        if (next === this.nodeSpacing) return
        this.nodeSpacing = next
        this.applyForceConfig()
        this.graph?.d3ReheatSimulation()
    }

    /** Link pull in percent (100 = tuned default) */
    setLinkPull(pull: number): void {
        if (pull === this.linkPull) return
        this.linkPull = pull
        this.applyForceConfig()
        this.graph?.d3ReheatSimulation()
    }

    setNodeScale(scale: number): void {
        const next = Math.max(20, Math.min(300, scale))
        if (next === this.nodeScale) return
        this.nodeScale = next
        // Link lengths include the dot sizes
        this.applyForceConfig()
    }

    setTextScale(scale: number): void {
        const next = Math.max(20, Math.min(300, scale))
        if (next === this.textScale) return
        this.textScale = next
    }

    setNodeDisplay(display: NodeDisplay): void {
        if (display === this.nodeDisplay) return
        // Same layout either way: title boxes are only drawn where there is room
        this.nodeDisplay = display
    }

    /** Dot radius the collide force keeps clear; 0 for cards, which cardAvoid spaces */
    private dotRadius(id: string): number {
        if (this.cardSizes[id]) return 0
        const node = this.nodeMap.get(id)
        return node ? this.getNodeSize(node) : 0
    }

    private applyForceConfig(): void {
        if (!this.graph) return
        // Long-range repulsion with short, strong links: simulation runs on Ray's
        // vault found this separates linked clusters best (a shorter range or a
        // weaker charge lets unrelated notes mix in)
        const charge = this.graph.d3Force('charge') as ChargeForce | undefined
        charge
            ?.strength((n: GraphNode) =>
                // Unlinked notes push less, so they don't spread into a wide ring
                this.adjacencyMap.get(n.id)?.size ? -this.nodeSpacing : -this.nodeSpacing * 0.3
            )
            .distanceMax(this.nodeSpacing * 8)
        const link = this.graph.d3Force('link') as LinkForce | undefined
        const pull = linkPullMultiplier(this.linkPull)
        const gap = this.nodeSpacing * 0.15
        // Measured edge to edge: a link shorter than the two dots makes collide and
        // link fight, which pushed a big hub's cluster far off the graph
        const reach = (id: string): number => this.dotRadius(id) || gap / 2
        link?.distance(
            (l: GraphLink) => gap + reach(endpointId(l.source)) + reach(endpointId(l.target))
        ).strength((l: GraphLink) => {
            // d3's default strength (1 / smaller degree), scaled by the link pull
            const s = this.adjacencyMap.get(endpointId(l.source))?.size ?? 1
            const t = this.adjacencyMap.get(endpointId(l.target))?.size ?? 1
            return Math.min(1, pull / Math.max(1, Math.min(s, t)))
        })
        const center = this.graph.d3Force('center') as CenterForce | undefined
        center?.strength(0.03)
        if (!this.graph.d3Force('cardAvoid')) {
            const avoid = createCardAvoidForce((id): CardSize | null => this.cardSizes[id] ?? null)
            this.graph.d3Force(
                'cardAvoid',
                avoid as unknown as Parameters<typeof this.graph.d3Force>[1]
            )
        }
        if (!this.graph.d3Force('collide')) {
            // Cards are kept apart by cardAvoid instead
            const collide = createCollideForce((id) => this.dotRadius(id))
            this.graph.d3Force(
                'collide',
                collide as unknown as Parameters<typeof this.graph.d3Force>[1]
            )
        }
        if (!this.graph.d3Force('gravity')) {
            this.graph.d3Force(
                'gravity',
                createGravityForce(GRAVITY) as unknown as Parameters<typeof this.graph.d3Force>[1]
            )
        }
        if (!this.graph.d3Force('groups')) {
            const groupForce = createGroupForce(
                () => this.getForceGroups(),
                () => (this.showGroups ? this.groupStrength : 0)
            )
            this.graph.d3Force(
                'groups',
                groupForce as unknown as Parameters<typeof this.graph.d3Force>[1]
            )
        }
    }

    // ── Groups ────────────────────────────────────────────────

    /** Sets the groups and their resolved members (group id → note ids). */
    setGroups(groups: CanvasGroup[], members: Map<string, Set<string>>): void {
        const before = this.groupsKey()
        this.groups = groups
        this.groupMembers = members
        if (before !== this.groupsKey()) this.graph?.d3ReheatSimulation()
    }

    setShowGroups(show: boolean): void {
        if (show === this.showGroups) return
        this.showGroups = show
        this.graph?.d3ReheatSimulation()
    }

    /** 0 turns the group forces off; 1 is the default pull */
    setGroupStrength(strength: number): void {
        if (strength === this.groupStrength) return
        this.groupStrength = strength
        this.graph?.d3ReheatSimulation()
    }

    /** Fades every note outside the group; null (or the same group again via toggle) shows all. */
    setFocusedGroup(groupId: string | null): void {
        this.focusedGroupId = groupId
    }

    getFocusedGroupId(): string | null {
        return this.focusedGroupId
    }

    /** Members of the focused group, or null when no (visible, existing) group is focused. */
    private getFocusedGroupMembers(): Set<string> | null {
        if (!this.focusedGroupId || !this.showGroups) return null
        return this.groupMembers.get(this.focusedGroupId) ?? null
    }

    /** Group whose label is at a graph point (topmost first). */
    groupAt(point: Pt): CanvasGroup | null {
        if (!this.showGroups) return null
        for (let i = this.drawnGroups.length - 1; i >= 0; i--) {
            const { group, label } = this.drawnGroups[i]!
            if (
                point.x >= label.left &&
                point.x <= label.right &&
                point.y >= label.top &&
                point.y <= label.bottom
            ) {
                return group
            }
        }
        // Near the outline; the inside stays empty canvas (pan, marquee)
        const reach = OUTLINE_GRAB_PX / this.getZoom()
        for (let i = this.drawnGroups.length - 1; i >= 0; i--) {
            const { group, hull } = this.drawnGroups[i]!
            if (distanceToOutline(point, hull) <= reach) return group
        }
        return null
    }

    /** Zooms so the group's members fill the view. */
    zoomToGroup(groupId: string): void {
        const ids = this.groupMembers.get(groupId)
        if (!ids || ids.size === 0) return
        this.graph?.zoomToFit(400, 80, (node: GraphNode) => ids.has(node.id))
    }

    /** Lets the given notes move freely again (their saved positions are the caller's to drop). */
    unpinNodes(ids: Iterable<string>): void {
        for (const id of ids) {
            this.savedPositions.delete(id)
            const node = this.nodeMap.get(id)
            if (!node) continue
            node.fx = undefined
            node.fy = undefined
        }
        this.graph?.d3ReheatSimulation()
    }

    /** Replaces the batch selection with the given notes. */
    setBatchSelection(ids: Iterable<string>): void {
        for (const id of this.batchSelectedIds) {
            const node = this.nodeMap.get(id)
            if (node) node.batchSelected = false
        }
        this.batchSelectedIds = new Set([...ids].filter((id) => this.nodeMap.has(id)))
        for (const id of this.batchSelectedIds) {
            const node = this.nodeMap.get(id)
            if (node) node.batchSelected = true
        }
        this.callbacks.onBatchSelectionChange(new Set(this.batchSelectedIds))
    }

    private groupsKey(): string {
        return JSON.stringify(
            this.groups.map((g) => [g.id, g.center, [...(this.groupMembers.get(g.id) ?? [])]])
        )
    }

    private getForceGroups(): ForceGroup[] {
        const out: ForceGroup[] = []
        for (const group of this.groups) {
            const ids = this.groupMembers.get(group.id)
            if (!ids || ids.size === 0) continue
            // While a group is dragged its members are held by the pointer
            if (this.groupDrag?.groupId === group.id) continue
            out.push(group.center ? { ids, center: group.center } : { ids })
        }
        return out
    }

    private memberShape(node: GraphNode): MemberShape | null {
        if (node.x == null || node.y == null) return null
        const card = this.cardSizes[node.id]
        if (card) return { kind: 'rect', x: node.x, y: node.y, w: card.w, h: card.h }
        if (this.shownTitles.has(node.id)) {
            const box = this.getTitleBox(node)
            const zoom = this.getZoom()
            return { kind: 'rect', x: node.x, y: node.y, w: box.w / zoom, h: box.h / zoom }
        }
        return { kind: 'circle', x: node.x, y: node.y, r: this.getNodeSize(node) }
    }

    private paintGroups(ctx: CanvasRenderingContext2D, globalScale: number): void {
        this.drawnGroups = []
        if (this.showGroups && this.groups.length > 0) {
            // Bigger groups first, so groups nested in them are drawn (and hit) on top
            const sized = this.groups
                .map((group) => ({
                    group,
                    ids: this.groupMembers.get(group.id) ?? new Set<string>()
                }))
                .filter((g) => g.ids.size > 0)
                .sort((a, b) => b.ids.size - a.ids.size)
            const fontPx = (GROUP_LABEL_PX * this.textScale) / 100
            const font = fontPx / globalScale
            for (const { group, ids } of sized) {
                const shapes: MemberShape[] = []
                for (const id of ids) {
                    const node = this.nodeMap.get(id)
                    const shape = node ? this.memberShape(node) : null
                    if (shape) shapes.push(shape)
                }
                if (shapes.length === 0) continue
                const hull = convexHull(shapePoints(shapes, GROUP_PADDING))
                if (hull.length < 3) continue

                ctx.save()
                const focused = this.getFocusedGroupMembers()
                if (focused && group.id !== this.focusedGroupId) ctx.globalAlpha = 0.3
                ctx.beginPath()
                traceRoundedHull(ctx, hull, GROUP_PADDING)
                ctx.fillStyle = hexToRgba(group.color, this.isDark ? 0.1 : 0.07)
                ctx.fill()
                ctx.strokeStyle = hexToRgba(group.color, 0.75)
                ctx.lineWidth = 1.5 / globalScale
                ctx.stroke()

                const anchor = labelAnchor(hull)
                if (anchor) {
                    ctx.font = `600 ${font}px sans-serif`
                    const text = `${group.name} · ${ids.size}`
                    const padX = font * 0.6
                    const padY = font * 0.35
                    const w = ctx.measureText(text).width + padX * 2
                    const h = font + padY * 2
                    const left = anchor.x - w / 2
                    const top = anchor.y - h / 2
                    ctx.beginPath()
                    ctx.roundRect(left, top, w, h, h / 2)
                    ctx.fillStyle = hexToRgba(group.color, 0.9)
                    ctx.fill()
                    ctx.fillStyle = '#ffffff'
                    ctx.textAlign = 'center'
                    ctx.textBaseline = 'middle'
                    ctx.fillText(text, anchor.x, anchor.y)
                    this.drawnGroups.push({
                        group,
                        label: { left, top, right: left + w, bottom: top + h },
                        hull
                    })
                }
                ctx.restore()
            }
        }

        if (this.marquee) {
            const { start, end } = this.marquee
            ctx.save()
            ctx.strokeStyle = this.isDark ? '#93c5fd' : '#2563eb'
            ctx.fillStyle = this.isDark ? 'rgba(147, 197, 253, 0.08)' : 'rgba(37, 99, 235, 0.06)'
            ctx.lineWidth = 1 / globalScale
            ctx.setLineDash([4 / globalScale, 4 / globalScale])
            const x = Math.min(start.x, end.x)
            const y = Math.min(start.y, end.y)
            const w = Math.abs(end.x - start.x)
            const h = Math.abs(end.y - start.y)
            ctx.fillRect(x, y, w, h)
            ctx.strokeRect(x, y, w, h)
            ctx.restore()
        }
    }

    /**
     * Group label drag and Shift+drag marquee. Listeners run in the capture
     * phase so force-graph does not also pan the canvas.
     */
    private setupGroupGestures(): void {
        const el = this.canvasContainerEl
        const toGraph = (e: MouseEvent): Pt | null => {
            if (!this.graph) return null
            const rect = el.getBoundingClientRect()
            return this.graph.screen2GraphCoords(e.clientX - rect.left, e.clientY - rect.top)
        }

        // force-graph reports right-clicks only for pointerup with button 2, which
        // a Mac trackpad's two-finger click or Ctrl+click does not send
        const openContextMenu = (e: MouseEvent): void => {
            if (this.hoveredNode) {
                this.callbacks.onNodeRightClick(this.hoveredNode, e)
                return
            }
            const point = toGraph(e)
            if (point) this.callbacks.onBackgroundRightClick?.(e, point)
        }
        this.registerDomEvent(el, 'contextmenu', (e) => {
            e.preventDefault()
            // Android also fires contextmenu for the long press handled below
            if (this.longPressAt !== null && e.timeStamp - this.longPressAt < 1000) return
            openContextMenu(e)
        })

        const longPress = new LongPress((x, y) => {
            const event = new MouseEvent('contextmenu', { clientX: x, clientY: y })
            this.longPressAt = event.timeStamp
            openContextMenu(event)
        })
        const isTouch = (e: PointerEvent): boolean => e.pointerType === 'touch'
        this.registerDomEvent(el, 'pointerdown', (e) => {
            if (isTouch(e)) longPress.down(e.pointerId, e.clientX, e.clientY)
        })
        this.registerDomEvent(el, 'pointermove', (e) => {
            if (isTouch(e)) longPress.move(e.pointerId, e.clientX, e.clientY)
        })
        const lift = (e: PointerEvent): void => {
            if (!isTouch(e)) return
            longPress.up(e.pointerId)
            if (this.longPressAt === null) return
            this.longPressAt = null
            this.ignoreClicksUntil = performance.now() + 500
        }
        this.registerDomEvent(el.win, 'pointerup', lift)
        this.registerDomEvent(el.win, 'pointercancel', lift)
        // The finger lifting after a long press would close the menu it opened
        this.registerDomEvent(
            el.win,
            'click',
            (e) => {
                // Taps on the menu itself (outside the canvas) still count
                if (performance.now() >= this.ignoreClicksUntil) return
                if (!(e.target instanceof Node) || !el.contains(e.target)) return
                e.stopImmediatePropagation()
            },
            { capture: true }
        )

        this.registerDomEvent(
            el,
            'mousedown',
            (e) => {
                // A drag (no click reported) leaves the flag set; a new press starts over
                this.suppressBackgroundClick = false
                if (e.button !== 0 || isMacContextClick(e, Platform.isMacOS) || this.hoveredNode)
                    return
                const point = toGraph(e)
                if (!point) return
                const group = this.groupAt(point)
                if (group) {
                    this.startGroupDrag(group, point)
                } else if (e.shiftKey) {
                    this.marquee = { start: point, end: point }
                } else {
                    return
                }
                this.suppressBackgroundClick = true
                e.stopImmediatePropagation()
                e.preventDefault()
            },
            { capture: true }
        )

        // Show that a label or outline can be grabbed
        this.registerDomEvent(el, 'mousemove', (e) => {
            if (this.groupDrag || this.marquee || this.hoveredNode) return
            const point = toGraph(e)
            // Inline on the canvas: force-graph's own cursor class sits there and would win
            const canvas = el.querySelector('canvas')
            if (canvas) canvas.style.cursor = point && this.groupAt(point) ? 'grab' : ''
        })

        this.registerDomEvent(el.win, 'mousemove', (e) => {
            if (!this.groupDrag && !this.marquee) return
            const point = toGraph(e)
            if (!point) return
            if (this.groupDrag) this.moveGroupDrag(point)
            else if (this.marquee) this.marquee.end = point
        })

        this.registerDomEvent(el.win, 'mouseup', (e) => {
            if (e.button !== 0) return
            if (this.groupDrag) this.endGroupDrag()
            else if (this.marquee) this.endMarquee()
        })
    }

    private startGroupDrag(group: CanvasGroup, point: Pt): void {
        const ids = this.groupMembers.get(group.id) ?? new Set<string>()
        const members = new Map<string, { x: number; y: number; pinned: boolean }>()
        let cx = 0
        let cy = 0
        for (const id of ids) {
            const node = this.nodeMap.get(id)
            if (node?.x == null || node.y == null) continue
            members.set(id, { x: node.x, y: node.y, pinned: node.fx != null && node.fy != null })
            cx += node.x
            cy += node.y
        }
        if (members.size === 0) return
        const origin = group.center ?? { x: cx / members.size, y: cy / members.size }
        this.groupDrag = { groupId: group.id, start: point, members, origin, moved: false }
    }

    private moveGroupDrag(point: Pt): void {
        const drag = this.groupDrag
        if (!drag) return
        const dx = point.x - drag.start.x
        const dy = point.y - drag.start.y
        if (!drag.moved && Math.hypot(dx, dy) * this.getZoom() < 3) return
        drag.moved = true
        for (const [id, start] of drag.members) {
            const node = this.nodeMap.get(id)
            if (!node) continue
            node.x = node.fx = start.x + dx
            node.y = node.fy = start.y + dy
        }
        this.graph?.d3ReheatSimulation()
    }

    /** Pinned members keep their new place; the others go back to the simulation, pulled to the new center. */
    private endGroupDrag(): void {
        const drag = this.groupDrag
        this.groupDrag = null
        if (!drag) return
        if (!drag.moved) {
            // A click on the label: focus the group, or show everything again
            this.focusedGroupId = this.focusedGroupId === drag.groupId ? null : drag.groupId
            return
        }
        const pinned: Record<string, { x: number; y: number }> = {}
        let dx = 0
        let dy = 0
        for (const [id, start] of drag.members) {
            const node = this.nodeMap.get(id)
            if (!node || node.x == null || node.y == null) continue
            dx = node.x - start.x
            dy = node.y - start.y
            if (start.pinned) {
                pinned[id] = { x: node.x, y: node.y }
            } else {
                node.fx = undefined
                node.fy = undefined
            }
        }
        const center = { x: drag.origin.x + dx, y: drag.origin.y + dy }
        const group = this.groups.find((g) => g.id === drag.groupId)
        if (group) group.center = center
        this.callbacks.onGroupDragEnd?.(drag.groupId, center, pinned)
        this.graph?.d3ReheatSimulation()
    }

    private endMarquee(): void {
        const m = this.marquee
        this.marquee = null
        if (!m) return
        const left = Math.min(m.start.x, m.end.x)
        const right = Math.max(m.start.x, m.end.x)
        const top = Math.min(m.start.y, m.end.y)
        const bottom = Math.max(m.start.y, m.end.y)
        if ((right - left) * this.getZoom() < 4 && (bottom - top) * this.getZoom() < 4) return
        const ids = this.nodeList
            .filter(
                (n) =>
                    n.x != null &&
                    n.y != null &&
                    n.x >= left &&
                    n.x <= right &&
                    n.y >= top &&
                    n.y <= bottom
            )
            .map((n) => n.id)
        this.setBatchSelection(ids)
    }

    // ── Expanded cards ────────────────────────────────────────

    /** Sets the expanded cards; nodes are pushed out of them, so the layout reheats on change. */
    setExpandedCards(cards: ExpandedCards): void {
        const before = JSON.stringify(this.cardSizes)
        this.cardSizes = { ...cards }
        if (before !== JSON.stringify(this.cardSizes)) this.graph?.d3ReheatSimulation()
    }

    getNode(id: string): GraphNode | null {
        return this.nodeMap.get(id) ?? null
    }

    /** Screen point at the bottom center of a node's dot or title box. */
    getNodeBottomOnScreen(id: string): { x: number; y: number } | null {
        const node = this.nodeMap.get(id)
        if (!node || node.x == null || node.y == null || !this.graph) return null
        const below = this.shownTitles.has(id)
            ? this.getTitleBox(node).h / 2 / this.getZoom()
            : this.getNodeSize(node)
        return this.graph.graph2ScreenCoords(node.x, node.y + below)
    }

    toScreen(x: number, y: number): { x: number; y: number } | null {
        return this.graph ? this.graph.graph2ScreenCoords(x, y) : null
    }

    getZoom(): number {
        return this.graph?.zoom() ?? 1
    }

    /** Pins a node at graph coordinates (card header drag) and lets neighbors react. */
    moveNode(id: string, x: number, y: number): void {
        const node = this.nodeMap.get(id)
        if (!node) return
        node.x = x
        node.y = y
        node.fx = x
        node.fy = y
        this.graph?.d3ReheatSimulation()
    }

    private setupResizeObserver(): void {
        this.resizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0]
            if (entry && this.graph) {
                const { width, height } = entry.contentRect
                if (width > 0 && height > 0) {
                    this.graph.width(width).height(height)
                }
            }
        })
        this.resizeObserver.observe(this.canvasContainerEl)
    }

    // ── Data ──────────────────────────────────────────────────

    private savedPositions: Map<string, { x: number; y: number }> = new Map()

    setSavedPositions(positions: Record<string, { x: number; y: number }>): void {
        this.savedPositions.clear()
        for (const [id, pos] of Object.entries(positions)) {
            this.savedPositions.set(id, pos)
        }
    }

    setData(data: GraphData): void {
        if (!this.graph) return

        // Apply saved positions to nodes (pin them with fx/fy)
        for (const node of data.nodes) {
            const saved = this.savedPositions.get(node.id)
            if (saved) {
                node.x = saved.x
                node.y = saved.y
                node.fx = saved.x
                node.fy = saved.y
            }
        }
        // Rebuilt node objects keep their current layout; new ones start beside a neighbor
        carryOverPositions(data, this.nodeMap)

        // Build adjacency map
        this.adjacencyMap.clear()
        const linkPairs: string[] = []
        for (const link of data.links) {
            const rawSource = link.source as string | GraphNode
            const rawTarget = link.target as string | GraphNode
            const sourceId =
                typeof rawSource === 'object' ? (rawSource.id ?? '') : String(rawSource)
            const targetId =
                typeof rawTarget === 'object' ? (rawTarget.id ?? '') : String(rawTarget)
            if (!this.adjacencyMap.has(sourceId)) this.adjacencyMap.set(sourceId, new Set())
            if (!this.adjacencyMap.has(targetId)) this.adjacencyMap.set(targetId, new Set())
            this.adjacencyMap.get(sourceId)!.add(targetId)
            this.adjacencyMap.get(targetId)!.add(sourceId)
            // Normalize so (a,b) and (b,a) hash to the same pair.
            linkPairs.push(
                sourceId < targetId ? `${sourceId}\t${targetId}` : `${targetId}\t${sourceId}`
            )
        }

        // Topology fingerprint: sorted node IDs + sorted unique link pairs.
        // Identical across calls iff the structure of the graph is unchanged
        // (only properties — colors, sizes, frontmatter — differ).
        const nodeKey = [...data.nodes]
            .map((n) => n.id)
            .sort()
            .join('\n')
        const linkKey = [...new Set(linkPairs)].sort().join('\n')
        const topologyKey = `${nodeKey}␟${linkKey}`
        const topologyUnchanged = this.lastTopologyKey === topologyKey
        this.lastTopologyKey = topologyKey

        // Reset fade state only when topology actually changed. Otherwise the
        // alphas keyed by node ID stay valid and we avoid the visible flash
        // that would otherwise fire on every property-only update (e.g. during
        // Obsidian's indexing storms).
        if (!topologyUnchanged) {
            this.nodeAlphas.clear()
        }

        // Same notes and links: update the objects the simulation holds instead
        // of handing force-graph new data, which would restart the layout at
        // full heat (alpha 1 plus warmup ticks) after every config write
        if (topologyUnchanged && this.graph.graphData().nodes.length > 0) {
            const current = this.graph.graphData()
            refreshInPlace(current, data, this.savedPositions)
            this.rebuildPropertyColorMap(this.nodeList)
            this.rebuildSizeRange(this.nodeList)
            this.applyForceConfig()
            return
        }

        // Build node lookup
        this.nodeMap.clear()
        for (const node of data.nodes) {
            this.nodeMap.set(node.id, node)
        }
        this.nodeList = [...data.nodes]

        // Build color/size maps for current property
        this.rebuildPropertyColorMap(data.nodes)
        this.rebuildSizeRange(data.nodes)

        this.graph.graphData(data)

        // Apply force config after data load. Only reheat the simulation when
        // topology changed — reheating on every property tick is what makes
        // the canvas flicker during indexing.
        this.applyForceConfig()
        if (!topologyUnchanged) {
            this.graph.d3ReheatSimulation()
        }

        // Only zoom to fit on first load — subsequent updates preserve user's zoom
        if (!this.initialZoomDone) {
            this.initialZoomDone = true
            if (this.zoomTimer) window.clearTimeout(this.zoomTimer)
            this.zoomTimer = window.setTimeout(() => {
                const camera = this.initialCamera
                if (camera) {
                    this.graph?.zoom(camera.k, 0)
                    this.graph?.centerAt(camera.x, camera.y, 0)
                } else {
                    this.graph?.zoomToFit(400, 40)
                }
                this.cameraReady = true
            }, 800)
        }
    }

    /** Sets the camera restored on first load (null = zoom to fit). */
    setInitialCamera(camera: CameraState | null): void {
        this.initialCamera = camera
    }

    private emitCameraChange(): void {
        if (!this.graph || !this.cameraReady) return
        const center = this.graph.centerAt()
        this.callbacks.onCameraChange?.({ k: this.graph.zoom(), x: center.x, y: center.y })
    }

    // ── Selection ─────────────────────────────────────────────

    setSelectedNode(nodeId: string | null): void {
        this.selectedNodeId = nodeId
    }

    setSearchHighlight(matchIds: Set<string>): void {
        this.searchMatchIds = matchIds
    }

    getBatchSelectedIds(): Set<string> {
        return new Set(this.batchSelectedIds)
    }

    toggleBatchSelect(nodeId: string): void {
        if (this.batchSelectedIds.has(nodeId)) {
            this.batchSelectedIds.delete(nodeId)
        } else {
            this.batchSelectedIds.add(nodeId)
        }
        // Update node state
        const node = this.nodeMap.get(nodeId)
        if (node) node.batchSelected = this.batchSelectedIds.has(nodeId)
        this.callbacks.onBatchSelectionChange(new Set(this.batchSelectedIds))
    }

    clearBatchSelection(): void {
        for (const id of this.batchSelectedIds) {
            const node = this.nodeMap.get(id)
            if (node) node.batchSelected = false
        }
        this.batchSelectedIds.clear()
        this.callbacks.onBatchSelectionChange(new Set())
    }

    // ── Visualization config ──────────────────────────────────

    setColorBy(property: string): void {
        if (this.colorByProperty === property) return
        this.colorByProperty = property
        this.rebuildPropertyColorMap(this.nodeList)
    }

    /** Each value of the "color by" property with its color and note count (generic properties only) */
    getValueColorEntries(): ValueColorEntry[] {
        return this.valueColorEntries
    }

    setSizeBy(property: string): void {
        if (this.sizeByProperty === property) return
        this.sizeByProperty = property
        this.rebuildSizeRange(this.nodeList)
    }

    /** Ring notes whose value of this Base property is truthy; null for no ring */
    setRingBy(property: string | null): void {
        this.ringProperty = property
    }

    /** Put this property's value before each note's name in labels and title boxes; null for none */
    setLabelPrefix(property: string | null): void {
        this.labelProperty = property
    }

    /** The note's name as labels and title boxes show it: the label prefix value, if any, then the name */
    private getDisplayName(node: GraphNode): string {
        if (!this.labelProperty || node.external || node.frontier) return node.name
        const prefix = isPropertyId(this.labelProperty)
            ? node.values?.(this.labelProperty).text
            : this.getPropertyValue(node, this.labelProperty)
        return prefix ? `${prefix} · ${node.name}` : node.name
    }

    // ── Keyboard navigation ───────────────────────────────────

    focusNextNode(): void {
        const sorted = this.getSortedNodes()
        if (!sorted.length) return
        const currentIdx = this.focusedNodeId
            ? sorted.findIndex((n) => n.id === this.focusedNodeId)
            : -1
        const next = sorted[(currentIdx + 1) % sorted.length]
        if (next) {
            this.focusedNodeId = next.id
            this.centerOnNode(next)
        }
    }

    focusPrevNode(): void {
        const sorted = this.getSortedNodes()
        if (!sorted.length) return
        const currentIdx = this.focusedNodeId
            ? sorted.findIndex((n) => n.id === this.focusedNodeId)
            : 0
        const prev = sorted[(currentIdx - 1 + sorted.length) % sorted.length]
        if (prev) {
            this.focusedNodeId = prev.id
            this.centerOnNode(prev)
        }
    }

    focusConnectedNode(direction: string): void {
        if (!this.focusedNodeId) {
            this.focusNextNode()
            return
        }
        const neighbors = this.adjacencyMap.get(this.focusedNodeId)
        if (!neighbors || neighbors.size === 0) return

        const current = this.nodeMap.get(this.focusedNodeId)
        if (!current) return
        const cx = current.x ?? 0
        const cy = current.y ?? 0

        let bestId: string | null = null
        let bestScore = -Infinity

        for (const neighborId of neighbors) {
            const neighbor = this.nodeMap.get(neighborId)
            if (!neighbor) continue
            const dx = (neighbor.x ?? 0) - cx
            const dy = (neighbor.y ?? 0) - cy

            let score = 0
            switch (direction) {
                case 'ArrowRight':
                    score = dx - Math.abs(dy) * 0.5
                    break
                case 'ArrowLeft':
                    score = -dx - Math.abs(dy) * 0.5
                    break
                case 'ArrowDown':
                    score = dy - Math.abs(dx) * 0.5
                    break
                case 'ArrowUp':
                    score = -dy - Math.abs(dx) * 0.5
                    break
            }

            if (score > bestScore) {
                bestScore = score
                bestId = neighborId
            }
        }

        if (bestId && bestScore > 0) {
            this.focusedNodeId = bestId
            const node = this.nodeMap.get(bestId)
            if (node) this.centerOnNode(node)
        }
    }

    selectFocusedNode(): void {
        if (!this.focusedNodeId) return
        const node = this.nodeMap.get(this.focusedNodeId)
        if (node) this.callbacks.onNodeClick(node)
    }

    toggleBatchSelectFocused(): void {
        if (!this.focusedNodeId) return
        this.toggleBatchSelect(this.focusedNodeId)
    }

    clearFocus(): void {
        this.focusedNodeId = null
    }

    // ── Zoom ──────────────────────────────────────────────────

    zoomIn(): void {
        this.graph?.zoom(this.graph.zoom() * 2, 300)
    }

    zoomOut(): void {
        this.graph?.zoom(this.graph.zoom() * 0.5, 300)
    }

    zoomToFit(): void {
        this.graph?.zoomToFit(400, 40)
    }

    resetView(): void {
        this.graph?.centerAt(0, 0, 300)
        if (this.zoomTimer) window.clearTimeout(this.zoomTimer)
        this.zoomTimer = window.setTimeout(() => {
            this.graph?.zoomToFit(400, 40)
        }, 350)
    }

    // ── Event handlers ────────────────────────────────────────

    /** A click this soon after a node click is the second half of a double-click */
    private isSecondClick(event: MouseEvent): boolean {
        return this.lastClickNodeId != null && event.timeStamp - this.lastClickTime < 500
    }

    /** True for force-graph's click on the lift that ends a long press */
    private consumeLongPressLift(): boolean {
        return performance.now() < this.ignoreClicksUntil
    }

    private handleNodeClick(node: GraphNode, event: MouseEvent): void {
        if (isMacContextClick(event, Platform.isMacOS) || this.consumeLongPressLift()) return
        // Second click of a double-click (force-graph pointer events carry no
        // click count): the dblclick event handles it
        if (this.isSecondClick(event) && this.lastClickNodeId === node.id) return
        this.lastClickTime = event.timeStamp
        this.lastClickNodeId = node.id
        this.callbacks.onNodeClick(node)
    }

    /**
     * Native dblclick, so the OS double-click speed applies and a busy main
     * thread (the first click selects and re-lays out the graph) cannot push
     * the clicks apart. The node is the one under the first click: it may
     * have moved away from the pointer by the second.
     */
    private handleDoubleClick(event: MouseEvent): void {
        const recent = event.timeStamp - this.lastClickTime < 1000
        const node =
            (recent && this.lastClickNodeId ? this.nodeMap.get(this.lastClickNodeId) : null) ??
            this.hoveredNode
        // lastClick* stay set: force-graph reports the second click on the
        // next animation frame, after this event, and must still skip it
        if (node) this.callbacks.onNodeDoubleClick(node)
    }

    private handleNodeHover(node: GraphNode | null): void {
        this.hoveredNode = node
        if (this.graph) {
            this.canvasContainerEl.style.cursor = node ? 'pointer' : 'default'
        }
        this.callbacks.onNodeHover?.(node, this.lastPointerEvent)
    }

    // ── Layout ────────────────────────────────────────────────

    // ── Node rendering ────────────────────────────────────────

    private nodeState(node: GraphNode): {
        isSelected: boolean
        isHovered: boolean
        isFocused: boolean
        isBatchSelected: boolean
        isNeighborOfHovered: boolean
        isNeighborOfSelected: boolean
        isIndex: boolean
        isDimmed: boolean
    } {
        const isSelected = this.selectedNodeId === node.id
        const isHovered = this.hoveredNode?.id === node.id
        const isFocused = this.focusedNodeId === node.id
        const isBatchSelected = this.batchSelectedIds.has(node.id)
        const isNeighborOfHovered =
            this.hoveredNode != null &&
            this.adjacencyMap.get(this.hoveredNode.id)?.has(node.id) === true
        const isNeighborOfSelected =
            this.selectedNodeId != null &&
            this.adjacencyMap.get(this.selectedNodeId)?.has(node.id) === true
        const isSearchActive = this.searchMatchIds.size > 0
        const isSearchMatch = this.searchMatchIds.has(node.id)
        const focusedGroup = this.getFocusedGroupMembers()
        // A clicked note keeps everything but itself and its neighbors faded;
        // hovering another note shows that one's neighborhood instead
        const isDimmed =
            (this.hoveredNode != null && !isHovered && !isNeighborOfHovered) ||
            (this.hoveredNode == null &&
                this.selectedNodeId != null &&
                !isSelected &&
                !isNeighborOfSelected) ||
            (isSearchActive && !isSearchMatch) ||
            (focusedGroup != null && !focusedGroup.has(node.id) && !isHovered)

        const isIndex = node.wikiRole === 'index' && !node.frontier && !node.external
        return {
            isSelected,
            isHovered,
            isFocused,
            isBatchSelected,
            isNeighborOfHovered,
            isNeighborOfSelected,
            isIndex,
            isDimmed
        }
    }

    private paintNode(node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number): void {
        this.isDark = activeDocument.body.classList.contains('theme-dark')

        const x = node.x ?? 0
        const y = node.y ?? 0
        const size = Math.max(this.getNodeSize(node), MIN_DOT_PX / globalScale)
        const color = this.getNodeColor(node)
        const shape = this.getNodeShape(node)

        const {
            isSelected,
            isHovered,
            isFocused,
            isBatchSelected,
            isNeighborOfSelected,
            isIndex,
            isDimmed
        } = this.nodeState(node)

        // Smooth fade transition
        const targetAlpha = isDimmed ? 0.15 : 1
        const prevAlpha = this.nodeAlphas.get(node.id) ?? targetAlpha
        const now = performance.now()
        if (now - this.lastFrameTimeMs > 1) {
            this.lastFrameTimeMs = now
        }
        const factor = 1 - Math.exp(-GraphCanvas.FADE_SPEED * 0.016)
        const alpha = prevAlpha + (targetAlpha - prevAlpha) * factor
        this.nodeAlphas.set(node.id, alpha)

        if (this.shownTitles.has(node.id)) {
            this.paintTitleNode(node, ctx, globalScale, color, alpha, {
                isSelected,
                isHovered,
                isFocused,
                isBatchSelected
            })
            return
        }

        const ringGap = size * 0.15 // proportional gap for interaction rings
        const ringWidth = Math.max(size * 0.08, 1) / globalScale

        // Interaction rings (inner → outer):
        //   1. Hover glow:  ringGap * 1.5
        //   2. Selected:    ringGap * 2.5
        //   3. Focus/Batch: ringGap * 3.5
        //   4. Ring property: ringGap * 4.5

        // Glow on hover
        if (isHovered) {
            ctx.beginPath()
            ctx.arc(x, y, size + ringGap * 1.5, 0, 2 * Math.PI)
            ctx.fillStyle = color.replace(/[\d.]+\)$/, '0.3)')
            ctx.fill()
        }

        // Selected ring
        if (isSelected) {
            ctx.beginPath()
            ctx.arc(x, y, size + ringGap * 2.5, 0, 2 * Math.PI)
            ctx.strokeStyle = 'rgba(139, 92, 246, 0.8)'
            ctx.lineWidth = ringWidth * 1.2
            ctx.stroke()
        }

        // Keyboard focus ring
        if (isFocused) {
            ctx.beginPath()
            ctx.arc(x, y, size + ringGap * 3.5, 0, 2 * Math.PI)
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)'
            ctx.lineWidth = ringWidth * 1.2
            ctx.stroke()
        }

        // Batch selection ring
        if (isBatchSelected) {
            ctx.beginPath()
            ctx.arc(x, y, size + ringGap * 3.5, 0, 2 * Math.PI)
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.7)'
            ctx.lineWidth = ringWidth * 1.5
            ctx.setLineDash([3 / globalScale, 3 / globalScale])
            ctx.stroke()
            ctx.setLineDash([])
        }

        // Ring property: solid ring in the outermost slot, outside batch selection
        if (this.isRinged(node)) {
            ctx.beginPath()
            ctx.arc(x, y, size + ringGap * 4.5, 0, 2 * Math.PI)
            ctx.globalAlpha = alpha
            ctx.strokeStyle = RING_COLOR
            ctx.lineWidth = ringWidth * 2
            ctx.stroke()
            ctx.globalAlpha = 1
        }

        // Main shape: explored = solid fill + green border, unexplored = hollow outline
        const isExplored = node.explored && !node.external && !node.frontier
        const isUnexplored = !node.explored && !node.external && !node.frontier
        ctx.beginPath()
        this.drawShape(ctx, x, y, size, shape)
        if (isUnexplored) {
            // Hollow: faint fill + colored outline
            ctx.fillStyle = color
            ctx.globalAlpha = alpha * 0.15
            ctx.fill()
            ctx.globalAlpha = alpha * 0.7
            ctx.strokeStyle = color
            ctx.lineWidth = Math.max(size * 0.12, 1.5) / globalScale
            ctx.stroke()
        } else {
            // Solid fill
            ctx.fillStyle = color
            ctx.globalAlpha = node.frontier ? alpha * 0.4 : alpha
            ctx.fill()
        }
        ctx.globalAlpha = 1

        // Green border for explored nodes
        if (isExplored) {
            ctx.beginPath()
            this.drawShape(ctx, x, y, size, shape)
            ctx.globalAlpha = alpha
            ctx.strokeStyle = this.isDark ? 'rgba(34, 197, 94, 0.9)' : 'rgba(22, 163, 74, 0.9)'
            ctx.lineWidth = Math.max(size * 0.15, 2) / globalScale
            ctx.stroke()
            ctx.globalAlpha = 1
        }

        // Reviewed recently: small check badge at bottom-right (green already means explored)
        const isDone = this.doneIds.has(node.id)
        if (isDone || this.reviewedIds.has(node.id)) {
            const r = Math.max(size * 0.32, 2.5 / globalScale)
            const bx = x + size * 0.75
            const by = y + size * 0.75
            ctx.globalAlpha = alpha
            ctx.beginPath()
            ctx.arc(bx, by, r, 0, 2 * Math.PI)
            // Blue: reviewed recently; gray: done, out of the review for good
            ctx.fillStyle = isDone
                ? this.isDark
                    ? 'rgba(148, 163, 184, 0.95)'
                    : 'rgba(100, 116, 139, 0.95)'
                : this.isDark
                  ? 'rgba(56, 189, 248, 0.95)'
                  : 'rgba(2, 132, 199, 0.95)'
            ctx.fill()
            ctx.beginPath()
            ctx.moveTo(bx - r * 0.45, by)
            ctx.lineTo(bx - r * 0.1, by + r * 0.35)
            ctx.lineTo(bx + r * 0.5, by - r * 0.35)
            ctx.strokeStyle = '#fff'
            ctx.lineWidth = r * 0.3
            ctx.stroke()
            ctx.globalAlpha = 1
        }

        // Graduated indicator (small filled dot at top-right)
        if (node.graduatedNotes.length > 0 && !node.external && !node.frontier) {
            const dotRadius = Math.max(size * 0.2, 2)
            const dotX = x + size * 0.7
            const dotY = y - size * 0.7
            ctx.beginPath()
            ctx.arc(dotX, dotY, dotRadius, 0, 2 * Math.PI)
            ctx.fillStyle = this.isDark ? 'rgba(168, 85, 247, 0.9)' : 'rgba(147, 51, 234, 0.9)'
            ctx.globalAlpha = alpha
            ctx.fill()
            ctx.globalAlpha = 1
        }

        // Frontier dashed outline
        if (node.frontier) {
            ctx.beginPath()
            this.drawShape(ctx, x, y, size, shape)
            ctx.setLineDash([2 / globalScale, 2 / globalScale])
            ctx.strokeStyle = this.isDark ? 'rgba(239, 68, 68, 0.5)' : 'rgba(220, 38, 38, 0.5)'
            ctx.lineWidth = ringWidth
            ctx.stroke()
            ctx.setLineDash([])
        }

        // External dashed outline (non-frontier)
        if (node.external && !node.frontier) {
            ctx.beginPath()
            this.drawShape(ctx, x, y, size, shape)
            ctx.setLineDash([2 / globalScale, 2 / globalScale])
            ctx.strokeStyle = this.isDark ? 'rgba(150, 150, 170, 0.3)' : 'rgba(100, 100, 120, 0.3)'
            ctx.lineWidth = ringWidth
            ctx.stroke()
            ctx.setLineDash([])
        }

        // While a node is hovered, only its own label shows. Otherwise index
        // notes (diamond) always show theirs — they're navigational anchors —
        // and other nodes on selection / focus or as neighbors of the selection.
        // In title mode the boxes are the labels
        const showLabel =
            this.nodeDisplay === 'title'
                ? false
                : this.hoveredNode != null
                  ? isHovered
                  : isSelected || isFocused || isNeighborOfSelected || isIndex
        if (showLabel) {
            const isPrimary = isSelected || isHovered || isFocused
            const t = this.textScale / 100
            const fontSize = Math.max(((isPrimary ? 18 : 15) * t) / globalScale, 3)
            const roleIcon = this.getRoleIcon(node.wikiRole)
            this.pendingLabels.push({
                text: roleIcon
                    ? `${roleIcon} ${this.getDisplayName(node)}`
                    : this.getDisplayName(node),
                font: `${isPrimary ? 'bold ' : ''}${fontSize}px sans-serif`,
                alpha: (isPrimary ? 1 : 0.7) * alpha,
                x,
                y: y - size - 4,
                w: 0,
                h: fontSize,
                // The hovered / selected note first, then index notes, then the best-linked neighbors
                priority: isPrimary ? 3e6 : isIndex ? 2e6 : node.connectionCount
            })
        }
    }

    /** Draws this frame's labels above every node, skipping any that would cover one already drawn. */
    private paintLabels(ctx: CanvasRenderingContext2D, globalScale: number): void {
        if (this.pendingLabels.length === 0) return
        for (const label of this.pendingLabels) {
            ctx.font = label.font
            label.w = ctx.measureText(label.text).width
        }
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        ctx.fillStyle = this.isDark ? 'rgba(255, 255, 255, 0.9)' : 'rgba(0, 0, 0, 0.9)'
        for (const i of placeLabels(this.pendingLabels, 3 / globalScale)) {
            const label = this.pendingLabels[i]!
            ctx.font = label.font
            ctx.globalAlpha = label.alpha
            ctx.fillText(label.text, label.x, label.y)
        }
        ctx.globalAlpha = 1
    }

    private paintNodePointerArea(
        node: GraphNode,
        color: string,
        ctx: CanvasRenderingContext2D
    ): void {
        const x = node.x ?? 0
        const y = node.y ?? 0
        if (this.shownTitles.has(node.id)) {
            const zoom = this.getZoom()
            const box = this.getTitleBox(node)
            const w = box.w / zoom
            const h = box.h / zoom
            ctx.fillStyle = color
            ctx.fillRect(x - w / 2, y - h / 2, w, h)
            return
        }
        const size = Math.max(this.getNodeSize(node), MIN_DOT_PX / this.getZoom())
        const hitRadius = Math.max(6, size + 2)
        ctx.beginPath()
        ctx.arc(x, y, hitRadius, 0, 2 * Math.PI)
        ctx.fillStyle = color
        ctx.fill()
    }

    // ── Title boxes ───────────────────────────────────────────

    private titleFont(bold: boolean): string {
        return `${bold ? 'bold ' : ''}${titleBoxMetrics(this.textScale).fontSize}px sans-serif`
    }

    /**
     * Which notes get a title box this frame: on-screen notes by priority (the
     * hovered / selected note, index notes, the neighborhood in focus, then the
     * best linked), each kept only where it covers no box already kept.
     */
    private placeTitles(globalScale: number): Set<string> {
        const shown = new Set<string>()
        if (!this.graph) return shown
        const width = this.canvasContainerEl.clientWidth
        const height = this.canvasContainerEl.clientHeight
        const topLeft = this.graph.screen2GraphCoords(0, 0)
        const bottomRight = this.graph.screen2GraphCoords(width, height)
        const ids: string[] = []
        const boxes: LabelBox[] = []
        for (const node of this.nodeList) {
            if (node.x == null || node.y == null) continue
            const box = this.getTitleBox(node)
            const w = box.w / globalScale
            const h = box.h / globalScale
            if (
                node.x + w / 2 < topLeft.x ||
                node.x - w / 2 > bottomRight.x ||
                node.y + h / 2 < topLeft.y ||
                node.y - h / 2 > bottomRight.y
            ) {
                continue
            }
            const state = this.nodeState(node)
            const priority =
                (state.isSelected || state.isHovered || state.isFocused
                    ? 3e6
                    : state.isIndex
                      ? 2e6
                      : state.isNeighborOfHovered || state.isNeighborOfSelected
                        ? 1e6
                        : 0) +
                (state.isDimmed ? -1e6 : 0) +
                node.connectionCount
            ids.push(node.id)
            boxes.push({ x: node.x, y: node.y + h / 2, w, h, priority })
        }
        for (const i of placeLabels(boxes, 4 / globalScale)) shown.add(ids[i]!)
        return shown
    }

    /** Box for a node's title in screen px, cached per title and text size (bold text is measured too). */
    private getTitleBox(node: GraphNode): TitleBoxLayout {
        const metrics = titleBoxMetrics(this.textScale)
        const name = this.getDisplayName(node)
        const key = `${name}|${metrics.fontSize}`
        const cached = this.titleBoxes.get(node.id)
        if (cached?.key === key) return cached.layout

        this.measureCtx ??= createEl('canvas').getContext('2d')
        const ctx = this.measureCtx
        const measure = (text: string): number => {
            if (!ctx) return text.length * metrics.fontSize
            ctx.font = this.titleFont(true)
            return ctx.measureText(text).width
        }
        const layout = layoutTitleBox(name, measure, metrics)
        this.titleBoxes.set(node.id, { key, layout })
        return layout
    }

    private paintTitleNode(
        node: GraphNode,
        ctx: CanvasRenderingContext2D,
        globalScale: number,
        color: string,
        alpha: number,
        state: {
            isSelected: boolean
            isHovered: boolean
            isFocused: boolean
            isBatchSelected: boolean
        }
    ): void {
        // Boxes keep their screen size at any zoom, like labels: drawn in px around the node
        ctx.save()
        ctx.translate(node.x ?? 0, node.y ?? 0)
        ctx.scale(1 / globalScale, 1 / globalScale)
        const x = 0
        const y = 0
        const box = this.getTitleBox(node)
        const metrics = titleBoxMetrics(this.textScale)
        const radius = metrics.fontSize * 0.35
        const line = 1
        const outline = (grow: number): void => {
            ctx.beginPath()
            ctx.roundRect(
                x - box.w / 2 - grow,
                y - box.h / 2 - grow,
                box.w + grow * 2,
                box.h + grow * 2,
                radius + grow
            )
        }

        // Interaction outlines, inner → outer: hover glow, selected, focus / batch
        const gap = metrics.fontSize * 0.3
        if (state.isHovered) {
            outline(gap * 1.5)
            ctx.fillStyle = color.replace(/[\d.]+\)$/, '0.3)')
            ctx.fill()
        }
        if (state.isSelected) {
            outline(gap * 2.5)
            ctx.strokeStyle = 'rgba(139, 92, 246, 0.8)'
            ctx.lineWidth = line * 2
            ctx.stroke()
        }
        if (state.isFocused) {
            outline(gap * 3.5)
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)'
            ctx.lineWidth = line * 2
            ctx.stroke()
        }
        if (state.isBatchSelected) {
            outline(gap * 3.5)
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.7)'
            ctx.lineWidth = line * 2
            ctx.setLineDash([3 * line, 3 * line])
            ctx.stroke()
            ctx.setLineDash([])
        }
        if (this.isRinged(node)) {
            outline(gap * 4.5)
            ctx.globalAlpha = alpha
            ctx.strokeStyle = RING_COLOR
            ctx.lineWidth = line * 3
            ctx.stroke()
            ctx.globalAlpha = 1
        }

        const faded = node.external || node.frontier
        ctx.globalAlpha = alpha * (faded ? 0.6 : 1)

        // Background, then a tint of the node color so the status still reads at a glance
        outline(0)
        ctx.fillStyle = this.isDark ? 'rgb(32, 32, 38)' : 'rgb(255, 255, 255)'
        ctx.fill()
        ctx.fillStyle = color
        ctx.globalAlpha = alpha * (faded ? 0.1 : 0.18)
        ctx.fill()

        // Border: node color, green when explored, dashed outside the base
        const explored = node.explored && !faded
        ctx.globalAlpha = alpha * (faded ? 0.6 : 1)
        ctx.strokeStyle = explored
            ? this.isDark
                ? 'rgba(34, 197, 94, 0.9)'
                : 'rgba(22, 163, 74, 0.9)'
            : color
        ctx.lineWidth = Math.max(line * (explored ? 2.5 : 1.5), metrics.fontSize * 0.08)
        if (faded) ctx.setLineDash([4 * line, 3 * line])
        ctx.stroke()
        ctx.setLineDash([])

        if (node.graduatedNotes.length > 0 && !faded) {
            ctx.beginPath()
            ctx.arc(x + box.w / 2, y - box.h / 2, metrics.fontSize * 0.3, 0, 2 * Math.PI)
            ctx.fillStyle = this.isDark ? 'rgba(168, 85, 247, 0.9)' : 'rgba(147, 51, 234, 0.9)'
            ctx.fill()
        }

        const isPrimary = state.isSelected || state.isHovered || state.isFocused
        ctx.font = this.titleFont(isPrimary)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = this.isDark ? 'rgba(255, 255, 255, 0.92)' : 'rgba(0, 0, 0, 0.88)'
        const top = y - ((box.lines.length - 1) * metrics.lineHeight) / 2
        box.lines.forEach((text, i) => ctx.fillText(text, x, top + i * metrics.lineHeight))
        ctx.globalAlpha = 1
        ctx.restore()
    }

    // ── Link rendering ────────────────────────────────────────

    private paintLink(link: GraphLink, ctx: CanvasRenderingContext2D, globalScale: number): void {
        const rawSource = link.source as unknown as GraphNode | string
        const rawTarget = link.target as unknown as GraphNode | string
        const sourceNode = typeof rawSource === 'object' ? rawSource : null
        const targetNode = typeof rawTarget === 'object' ? rawTarget : null
        const sx = sourceNode?.x ?? 0
        const sy = sourceNode?.y ?? 0
        const tx = targetNode?.x ?? 0
        const ty = targetNode?.y ?? 0

        // Determine if this edge connects to the hovered or selected node
        const hoveredId = this.hoveredNode?.id
        const selectedId = this.selectedNodeId
        const isHighlightedEdge =
            (hoveredId != null && (sourceNode?.id === hoveredId || targetNode?.id === hoveredId)) ||
            (selectedId != null && (sourceNode?.id === selectedId || targetNode?.id === selectedId))

        const focusedGroup = this.getFocusedGroupMembers()
        const outsideFocus =
            focusedGroup != null &&
            !isHighlightedEdge &&
            !(focusedGroup.has(sourceNode?.id ?? '') && focusedGroup.has(targetNode?.id ?? ''))
        // Same rule as the node fade: the hovered note, else the clicked one
        const activeId = hoveredId ?? selectedId
        const offActive =
            activeId != null && sourceNode?.id !== activeId && targetNode?.id !== activeId
        if (outsideFocus || offActive) ctx.globalAlpha = 0.12

        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(tx, ty)

        if (link.toFrontier) {
            const dashLen = 4 / globalScale
            ctx.setLineDash([dashLen, dashLen])
            ctx.strokeStyle = this.isDark ? 'rgba(239, 68, 68, 0.45)' : 'rgba(220, 38, 38, 0.4)'
            ctx.lineWidth = (isHighlightedEdge ? LINK_HIGHLIGHT_PX : LINK_PX) / globalScale
        } else if (isHighlightedEdge) {
            ctx.setLineDash([])
            ctx.strokeStyle = this.isDark ? 'rgba(255, 255, 255, 0.85)' : 'rgba(0, 0, 0, 0.7)'
            ctx.lineWidth = LINK_HIGHLIGHT_PX / globalScale
        } else {
            ctx.setLineDash([])
            const isExternal = sourceNode?.external || targetNode?.external
            ctx.strokeStyle = this.getLinkColorByRole(link.sourceRole)
            ctx.lineWidth = (isExternal ? LINK_PX * 0.7 : LINK_PX) / globalScale
        }

        ctx.stroke()
        ctx.setLineDash([])
        ctx.globalAlpha = 1
    }

    // ── Visual helpers ────────────────────────────────────────

    private getNodeSize(node: GraphNode): number {
        const s = this.nodeScale / 100 // 1.0 at default 100%
        if (node.external) return (12 + node.connectionCount * 1.5) * s
        if (node.frontier) return 18 * s

        let base = 24
        if (this.sizeByProperty === 'connections') {
            base = 24 + Math.min(node.connectionCount * 2.4, 48)
        } else if (this.sizeByProperty !== 'uniform') {
            const val = this.getSizeValue(node)
            if (val != null) {
                const range = this.sizeMax - this.sizeMin
                const norm = range > 0 ? (val - this.sizeMin) / range : 0.5
                base = 24 + Math.max(0, Math.min(1, norm)) * 48
            }
        }
        return base * s
    }

    private getNodeColor(node: GraphNode): string {
        const defaultColor = this.isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.7)'

        if (node.frontier) {
            return this.isDark ? 'rgba(239, 68, 68, 0.3)' : 'rgba(220, 38, 38, 0.3)'
        }
        if (node.external) {
            return this.isDark ? 'rgba(150, 150, 170, 0.4)' : 'rgba(100, 100, 120, 0.4)'
        }

        switch (this.colorByProperty) {
            case 'explored':
                return node.explored
                    ? this.isDark
                        ? 'rgba(34, 197, 94, 0.9)'
                        : 'rgba(22, 163, 74, 0.9)'
                    : defaultColor

            case 'confidence':
                return this.getConfidenceColor(node.confidence)

            case 'wiki_role':
                return this.getWikiRoleColor(node.wikiRole)

            case 'maturity':
                return this.getMaturityColor(node.maturity)

            case 'created':
                return this.getCreatedColor(node.created)

            default: {
                // Generic property via palette
                const val = this.getPropertyValue(node, this.colorByProperty)
                if (val != null) {
                    const mapped = this.propertyColorMap.get(val)
                    if (mapped) return mapped
                }
                return defaultColor
            }
        }
    }

    private getNodeShape(node: GraphNode): string {
        if (node.frontier || node.external) return 'circle'
        switch (node.wikiRole) {
            case 'index':
                return 'diamond'
            case 'log':
                return 'square'
            case 'source_summary':
                return 'hexagon'
            default:
                return 'circle'
        }
    }

    private drawShape(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        size: number,
        shape: string
    ): void {
        switch (shape) {
            case 'diamond': {
                ctx.moveTo(x, y - size)
                ctx.lineTo(x + size, y)
                ctx.lineTo(x, y + size)
                ctx.lineTo(x - size, y)
                ctx.closePath()
                break
            }
            case 'square': {
                const half = size * 0.85
                ctx.rect(x - half, y - half, half * 2, half * 2)
                break
            }
            case 'hexagon': {
                for (let i = 0; i < 6; i++) {
                    const angle = (Math.PI / 3) * i - Math.PI / 2
                    const px = x + size * Math.cos(angle)
                    const py = y + size * Math.sin(angle)
                    if (i === 0) ctx.moveTo(px, py)
                    else ctx.lineTo(px, py)
                }
                ctx.closePath()
                break
            }
            default: {
                ctx.arc(x, y, size, 0, 2 * Math.PI)
                break
            }
        }
    }

    private getRoleIcon(role: WikiRole): string {
        switch (role) {
            case 'index':
                return '\u25C7' // diamond
            case 'log':
                return '\u25A1' // square
            case 'source_summary':
                return '\u2B21' // hexagon
            default:
                return ''
        }
    }

    private getConfidenceColor(confidence: ConfidenceLevel): string {
        switch (confidence) {
            case 'high':
                return this.isDark ? 'rgba(34, 197, 94, 0.9)' : 'rgba(22, 163, 74, 0.9)'
            case 'medium':
                return this.isDark ? 'rgba(234, 179, 8, 0.9)' : 'rgba(202, 138, 4, 0.9)'
            case 'low':
                return this.isDark ? 'rgba(249, 115, 22, 0.9)' : 'rgba(234, 88, 12, 0.9)'
            case 'uncertain':
                return this.isDark ? 'rgba(239, 68, 68, 0.9)' : 'rgba(220, 38, 38, 0.9)'
            default:
                return this.isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.7)'
        }
    }

    private getWikiRoleColor(role: WikiRole): string {
        switch (role) {
            case 'article':
                return this.isDark ? 'rgba(59, 130, 246, 0.9)' : 'rgba(37, 99, 235, 0.9)'
            case 'index':
                return this.isDark ? 'rgba(168, 85, 247, 0.9)' : 'rgba(147, 51, 234, 0.9)'
            case 'log':
                return this.isDark ? 'rgba(20, 184, 166, 0.9)' : 'rgba(13, 148, 136, 0.9)'
            case 'source_summary':
                return this.isDark ? 'rgba(234, 179, 8, 0.9)' : 'rgba(202, 138, 4, 0.9)'
            default:
                return this.isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.7)'
        }
    }

    private getMaturityColor(maturity: MaturityLevel): string {
        switch (maturity) {
            case 'mature':
                return this.isDark ? 'rgba(34, 197, 94, 0.9)' : 'rgba(22, 163, 74, 0.9)'
            case 'substantial':
                return this.isDark ? 'rgba(59, 130, 246, 0.9)' : 'rgba(37, 99, 235, 0.9)'
            case 'draft':
                return this.isDark ? 'rgba(234, 179, 8, 0.9)' : 'rgba(202, 138, 4, 0.9)'
            case 'stub':
                return this.isDark ? 'rgba(249, 115, 22, 0.9)' : 'rgba(234, 88, 12, 0.9)'
            default:
                return this.isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.7)'
        }
    }

    private getCreatedColor(created: number | null): string {
        if (created == null) {
            return this.isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.7)'
        }
        const age = Date.now() - created
        const day = 86400000
        if (age < 7 * day) {
            return this.isDark ? 'rgba(34, 197, 94, 0.9)' : 'rgba(22, 163, 74, 0.9)'
        }
        if (age < 30 * day) {
            return this.isDark ? 'rgba(59, 130, 246, 0.9)' : 'rgba(37, 99, 235, 0.9)'
        }
        if (age < 90 * day) {
            return this.isDark ? 'rgba(168, 85, 247, 0.9)' : 'rgba(147, 51, 234, 0.9)'
        }
        return this.isDark ? 'rgba(148, 163, 184, 0.7)' : 'rgba(100, 116, 139, 0.7)'
    }

    private getLinkColorByRole(role?: WikiRole): string {
        const isDark = this.isDark
        switch (role) {
            case 'index':
                return isDark ? 'rgba(168, 85, 247, 0.5)' : 'rgba(147, 51, 234, 0.45)'
            case 'source_summary':
                return isDark ? 'rgba(234, 179, 8, 0.5)' : 'rgba(202, 138, 4, 0.45)'
            default:
                return isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.3)'
        }
    }

    // ── Property mapping helpers ──────────────────────────────

    private getPropertyValue(node: GraphNode, property: string): string | null {
        switch (property) {
            case 'explored':
                return node.explored ? 'explored' : 'unexplored'
            case 'confidence':
                return node.confidence
            case 'wiki_role':
                return node.wikiRole
            case 'maturity':
                return node.maturity
            case 'tags':
                return node.tags[0] ?? null
            case 'top_folder':
                return topFolder(node.id)
            case 'created':
                return node.created != null ? this.getAgeCategory(node.created) : null
            default: {
                if (isPropertyId(property)) return node.values?.(property).text ?? null
                const raw: unknown = node.frontmatter[property]
                // A list colors by its first item, like tags
                const val: unknown = Array.isArray(raw) ? raw[0] : raw
                if (val == null) return null
                if (
                    typeof val === 'string' ||
                    typeof val === 'number' ||
                    typeof val === 'boolean'
                ) {
                    return String(val)
                }
                return null
            }
        }
    }

    /** The number a node is sized by: a Base property (formulas included) or a numeric frontmatter key */
    private getSizeValue(node: GraphNode): number | null {
        if (isPropertyId(this.sizeByProperty)) {
            return node.values?.(this.sizeByProperty).number ?? null
        }
        const val: unknown = node.frontmatter[this.sizeByProperty]
        return typeof val === 'number' ? val : null
    }

    /** Whether the ring property is truthy for this note; notes outside the Base are never ringed */
    private isRinged(node: GraphNode): boolean {
        if (!this.ringProperty || node.external || node.frontier) return false
        return node.values?.(this.ringProperty).truthy ?? false
    }

    /** How many notes in the graph carry the ring */
    getRingedCount(): number {
        return this.nodeList.filter((n) => this.isRinged(n)).length
    }

    private getAgeCategory(timestamp: number): string {
        const age = Date.now() - timestamp
        const day = 86400000
        if (age < 7 * day) return 'This week'
        if (age < 30 * day) return 'This month'
        if (age < 90 * day) return 'Recent'
        return 'Older'
    }

    private rebuildPropertyColorMap(nodes: GraphNode[]): void {
        this.propertyColorMap.clear()
        this.valueColorEntries = []
        // Only needed for generic/palette-based properties
        if (
            this.colorByProperty === 'explored' ||
            this.colorByProperty === 'confidence' ||
            this.colorByProperty === 'wiki_role' ||
            this.colorByProperty === 'maturity'
        ) {
            return
        }

        const values: string[] = []
        for (const node of nodes) {
            if (node.external || node.frontier) continue
            const val = this.getPropertyValue(node, this.colorByProperty)
            if (val != null) values.push(val)
        }
        this.valueColorEntries = assignValueColors(values)
        for (const entry of this.valueColorEntries) {
            this.propertyColorMap.set(entry.value, hexToRgba(entry.color))
        }
    }

    private rebuildSizeRange(nodes: GraphNode[]): void {
        if (this.sizeByProperty === 'connections' || this.sizeByProperty === 'uniform') {
            return
        }

        let min = Infinity
        let max = -Infinity
        for (const node of nodes) {
            if (node.external || node.frontier) continue
            const val = this.getSizeValue(node)
            if (val != null) {
                if (val < min) min = val
                if (val > max) max = val
            }
        }
        this.sizeMin = min === Infinity ? 0 : min
        this.sizeMax = max === -Infinity ? 1 : max
    }

    private getSortedNodes(): GraphNode[] {
        return [...this.nodeList]
            .filter((n) => !n.frontier)
            .sort((a, b) => {
                const ax = a.x ?? 0
                const ay = a.y ?? 0
                const bx = b.x ?? 0
                const by = b.y ?? 0
                return ax - bx || ay - by
            })
    }

    setReviewState(reviewed: ReadonlySet<string>, done: ReadonlySet<string>): void {
        this.reviewedIds = reviewed
        this.doneIds = done
    }

    centerOnNode(node: GraphNode): void {
        if (!this.graph) return
        this.graph.centerAt(node.x ?? 0, node.y ?? 0, 300)
    }

    // ── Viewport info (for minimap) ──────────────────────────

    /**
     * Returns the current viewport state for minimap rendering.
     * Includes all node positions, current zoom, center, and canvas dimensions.
     */
    getViewportState(): {
        nodes: ReadonlyArray<{ x: number; y: number; color: string }>
        zoom: number
        centerX: number
        centerY: number
        width: number
        height: number
    } | null {
        if (!this.graph) return null
        const zoom = this.graph.zoom()
        const center = this.graph.centerAt()
        const w = this.canvasContainerEl.clientWidth
        const h = this.canvasContainerEl.clientHeight
        const nodes = this.nodeList.map((n) => ({
            x: n.x ?? 0,
            y: n.y ?? 0,
            color: this.getNodeColor(n)
        }))
        return {
            nodes,
            zoom,
            centerX: center.x,
            centerY: center.y,
            width: w,
            height: h
        }
    }

    /**
     * Pan the main graph to center on a specific world coordinate.
     */
    panTo(worldX: number, worldY: number): void {
        this.graph?.centerAt(worldX, worldY, 300)
    }
}
