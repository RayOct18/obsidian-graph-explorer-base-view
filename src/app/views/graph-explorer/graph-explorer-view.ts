import { BasesView, debounce, Notice, parseYaml, Platform, setIcon, TFile } from 'obsidian'
import type { Debouncer, HoverParent, HoverPopover, QueryController } from 'obsidian'
import type { GraphExplorerPlugin } from '../../plugin'
import { GRAPH_EXPLORER_VIEW_TYPE } from './graph-explorer.constants'
import { GraphCanvas } from '../../components/graph-canvas'
import { GraphSidePanel } from '../../components/graph-side-panel'
import { GraphCardLayer } from '../../components/graph-card-layer'
import {
    clampCardFontSize,
    DEFAULT_CARD_SIZE,
    parseExpandedCards,
    serializeExpandedCards,
    type CardSize,
    type ExpandedCards
} from '../../utils/expanded-cards'
import { GraphControls } from '../../components/graph-controls'
import { GraphZoomControls } from '../../components/graph-zoom-controls'
import { GraphContextMenu } from '../../components/graph-context-menu'
import type { ContextMenuAction } from '../../components/graph-context-menu'
import { NewNoteModal } from '../../components/new-note-modal'
import { StringSuggestModal, TextPromptModal } from '../../components/group-modals'
import {
    addToGroup,
    createGroup,
    groupRuleMatches,
    groupsByPropertyValues,
    hasSameRule,
    noteTags,
    parseCanvasGroups,
    prunePaths,
    removeFromGroup,
    renamePath,
    resolveGroupMembers,
    serializeCanvasGroups,
    type CanvasGroup,
    type GroupRule,
    withoutCenters,
    withoutPositions
} from '../../utils/canvas-groups'
import { VALUE_PALETTE } from '../../utils/value-colors'
import {
    parseGroupStrength,
    resolveColorBy,
    resolveOptionalProperty,
    resolveSizeBy
} from './graph-explorer-options'
import { RING_COLOR } from '../../components/graph-canvas'
import { isPropertyId } from '../../utils/bases-values'
import type { BasesPropertyId } from 'obsidian'
import {
    localViewStateKey,
    parseLocalViewState,
    type LocalViewKey,
    type LocalViewState
} from '../../utils/local-view-state'
import { configUpdatesFromFile } from '../../utils/config-reload'
import { QuickAddButton } from '../../components/quick-add-button'
import { GraphMinimap } from '../../components/graph-minimap'
import { GraphLegend } from '../../components/graph-legend'
import type { LegendConfig, LegendEntry, LegendSection } from '../../components/graph-legend'
import { buildGraphData } from '../../services/graph-data-builder'
import { revealNeighborhood } from '../../services/graph-neighborhood'
import {
    parseCameraState,
    parseSelectedNode,
    serializeCameraState,
    type CameraState
} from '../../utils/view-state'
import {
    isModKeyPress,
    isPopoverShown,
    setPopoverOnTarget,
    withModModifier,
    type PopoverLike
} from '../../utils/hover-preview'
import { setNoteExplored, setNoteMaturity } from '../../utils/frontmatter-utils'
import { appendLine, availableNotePath, newNoteFolderFromBase } from '../../utils/new-note'
import { parseNodeDisplay } from '../../utils/title-box'
import { resetDisplaySliders } from '../../utils/display-sliders'
import type {
    EdgeSource,
    ExploredFilter,
    GraphData,
    GraphNode,
    GraphStats,
    ConfidenceLevel,
    WikiRole,
    MaturityLevel,
    ViewPreset
} from '../../types/graph-types'
import {
    VIEW_PRESETS,
    clampDisplayScale,
    clampLinkPull,
    clampNodeSpacing
} from '../../types/graph-types'
import { log } from '../../../utils/log'
import { pickReviewNode } from '../../utils/note-review'

/** Names for the palette colors, in `VALUE_PALETTE` order */
const PALETTE_NAMES = [
    'Blue',
    'Green',
    'Yellow',
    'Red',
    'Purple',
    'Teal',
    'Orange',
    'Pink',
    'Indigo',
    'Cyan'
]

/** Obsidian writes a changed Base file a moment after the change, not at once */
const OWN_WRITE_WINDOW_MS = 5000

/**
 * Main orchestrator BasesView that ties all graph components together.
 * Creates child components, handles data flow, manages the graph lifecycle,
 * keyboard navigation, context menus, batch operations, and view presets.
 */
export class GraphExplorerView extends BasesView implements HoverParent {
    override type = GRAPH_EXPLORER_VIEW_TYPE

    private containerEl: HTMLElement
    private viewEl: HTMLElement | null = null
    private graphCanvas: GraphCanvas | null = null
    private sidePanel: GraphSidePanel | null = null
    private controls: GraphControls | null = null
    private zoomControls: GraphZoomControls | null = null
    private minimap: GraphMinimap | null = null
    private legend: GraphLegend | null = null
    private contextMenu: GraphContextMenu | null = null
    private currentGraphData: GraphData = { nodes: [], links: [] }
    private searchQuery = ''
    /** Selected node id; drives revealing its neighbors outside the base */
    private selectedNodeId: string | null = null
    /** The note the graph's random review last opened; acting on it opens the next one */
    private reviewingId: string | null = null
    /** HoverParent: the Page preview popover currently owned by this view */
    hoverPopover: HoverPopover | null = null
    private lastHoverLink: string | null = null
    private viewStateRestored = false
    private pendingSelectionRestore = false
    private applyLeftPanelHidden: ((hidden: boolean) => void) | null = null
    private cardLayer: GraphCardLayer | null = null
    private quickAdd: QuickAddButton | null = null
    /** Notes expanded into cards (path → size in graph units); saved per view */
    private expandedCards: ExpandedCards = {}
    /** Device-only viewing state (see local-view-state) */
    private localState: LocalViewState = {}
    /** When this view last wrote its config; the file change that follows is its own */
    private lastConfigWrite = 0
    /** Groups drawn around notes; saved per view under `canvasGroups` */
    private groups: CanvasGroup[] = []
    private groupMembers: Map<string, Set<string>> = new Map()
    /** `canvasGroups` as last read or written, to notice edits made elsewhere */
    private groupsRaw: string | null = null
    /** Timer for opening the side panel on a second click of the selected note */
    private pendingPanelOpen: number | null = null
    /** Note just created from the graph; selected and opened once Bases reports it */
    private pendingNewNotePath: string | null = null
    private debouncedUpdate: Debouncer<[], void>
    private initialized = false
    private activePreset = ''

    private plugin: GraphExplorerPlugin

    constructor(
        controller: QueryController,
        containerEl: HTMLElement,
        plugin: GraphExplorerPlugin
    ) {
        super(controller)
        this.containerEl = containerEl
        this.plugin = plugin
        // 250ms debounce coalesces Obsidian's indexing storms (note creation,
        // metadata cache refreshes) into a single rebuild. 50ms was too tight
        // and let bursts through, causing visible flicker.
        this.debouncedUpdate = debounce(() => {
            this.rebuildGraph()
        }, 250)
    }

    override onload(): void {
        this.buildUI()
        this.initialized = true
    }

    override onunload(): void {
        this.cancelPendingPanelOpen()
        // Write a pending camera save before the view goes away
        this.saveCamera.run()
        this.graphCanvas?.unload()
        this.sidePanel?.unload()
        this.controls?.unload()
        this.zoomControls?.unload()
        this.minimap?.unload()
        this.legend?.unload()
        this.contextMenu?.unload()
        this.graphCanvas = null
        this.sidePanel = null
        this.controls = null
        this.zoomControls = null
        this.minimap = null
        this.legend = null
        this.contextMenu = null
        this.cardLayer?.unload()
        this.cardLayer = null
        this.quickAdd?.unload()
        this.quickAdd = null
        this.expandedCards = {}
        this.viewEl?.remove()
        this.viewEl = null
        this.initialized = false
        this.viewStateRestored = false
        this.pendingSelectionRestore = false
        this.applyLeftPanelHidden = null
    }

    override onDataUpdated(): void {
        if (!this.initialized) return
        this.syncConfigToCanvas()
        this.debouncedUpdate()
    }

    // ── UI Setup ──────────────────────────────────────────────

    private buildUI(): void {
        this.viewEl = this.containerEl.createDiv({ cls: 'gr-view' })
        this.viewEl.tabIndex = 0 // focusable for keyboard events

        // Graph canvas area
        const graphArea = this.viewEl.createDiv({ cls: 'gr-graph-area' })

        // Canvas
        this.graphCanvas = new GraphCanvas(graphArea, {
            onNodeClick: (node) => this.handleNodeClick(node),
            onNodeDoubleClick: (node) => this.handleNodeDoubleClick(node),
            onBackgroundClick: () => this.handleBackgroundClick(),
            onNodeRightClick: (node, event) => this.handleNodeRightClick(node, event),
            onBackgroundRightClick: (event, position) =>
                this.handleBackgroundRightClick(event, position),
            onBatchSelectionChange: (ids) => this.handleBatchSelectionChange(ids),
            onNodeDragEnd: (nodeId, x, y) => this.handleNodeDragEnd(nodeId, x, y),
            onNodeHover: (node, event) => this.handleNodeHover(node, event),
            onCameraChange: (camera) => this.saveCamera(camera),
            onFrame: () => {
                this.cardLayer?.position()
                this.quickAdd?.position()
            },
            onGroupDragEnd: (groupId, center, pinned) =>
                this.handleGroupDragEnd(groupId, center, pinned)
        })
        this.addChild(this.graphCanvas)

        // Expanded note cards, laid over the canvas and following their nodes
        this.cardLayer = new GraphCardLayer(graphArea, this.app, {
            getNode: (id) => this.graphCanvas?.getNode(id) ?? null,
            toScreen: (x, y) => this.graphCanvas?.toScreen(x, y) ?? null,
            getZoom: () => this.graphCanvas?.getZoom() ?? 1,
            onMove: (id, x, y) => this.graphCanvas?.moveNode(id, x, y),
            onMoveEnd: (id, x, y) => this.handleNodeDragEnd(id, x, y),
            onResizeEnd: (id, size) => this.setCard(id, size),
            onClose: (id) => this.setCard(id, null),
            onOpenInPanel: (id) => void this.moveCardToSidePanel(id)
        })
        this.addChild(this.cardLayer)

        this.quickAdd = new QuickAddButton(graphArea, {
            getTargetId: () => this.getQuickAddTarget(),
            getAnchor: (id) => this.graphCanvas?.getNodeBottomOnScreen(id) ?? null,
            onClick: (id) => {
                const node = this.currentGraphData.nodes.find((n) => n.id === id)
                if (node) this.promptNewNote(node, null)
            }
        })
        this.addChild(this.quickAdd)

        // Left-side panel wrapper (controls + minimap)
        const leftPanel = graphArea.createDiv({ cls: 'gr-left-panel' })

        // One button hides or shows the whole left panel; state is saved per view
        const leftToggle = graphArea.createEl('button', {
            cls: 'gr-left-panel-toggle clickable-icon'
        })
        const applyLeftPanelHidden = (hidden: boolean): void => {
            graphArea.toggleClass('gr-graph-area--left-hidden', hidden)
            setIcon(leftToggle, hidden ? 'panel-left-open' : 'panel-left-close')
            const label = hidden
                ? 'Show graph controls and minimap'
                : 'Hide graph controls and minimap'
            leftToggle.setAttr('aria-label', label)
            leftToggle.setAttr('title', label)
        }
        this.applyLeftPanelHidden = applyLeftPanelHidden
        applyLeftPanelHidden(this.getLocal('leftPanelHidden') === true)
        this.registerDomEvent(leftToggle, 'click', () => {
            const hidden = !graphArea.hasClass('gr-graph-area--left-hidden')
            applyLeftPanelHidden(hidden)
            this.setLocal({ leftPanelHidden: hidden })
        })

        // Controls overlay
        this.controls = new GraphControls(leftPanel, {
            onSearchChange: (query) => this.handleSearchChange(query),
            onExploredFilterChange: (filter) => {
                this.setConfig('exploredFilter', filter)
                this.rebuildGraph()
            },
            onBatchToggleExplored: () => void this.handleBatchToggleExplored(),
            onBatchSetMaturity: (maturity) => void this.handleBatchSetMaturity(maturity),
            onBatchGroup: (event) => this.showBatchGroupMenu(event),
            onNodeSpacingChange: (spacing) => {
                this.graphCanvas?.setNodeSpacing(spacing)
                // Persist per view so the in-graph slider and the Bases option stay in sync
                this.setConfig('nodeSpacing', clampNodeSpacing(spacing))
            },
            onLinkPullChange: (pull) => {
                this.graphCanvas?.setLinkPull(pull)
                this.setConfig('linkPull', clampLinkPull(pull))
            },
            onNodeScaleChange: (scale) => {
                this.graphCanvas?.setNodeScale(scale)
                // Persist per view, like node spacing, so reopening keeps it
                this.setConfig('nodeScale', clampDisplayScale(scale))
            },
            onTextScaleChange: (scale) => {
                this.graphCanvas?.setTextScale(scale)
                this.setConfig('textScale', clampDisplayScale(scale))
            },
            onCardFontSizeChange: (size) => {
                this.cardLayer?.setFontSize(size)
                this.setConfig('cardFontSize', clampCardFontSize(size))
            },
            onResetSliders: () => {
                if (this.config) resetDisplaySliders(this.config)
                this.syncConfigToCanvas()
            }
        })
        this.addChild(this.controls)

        // Initialize spacing slider from the view config, falling back to the plugin default
        this.controls.setSpacingValue(this.getNodeSpacing())

        // Restore saved filter from config
        const savedFilter = this.config?.get('exploredFilter') as ExploredFilter | undefined
        if (savedFilter && savedFilter !== 'all') {
            this.controls.setFilter(savedFilter)
        }

        // Apply preset if set
        const savedPreset = this.config?.get('preset') as string | undefined
        if (savedPreset) {
            this.activePreset = savedPreset
        }

        // Apply visualization config to canvas
        this.syncConfigToCanvas()

        // Zoom controls
        this.zoomControls = new GraphZoomControls(graphArea, {
            onZoomIn: () => this.graphCanvas?.zoomIn(),
            onZoomOut: () => this.graphCanvas?.zoomOut(),
            onZoomToFit: () => this.graphCanvas?.zoomToFit(),
            onReset: () => this.graphCanvas?.resetView(),
            onToggleNodeDisplay: () => this.toggleNodeDisplay(),
            onRandomReview: () => this.openRandomReview()
        })
        this.addChild(this.zoomControls)

        // Minimap (below controls in left panel)
        this.minimap = new GraphMinimap(leftPanel, {
            getViewport: () => this.graphCanvas?.getViewportState() ?? null,
            onPan: (worldX, worldY) => this.graphCanvas?.panTo(worldX, worldY)
        })
        this.addChild(this.minimap)

        // Color legend
        this.legend = new GraphLegend(graphArea)
        this.addChild(this.legend)

        // Context menu
        this.contextMenu = new GraphContextMenu(graphArea)
        this.addChild(this.contextMenu)

        // Side panel
        this.sidePanel = new GraphSidePanel(this.viewEl, this.app, {
            onToggleExplored: (node) => void this.handleToggleExplored(node),
            onSetMaturity: (node, maturity) => void this.handleSetMaturity(node, maturity),
            onClose: () => this.handleBackgroundClick(),
            onNavigateToNode: (nodeId) => this.handleNavigateToNode(nodeId),
            onCompareClose: () => this.saveComparePath(null),
            onDelete: (file) => void this.deleteNote(file),
            onMarkReviewed: (file) => void this.markReviewed(file),
            onArchive: (file) => void this.archiveNote(file),
            onMarkDone: (file) => void this.markDone(file),
            onRandomReview: (currentId) => this.openRandomReview(currentId)
        })
        this.addChild(this.sidePanel)

        // Keyboard events
        this.registerDomEvent(this.viewEl, 'keydown', (e) => this.handleKeyDown(e))
        // Pressing Mod while a node is hovered opens its preview
        this.registerDomEvent(activeDocument, 'keydown', (e) => {
            if (!isModKeyPress(e, Platform.isMacOS)) return
            const node = this.graphCanvas?.getHoveredNode()
            const pointer = this.graphCanvas?.getLastPointerEvent()
            if (!node || !pointer) return
            this.lastHoverLink = null
            this.triggerHoverPreview(
                node,
                new MouseEvent('mouseover', withModModifier(pointer, Platform.isMacOS))
            )
        })

        // Listen for plugin settings changes
        this.registerDomEvent(
            activeDocument,
            'graph-review:settings-changed' as keyof DocumentEventMap,
            () => {
                this.syncConfigToCanvas()
                this.rebuildGraph()
            }
        )

        this.registerEvent(
            this.app.vault.on('modify', (file) => {
                if (file instanceof TFile && file.path === this.findBaseFile()?.path) {
                    void this.reloadConfigFromFile(file)
                }
            })
        )

        // A review date written to a note shows as its badge once the cache has it
        this.registerEvent(
            this.app.metadataCache.on('changed', (file) => {
                if (this.graphCanvas?.getNode(file.path)) this.refreshReviewState()
            })
        )

        // Groups follow renamed and deleted notes and folders
        this.registerEvent(
            this.app.vault.on('rename', (file, oldPath) => {
                if (this.groups.length === 0) return
                const next = renamePath(this.groups, oldPath, file.path)
                if (next !== this.groups) this.saveGroups(next)
            })
        )
        this.registerEvent(
            this.app.vault.on('delete', (file) => {
                if (this.groups.length === 0) return
                const prefix = `${file.path}/`
                const next = prunePaths(
                    this.groups,
                    (p) => p !== file.path && !p.startsWith(prefix)
                )
                if (next !== this.groups) this.saveGroups(next)
            })
        )

        // Initial render (the saved viewing state is restored on the first render with data)
        this.rebuildGraph()
    }

    /**
     * Reads the saved viewing state once, on the first render that has data.
     * Not in onload: Bases may not have handed over the view config and query
     * results yet, so reads there come back empty and the defaults win.
     */
    private restoreViewState(): void {
        if (this.viewStateRestored || !this.config) return
        this.viewStateRestored = true
        const key = this.localKey()
        this.localState = key ? parseLocalViewState(this.app.loadLocalStorage(key)) : {}
        this.applyLeftPanelHidden?.(this.getLocal('leftPanelHidden') === true)
        this.expandedCards = parseExpandedCards(this.config.get('expandedCards'))
        this.graphCanvas?.setExpandedCards(this.expandedCards)
        this.graphCanvas?.setInitialCamera(parseCameraState(this.getLocal('camera')))
        const savedSelection = parseSelectedNode(this.getLocal('selectedNode'))
        if (savedSelection && this.app.vault.getAbstractFileByPath(savedSelection)) {
            this.selectedNodeId = savedSelection
            this.pendingSelectionRestore = true
        }
    }

    /** Re-selects the saved note after the first render; reopens the side panel if it was open. */
    private restoreSelection(): void {
        if (!this.selectedNodeId) return
        const node = this.currentGraphData.nodes.find((n) => n.id === this.selectedNodeId)
        if (!node) {
            this.selectedNodeId = null
            return
        }
        this.graphCanvas?.setSelectedNode(node.id)
        if (this.getLocal('sidePanelOpen') !== true) return
        void this.sidePanel?.showNode(node)
        const comparePath = this.getLocal('sidePanelCompare')
        const compareFile =
            typeof comparePath === 'string'
                ? this.app.vault.getAbstractFileByPath(comparePath)
                : null
        if (compareFile instanceof TFile) void this.sidePanel?.showCompare(compareFile)
    }

    /** Opens a note below the side panel's note; opens the panel first when it is closed. */
    private openInLowerPanel(node: GraphNode): void {
        if (!this.sidePanel?.isVisible()) {
            this.selectNode(node.id)
            this.openSidePanel(node)
            return
        }
        const file = this.app.vault.getAbstractFileByPath(node.id)
        if (!(file instanceof TFile)) return
        void this.sidePanel.showCompare(file)
        this.saveComparePath(file.path)
    }

    private saveComparePath(path: string | null): void {
        const value = path ?? ''
        if ((this.getLocal('sidePanelCompare') ?? '') !== value) {
            this.setLocal({ sidePanelCompare: value })
        }
    }

    /** Opens the side panel on a note and remembers that it is open. */
    private openSidePanel(node: GraphNode): void {
        void this.sidePanel?.showNode(node)
        if (this.getLocal('sidePanelOpen') !== true) this.setLocal({ sidePanelOpen: true })
    }

    private toggleNodeDisplay(): void {
        const next = parseNodeDisplay(this.config?.get('nodeDisplay')) === 'title' ? 'dot' : 'title'
        this.setConfig('nodeDisplay', next)
        this.graphCanvas?.setNodeDisplay(next)
        this.zoomControls?.setNodeDisplay(next)
    }

    private closeSidePanel(): void {
        this.sidePanel?.hide()
        this.saveComparePath(null)
        if (this.getLocal('sidePanelOpen') === true) this.setLocal({ sidePanelOpen: false })
    }

    /** Debounced: zoom/pan ends fire in bursts; saved only on change. */
    private saveCamera = debounce(
        (camera: CameraState) => {
            const serialized = serializeCameraState(camera)
            if (this.getLocal('camera') !== serialized) this.setLocal({ camera: serialized })
        },
        1000,
        true
    )

    // ── Config sync ───────────────────────────────────────────

    private setConfig(key: string, value: unknown): void {
        this.lastConfigWrite = Date.now()
        this.config?.set(key, value)
    }

    private localKey(): string | null {
        const file = this.findBaseFile()
        return file && this.config ? localViewStateKey(file.path, this.config.name) : null
    }

    /** Device-only state; falls back to the Base file, where older versions saved it. */
    private getLocal(key: LocalViewKey): unknown {
        return key in this.localState ? this.localState[key] : this.config?.get(key)
    }

    /** Saves device-only state; a base embedded in a note has no key and keeps it in its config. */
    private setLocal(patch: LocalViewState): void {
        this.localState = { ...this.localState, ...patch }
        const key = this.localKey()
        if (key) {
            this.app.saveLocalStorage(key, this.localState)
            return
        }
        for (const [k, v] of Object.entries(patch)) this.setConfig(k, v)
    }

    /**
     * After the Base file changes on disk (Sync, another device, an edit outside
     * Obsidian), takes its shared settings into this open view, so the next save
     * here does not write the outdated copy back over them. Changes within a few
     * seconds of this view's own writes are its own saves landing.
     */
    private async reloadConfigFromFile(file: TFile): Promise<void> {
        if (!this.config || Date.now() - this.lastConfigWrite < OWN_WRITE_WINDOW_MS) return
        let parsed: unknown
        try {
            parsed = parseYaml(await this.app.vault.read(file))
        } catch (error) {
            log(`Could not read ${file.path}`, 'warn', error)
            return
        }
        const config = this.config
        if (!config || !this.initialized) return
        const updates = configUpdatesFromFile(parsed, GRAPH_EXPLORER_VIEW_TYPE, config.name, (k) =>
            config.get(k)
        )
        for (const [key, value] of updates) config.set(key, value)
        if (updates.length > 0)
            log(`Reloaded ${updates.map(([k]) => k).join(', ')} from ${file.path}`, 'debug')
        this.expandedCards = parseExpandedCards(config.get('expandedCards'))
        this.graphCanvas?.setExpandedCards(this.expandedCards)
        this.syncConfigToCanvas()
        this.debouncedUpdate()
    }

    /**
     * Node spacing comes from the view config (Bases slider option); the plugin
     * setting only provides the default for views that never set it.
     */
    private getNodeSpacing(): number {
        const configured = this.config?.get('nodeSpacing')
        return clampNodeSpacing(
            typeof configured === 'number' ? configured : this.plugin.settings.nodeSpacing
        )
    }

    private syncConfigToCanvas(): void {
        const colorBy = this.getColorBy()
        const sizeBy = resolveSizeBy(this.config?.get('sizeBy'), this.config?.get('sizeProperty'))

        this.graphCanvas?.setColorBy(colorBy)
        this.graphCanvas?.setSizeBy(sizeBy)
        this.graphCanvas?.setRingBy(resolveOptionalProperty(this.config?.get('ringProperty')))
        this.graphCanvas?.setLabelPrefix(resolveOptionalProperty(this.config?.get('labelProperty')))
        const spacing = this.getNodeSpacing()
        this.graphCanvas?.setNodeSpacing(spacing)
        this.controls?.setSpacingValue(spacing)
        const linkPull = clampLinkPull(this.config?.get('linkPull'))
        this.graphCanvas?.setLinkPull(linkPull)
        this.controls?.setLinkPullValue(linkPull)
        const nodeScale = clampDisplayScale(this.config?.get('nodeScale'))
        const textScale = clampDisplayScale(this.config?.get('textScale'))
        this.graphCanvas?.setNodeScale(nodeScale)
        this.graphCanvas?.setTextScale(textScale)
        const nodeDisplay = parseNodeDisplay(this.config?.get('nodeDisplay'))
        this.graphCanvas?.setNodeDisplay(nodeDisplay)
        this.zoomControls?.setNodeDisplay(nodeDisplay)
        this.controls?.setScaleValue(nodeScale)
        this.controls?.setTextScaleValue(textScale)
        const cardFontSize = clampCardFontSize(this.config?.get('cardFontSize'))
        this.cardLayer?.setFontSize(cardFontSize)
        this.controls?.setCardFontSizeValue(cardFontSize)
        this.graphCanvas?.setShowGroups(this.config?.get('showGroups') !== false)
        this.graphCanvas?.setGroupStrength(parseGroupStrength(this.config?.get('groupStrength')))
        this.readGroupsFromConfig()
        this.updateLegend()

        // Handle preset changes
        const preset = (this.config?.get('preset') as string) || ''
        if (preset && preset !== this.activePreset) {
            this.applyPreset(preset)
        }
        this.activePreset = preset
    }

    private applyPreset(presetKey: string): void {
        const preset: ViewPreset | undefined = VIEW_PRESETS.find((p) => p.key === presetKey)
        if (!preset) return

        for (const [key, value] of Object.entries(preset.config)) {
            this.setConfig(key, value)
        }

        log(`Applied preset: ${preset.name}`, 'debug')
    }

    // ── Legend ─────────────────────────────────────────────────

    private getColorBy(): string {
        return resolveColorBy(this.config?.get('colorBy'), this.config?.get('colorProperty'))
    }

    private updateLegend(): void {
        this.legend?.update(this.getLegendConfig(this.getColorBy()))
    }

    /** One row per value of a generic "color by" property, with its note count */
    private getValueColorSection(colorBy: string): LegendSection {
        const entries: LegendEntry[] = (this.graphCanvas?.getValueColorEntries() ?? []).map(
            (entry) => ({
                color: entry.color,
                label: entry.value,
                detail: String(entry.count)
            })
        )
        return {
            title: `Color — ${this.propertyLabel(colorBy)}`,
            entries:
                entries.length > 0
                    ? entries
                    : [{ color: 'rgba(148, 163, 184, 0.7)', label: 'No values' }]
        }
    }

    /** A property's name as the Base shows it (renamed or formula name), else the raw name */
    private propertyLabel(name: string): string {
        if (!isPropertyId(name)) return name
        return this.config?.getDisplayName(name as BasesPropertyId) ?? name
    }

    /** Legend rows for the size and ring properties, when the view uses them */
    private getPropertyStyleEntries(): LegendEntry[] {
        const entries: LegendEntry[] = []
        const sizeBy = resolveSizeBy(this.config?.get('sizeBy'), this.config?.get('sizeProperty'))
        if (sizeBy !== 'connections' && sizeBy !== 'uniform') {
            entries.push({
                color: 'rgba(148, 163, 184, 0.7)',
                label: `Larger = higher ${this.propertyLabel(sizeBy)}`,
                style: 'dot'
            })
        }
        const ringBy = resolveOptionalProperty(this.config?.get('ringProperty'))
        if (ringBy) {
            entries.push({
                color: RING_COLOR,
                label: `Ring = ${this.propertyLabel(ringBy)}`,
                detail: String(this.graphCanvas?.getRingedCount() ?? 0),
                style: 'ring'
            })
        }
        return entries
    }

    private getLegendConfig(colorBy: string): LegendConfig {
        const sections: LegendSection[] = []

        // Section 1: Node fill color
        sections.push(this.getColorSection(colorBy))

        // Section 2: Node style
        sections.push({
            title: 'Node style',
            entries: [
                {
                    color: 'rgba(34, 197, 94, 0.9)',
                    label: 'Green border = explored',
                    style: 'ring'
                },
                { color: 'rgba(148, 163, 184, 0.7)', label: 'Hollow = unexplored', style: 'ring' },
                {
                    color: 'rgba(168, 85, 247, 0.9)',
                    label: 'Graduated notes',
                    style: 'dot'
                },
                ...this.getPropertyStyleEntries()
            ]
        })

        if (this.groups.length > 0 && this.config?.get('showGroups') !== false) {
            sections.push({
                title: 'Groups (click to zoom)',
                entries: this.groups.map((group) => ({
                    color: group.color,
                    label: group.name,
                    detail: String(this.groupMembers.get(group.id)?.size ?? 0),
                    onClick: () => this.graphCanvas?.zoomToGroup(group.id)
                }))
            })
        }

        return { sections }
    }

    private getColorSection(colorBy: string): LegendSection {
        switch (colorBy) {
            case 'explored':
                return {
                    title: 'Color — explored status',
                    entries: [
                        { color: 'rgba(34, 197, 94, 0.9)', label: 'Explored' },
                        { color: 'rgba(148, 163, 184, 0.7)', label: 'Unexplored' }
                    ]
                }
            case 'confidence':
                return {
                    title: 'Color — confidence',
                    entries: [
                        { color: 'rgba(34, 197, 94, 0.9)', label: 'High' },
                        { color: 'rgba(234, 179, 8, 0.9)', label: 'Medium' },
                        { color: 'rgba(249, 115, 22, 0.9)', label: 'Low' },
                        { color: 'rgba(239, 68, 68, 0.9)', label: 'Uncertain' }
                    ]
                }
            case 'wiki_role':
                return {
                    title: 'Color — wiki role',
                    entries: [
                        { color: 'rgba(59, 130, 246, 0.9)', label: 'Article \u25CB' },
                        { color: 'rgba(168, 85, 247, 0.9)', label: 'Index \u25C7' },
                        { color: 'rgba(20, 184, 166, 0.9)', label: 'Log \u25A1' },
                        { color: 'rgba(234, 179, 8, 0.9)', label: 'Source summary \u2B21' }
                    ]
                }
            case 'maturity':
                return {
                    title: 'Color — maturity',
                    entries: [
                        { color: 'rgba(34, 197, 94, 0.9)', label: 'Mature' },
                        { color: 'rgba(59, 130, 246, 0.9)', label: 'Substantial' },
                        { color: 'rgba(234, 179, 8, 0.9)', label: 'Draft' },
                        { color: 'rgba(249, 115, 22, 0.9)', label: 'Stub' }
                    ]
                }
            case 'created':
                return {
                    title: 'Color — creation date',
                    entries: [
                        { color: 'rgba(34, 197, 94, 0.9)', label: 'Recent' },
                        { color: 'rgba(148, 163, 184, 0.7)', label: 'Older' }
                    ]
                }
            default:
                return this.getValueColorSection(colorBy)
        }
    }

    // ── Graph data ────────────────────────────────────────────

    private rebuildGraph(): void {
        if (!this.data) return
        this.restoreViewState()
        const entries = this.data.data
        const exploredProperty = (this.config?.get('exploredProperty') as string) || 'explored'
        const showExternal = (this.config?.get('showExternalNodes') as boolean) || false
        const showFrontier = (this.config?.get('showFrontier') as boolean) || false
        const exploredFilter = (this.controls?.getFilter() as ExploredFilter) || 'all'
        const maturityProperty = (this.config?.get('maturityProperty') as string) || 'maturity'
        const graduatedNotesProperty =
            (this.config?.get('graduatedNotesProperty') as string) || 'graduated_notes'
        const edgeSource = (this.config?.get('edgeSource') as EdgeSource) || 'all'

        this.currentGraphData = buildGraphData(
            entries,
            this.app.metadataCache,
            exploredProperty,
            showExternal,
            exploredFilter,
            showFrontier,
            maturityProperty,
            graduatedNotesProperty,
            edgeSource
        )

        if (this.selectedNodeId && this.isRevealSelectedNeighborsOn()) {
            this.currentGraphData = revealNeighborhood(
                this.currentGraphData,
                this.selectedNodeId,
                this.app.metadataCache,
                { edgeSource, exploredProperty, maturityProperty, graduatedNotesProperty }
            )
        }

        if (this.currentGraphData.nodes.length === 0) {
            if (!this.viewEl?.querySelector('.gr-empty-state')) {
                this.viewEl?.createDiv({
                    cls: 'gr-empty-state',
                    text: 'No notes to display'
                })
            }
            return
        }
        this.viewEl?.querySelector('.gr-empty-state')?.remove()

        const positions = this.getSavedPositions()
        this.pruneStalePositions(positions)
        this.graphCanvas?.setSavedPositions(positions)
        this.graphCanvas?.setData(this.currentGraphData)
        this.refreshGroupMembers()
        this.refreshReviewState()
        // Values of the "color by" property may have changed
        this.updateLegend()

        // Update stats
        const stats = this.computeStats()
        this.controls?.updateStats(stats)

        // Update side panel with current graph node paths
        const nodePaths = new Set<string>(
            this.currentGraphData.nodes.filter((n) => !n.frontier).map((n) => n.id)
        )
        this.sidePanel?.setGraphNodePaths(nodePaths)
        this.cardLayer?.sync(this.expandedCards)

        // Apply search highlight if active
        if (this.searchQuery) {
            this.applySearchHighlight(this.searchQuery)
        }

        if (this.pendingSelectionRestore) {
            this.pendingSelectionRestore = false
            this.restoreSelection()
        }

        this.openPendingNewNote()
    }

    private computeStats(): GraphStats {
        const nodes = this.currentGraphData.nodes
        const nonExternal = nodes.filter((n) => !n.external && !n.frontier)
        const exploredCount = nonExternal.filter((n) => n.explored).length
        const unexploredCount = nonExternal.filter((n) => !n.explored).length

        const confidenceDistribution: Record<ConfidenceLevel, number> = {
            high: 0,
            medium: 0,
            low: 0,
            uncertain: 0,
            unknown: 0
        }
        const roleDistribution: Record<WikiRole, number> = {
            article: 0,
            index: 0,
            log: 0,
            source_summary: 0,
            unknown: 0
        }
        const maturityDistribution: Record<MaturityLevel, number> = {
            stub: 0,
            draft: 0,
            substantial: 0,
            mature: 0,
            unknown: 0
        }
        let graduatedCount = 0

        for (const n of nonExternal) {
            confidenceDistribution[n.confidence]++
            roleDistribution[n.wikiRole]++
            maturityDistribution[n.maturity]++
            if (n.graduatedNotes.length > 0) graduatedCount++
        }

        const frontierCount = nodes.filter((n) => n.frontier).length
        const total = nonExternal.length
        const coveragePercent = total > 0 ? Math.round((exploredCount / total) * 100) : 0

        return {
            totalNodes: nodes.length,
            totalLinks: this.currentGraphData.links.length,
            exploredCount,
            unexploredCount,
            confidenceDistribution,
            roleDistribution,
            maturityDistribution,
            graduatedCount,
            frontierCount,
            coveragePercent
        }
    }

    // ── Node events ───────────────────────────────────────────

    /**
     * Selects the note; the side panel follows only when it is already open.
     * Clicking the already selected note again opens the panel, after a short
     * wait so the first click of a double-click (expand as card) does not.
     */
    private handleNodeClick(node: GraphNode): void {
        this.contextMenu?.hide()
        this.cancelPendingPanelOpen()
        const wasSelected = this.selectedNodeId === node.id
        this.selectNode(node.id)
        if (this.sidePanel?.isVisible()) {
            // The note that last had the cursor follows the click
            const file = node.frontier ? null : this.app.vault.getAbstractFileByPath(node.id)
            if (this.sidePanel.isLowerActive() && file instanceof TFile) {
                void this.sidePanel.showCompare(file)
                this.saveComparePath(file.path)
            } else {
                void this.sidePanel.showNode(node)
            }
        } else if (wasSelected) {
            this.pendingPanelOpen = window.setTimeout(() => {
                this.pendingPanelOpen = null
                if (this.selectedNodeId === node.id) this.openSidePanel(node)
            }, 500)
        }
    }

    private cancelPendingPanelOpen(): void {
        if (this.pendingPanelOpen !== null) {
            window.clearTimeout(this.pendingPanelOpen)
            this.pendingPanelOpen = null
        }
    }

    // ── Hover preview (Page preview core plugin) ──────────────

    private handleNodeHover(node: GraphNode | null, event: MouseEvent | null): void {
        const popover = this.hoverPopover as unknown as PopoverLike | null
        if (!node) {
            setPopoverOnTarget(popover, false)
            return
        }
        if (node.frontier || !event) return
        this.triggerHoverPreview(node, event)
    }

    /**
     * Same flow as the core graph: hover-link with no target element. Page
     * preview decides whether Mod is required (Settings → Page preview).
     */
    private triggerHoverPreview(node: GraphNode, event: MouseEvent): void {
        if (node.frontier) return
        const popover = this.hoverPopover as unknown as PopoverLike | null
        if (this.lastHoverLink === node.id && isPopoverShown(popover)) {
            setPopoverOnTarget(popover, true)
            return
        }
        this.lastHoverLink = node.id
        this.app.workspace.trigger('hover-link', {
            event,
            source: GRAPH_EXPLORER_VIEW_TYPE,
            hoverParent: this,
            targetEl: null,
            linktext: node.id,
            sourcePath: ''
        })
    }

    private isRevealSelectedNeighborsOn(): boolean {
        return this.config?.get('revealSelectedNeighbors') !== false
    }

    /** Selects a node (or clears with null) and re-reveals neighbors outside the base. */
    private selectNode(nodeId: string | null): void {
        const changed = this.selectedNodeId !== nodeId
        this.selectedNodeId = nodeId
        if (changed) this.setLocal({ selectedNode: nodeId })
        if (changed && this.isRevealSelectedNeighborsOn()) this.rebuildGraph()
        this.graphCanvas?.setSelectedNode(nodeId)
    }

    /** Double-click expands the note into a card on the graph (or collapses it). */
    private handleNodeDoubleClick(node: GraphNode): void {
        this.cancelPendingPanelOpen()
        if (node.frontier) return
        this.setCard(node.id, node.id in this.expandedCards ? null : DEFAULT_CARD_SIZE)
    }

    /** Card header button: show the note in the side panel and collapse its card. */
    private async moveCardToSidePanel(path: string): Promise<void> {
        const node = this.graphCanvas?.getNode(path)
        if (!node) return
        // Save the card's edits first so the panel's editor loads them
        await this.cardLayer?.flushCard(path)
        this.setCard(path, null)
        this.cancelPendingPanelOpen()
        this.selectNode(node.id)
        this.openSidePanel(node)
    }

    /** Expands (size) or collapses (null) a card, then saves the set of cards in the view config. */
    private setCard(path: string, size: CardSize | null): void {
        const next = { ...this.expandedCards }
        if (size) next[path] = size
        else delete next[path]
        this.expandedCards = next
        this.graphCanvas?.setExpandedCards(next)
        this.cardLayer?.sync(next)
        this.setConfig('expandedCards', serializeExpandedCards(next))
    }

    private handleBackgroundClick(): void {
        this.contextMenu?.hide()
        this.selectNode(null)
        this.closeSidePanel()
    }

    private handleNavigateToNode(nodeId: string): void {
        const node = this.currentGraphData.nodes.find((n) => n.id === nodeId)
        if (!node) return
        this.selectNode(node.id)
        this.graphCanvas?.centerOnNode(node)
        this.openSidePanel(node)
    }

    private async handleToggleExplored(node: GraphNode): Promise<void> {
        if (node.frontier) return
        const file = this.app.vault.getAbstractFileByPath(node.id)
        if (!(file instanceof TFile)) return

        const exploredProperty = (this.config?.get('exploredProperty') as string) || 'explored'
        const newExplored = !node.explored

        await setNoteExplored(this.app, file, exploredProperty, newExplored)

        // Update graph node and side panel immediately (optimistic)
        node.explored = newExplored
        this.sidePanel?.updateExploredState(newExplored)

        log(`Toggled explored: ${node.name} -> ${String(newExplored)}`, 'debug')
    }

    private async handleSetMaturity(node: GraphNode, maturity: MaturityLevel): Promise<void> {
        if (node.frontier || node.external) return
        const file = this.app.vault.getAbstractFileByPath(node.id)
        if (!(file instanceof TFile)) return

        const maturityProperty = (this.config?.get('maturityProperty') as string) || 'maturity'
        await setNoteMaturity(this.app, file, maturityProperty, maturity)

        // Optimistic update
        node.maturity = maturity
        this.sidePanel?.updateMaturityState(maturity)

        log(`Set maturity: ${node.name} -> ${maturity}`, 'debug')
    }

    // ── Context menu ──────────────────────────────────────────

    private handleNodeRightClick(node: GraphNode, event: MouseEvent): void {
        this.showContextMenu(event, this.getContextMenuActions(node))
    }

    private handleBackgroundRightClick(
        event: MouseEvent,
        position: { x: number; y: number }
    ): void {
        const group = this.graphCanvas?.groupAt(position)
        if (group) {
            this.showContextMenu(event, this.getGroupMenuActions(group))
            return
        }
        const actions: ContextMenuAction[] = [
            {
                label: 'New note',
                icon: '+',
                callback: () => this.promptNewNote(null, position)
            },
            {
                label: 'New group',
                icon: '\u25CC',
                submenu: [
                    {
                        label: 'From folder\u2026',
                        icon: '\u{1F4C1}',
                        callback: () => this.pickFolderGroup()
                    },
                    {
                        label: 'From tag\u2026',
                        icon: '#',
                        callback: () => this.pickTagGroup()
                    },
                    {
                        label: 'By property value\u2026',
                        icon: '\u2261',
                        callback: () => this.pickPropertyGroups()
                    }
                ]
            }
        ]
        const selected = this.graphCanvas?.getBatchSelectedIds()
        if (selected && selected.size > 0) {
            actions.push({
                label: `Group ${selected.size} selected\u2026`,
                icon: '\u25CC',
                callback: () => this.promptManualGroup([...selected])
            })
        }
        const pinned = Object.keys(this.getSavedPositions()).length
        const centered = this.groups.filter((g) => g.center).length
        if (pinned + centered > 0) {
            actions.push({
                label: `Release all fixed positions (${pinned + centered})`,
                icon: '\u21BA',
                callback: () => this.releaseAllPositions()
            })
        }
        this.showContextMenu(event, actions)
    }

    private showContextMenu(event: MouseEvent, actions: ContextMenuAction[]): void {
        const graphArea = this.viewEl?.querySelector('.gr-graph-area')
        if (!graphArea) return
        const rect = graphArea.getBoundingClientRect()
        this.contextMenu?.show(event.clientX - rect.left, event.clientY - rect.top, actions)
    }

    private getContextMenuActions(node: GraphNode): ContextMenuAction[] {
        const actions: ContextMenuAction[] = []

        actions.push({
            label: 'Open in side panel',
            icon: '\u25E8',
            callback: () => {
                this.selectNode(node.id)
                this.openSidePanel(node)
            }
        })

        if (!node.frontier) {
            actions.push({
                label: 'New linked note',
                icon: '+',
                callback: () => this.promptNewNote(node, null)
            })
            actions.push({
                label: 'Open below in side panel',
                icon: '\u2B13',
                callback: () => this.openInLowerPanel(node)
            })
            const expanded = node.id in this.expandedCards
            actions.push({
                label: expanded ? 'Collapse card' : 'Expand as card',
                icon: expanded ? '\u2715' : '\u25A2',
                callback: () => this.setCard(node.id, expanded ? null : DEFAULT_CARD_SIZE)
            })
        }

        if (!node.external && !node.frontier) {
            actions.push({
                label: node.explored ? 'Mark as unexplored' : 'Mark as explored',
                icon: node.explored ? '\u25CB' : '\u2713',
                callback: () => void this.handleToggleExplored(node)
            })
        }

        if (!node.external && !node.frontier) {
            const maturityLevels: { value: MaturityLevel; label: string; icon: string }[] = [
                { value: 'stub', label: 'Stub', icon: '\u{1F7E0}' },
                { value: 'draft', label: 'Draft', icon: '\u{1F7E1}' },
                { value: 'substantial', label: 'Substantial', icon: '\u{1F535}' },
                { value: 'mature', label: 'Mature', icon: '\u{1F7E2}' }
            ]
            actions.push({
                label: 'Set maturity',
                icon: '\u25D4',
                submenu: maturityLevels.map((level) => ({
                    label: level.label,
                    icon: level.icon,
                    callback: () => void this.handleSetMaturity(node, level.value),
                    disabled: node.maturity === level.value
                }))
            })
        }

        if (!node.frontier) {
            actions.push({
                label: 'Groups',
                icon: '\u25CC',
                submenu: [
                    ...this.groups.map((group) => {
                        const member = this.groupMembers.get(group.id)?.has(node.id) ?? false
                        return {
                            label: member ? `Remove from ${group.name}` : `Add to ${group.name}`,
                            icon: member ? '\u2713' : '+',
                            callback: () => this.setNodesInGroup(group.id, [node.id], !member)
                        }
                    }),
                    {
                        label: 'New group with this note\u2026',
                        icon: '\u25CC',
                        callback: () => this.promptManualGroup([node.id])
                    }
                ]
            })
            actions.push({
                label: 'Copy wikilink',
                icon: '\u{1F4CB}',
                callback: () => {
                    const name = node.name
                    void navigator.clipboard.writeText(`[[${name}]]`)
                }
            })
        }

        return actions
    }

    // ── Groups ────────────────────────────────────────────────

    /** Reads `canvasGroups` when it changed outside this view (or on first load). */
    private readGroupsFromConfig(): void {
        const raw = this.config?.get('canvasGroups')
        const text = typeof raw === 'string' ? raw : ''
        if (text === this.groupsRaw) return
        this.groupsRaw = text
        this.groups = parseCanvasGroups(text)
        this.refreshGroupMembers()
    }

    private saveGroups(next: CanvasGroup[]): void {
        this.groups = next
        this.groupsRaw = serializeCanvasGroups(next)
        this.setConfig('canvasGroups', this.groupsRaw)
        this.refreshGroupMembers()
        this.updateLegend()
    }

    private refreshGroupMembers(): void {
        this.groupMembers = resolveGroupMembers(this.groups, this.currentGraphData.nodes)
        this.graphCanvas?.setGroups(this.groups, this.groupMembers)
    }

    private updateGroup(id: string, change: (group: CanvasGroup) => CanvasGroup): void {
        this.saveGroups(this.groups.map((g) => (g.id === id ? change(g) : g)))
    }

    private addGroup(name: string, rule: GroupRule, include: string[] = []): void {
        if (hasSameRule(this.groups, rule)) {
            new Notice('That group already exists')
            return
        }
        this.saveGroups([...this.groups, createGroup(this.groups, name, rule, include)])
    }

    private promptManualGroup(ids: string[]): void {
        new TextPromptModal(this.app, 'New group', '', (name) => {
            this.addGroup(name, { kind: 'manual' }, ids)
            this.graphCanvas?.clearBatchSelection()
        }).open()
    }

    private pickFolderGroup(): void {
        const folders = this.app.vault
            .getAllFolders(false)
            .map((f) => f.path)
            .sort((a, b) => a.localeCompare(b))
        new StringSuggestModal(this.app, folders, 'Folder for the group', (folder) =>
            this.addGroup('', { kind: 'folder', folder })
        ).open()
    }

    private pickTagGroup(): void {
        const tags = new Set<string>()
        for (const node of this.currentGraphData.nodes) {
            if (!node.frontier) for (const t of noteTags(node)) tags.add(t)
        }
        if (tags.size === 0) {
            new Notice('No tags on the notes in this graph')
            return
        }
        new StringSuggestModal(
            this.app,
            [...tags].sort((a, b) => a.localeCompare(b)),
            'Tag for the group (nested tags are included)',
            (tag) => this.addGroup('', { kind: 'tag', tag })
        ).open()
    }

    private pickPropertyGroups(): void {
        const keys = new Set<string>()
        for (const node of this.currentGraphData.nodes) {
            if (node.frontier) continue
            for (const key of Object.keys(node.frontmatter)) keys.add(key)
        }
        if (keys.size === 0) {
            new Notice('No properties on the notes in this graph')
            return
        }
        new StringSuggestModal(
            this.app,
            [...keys].sort((a, b) => a.localeCompare(b)),
            'Property: one group per value',
            (property) => {
                const created = groupsByPropertyValues(
                    this.groups,
                    property,
                    this.currentGraphData.nodes
                )
                if (created.length === 0) {
                    new Notice(`No new values of ${property} to group`)
                    return
                }
                this.saveGroups([...this.groups, ...created])
                new Notice(`${created.length} groups by ${property}`)
            }
        ).open()
    }

    /** Adds notes to a group or takes them out, keeping the rule's own matches as exclusions. */
    private setNodesInGroup(groupId: string, ids: string[], add: boolean): void {
        const byId = new Map(this.currentGraphData.nodes.map((n) => [n.id, n]))
        this.updateGroup(groupId, (group) => {
            let g = group
            for (const id of ids) {
                const node = byId.get(id)
                const matches = node ? groupRuleMatches(group, node) : false
                g = add ? addToGroup(g, id, matches) : removeFromGroup(g, id, matches)
            }
            return g
        })
    }

    private getGroupMenuActions(group: CanvasGroup): ContextMenuAction[] {
        const members = this.groupMembers.get(group.id) ?? new Set<string>()
        const actions: ContextMenuAction[] = [
            {
                label: 'Rename\u2026',
                icon: '\u270E',
                callback: () =>
                    new TextPromptModal(this.app, 'Rename group', group.name, (name) =>
                        this.updateGroup(group.id, (g) => ({ ...g, name }))
                    ).open()
            },
            {
                label: 'Color',
                icon: '\u25CF',
                submenu: VALUE_PALETTE.map((color, i) => ({
                    label: PALETTE_NAMES[i] ?? color,
                    icon: color === group.color ? '\u2713' : '\u25CF',
                    disabled: color === group.color,
                    callback: () => this.updateGroup(group.id, (g) => ({ ...g, color }))
                }))
            },
            {
                label: 'Select members',
                icon: '\u2611',
                callback: () => this.graphCanvas?.setBatchSelection(members)
            },
            {
                label: 'Zoom to group',
                icon: '\u2922',
                callback: () => this.graphCanvas?.zoomToGroup(group.id)
            }
        ]
        const saved = this.getSavedPositions()
        const pinnedCount = [...members].filter((id) => id in saved).length
        if (pinnedCount > 0) {
            actions.push({
                label: `Unpin members (${pinnedCount})`,
                icon: '\u{1F4CC}',
                callback: () => this.unpinNodes(members)
            })
        }
        if (group.center) {
            actions.push({
                label: 'Release position',
                icon: '\u21BA',
                callback: () =>
                    this.updateGroup(group.id, (g) => {
                        const { center: _center, ...rest } = g
                        return rest
                    })
            })
        }
        const selected = this.graphCanvas?.getBatchSelectedIds()
        if (selected && selected.size > 0) {
            actions.push({
                label: `Add ${selected.size} selected`,
                icon: '+',
                callback: () => {
                    this.setNodesInGroup(group.id, [...selected], true)
                    this.graphCanvas?.clearBatchSelection()
                }
            })
        }
        actions.push({
            label: 'Remove group (keeps notes)',
            icon: '\u2715',
            callback: () => {
                if (this.graphCanvas?.getFocusedGroupId() === group.id) {
                    this.graphCanvas.setFocusedGroup(null)
                }
                this.saveGroups(this.groups.filter((g) => g.id !== group.id))
            }
        })
        return actions
    }

    private showBatchGroupMenu(event: MouseEvent): void {
        const selected = [...(this.graphCanvas?.getBatchSelectedIds() ?? [])]
        if (selected.length === 0) return
        this.showContextMenu(event, [
            {
                label: 'New group\u2026',
                icon: '\u25CC',
                callback: () => this.promptManualGroup(selected)
            },
            ...this.groups.map((group) => ({
                label: `Add to ${group.name}`,
                icon: '+',
                callback: () => {
                    this.setNodesInGroup(group.id, selected, true)
                    this.graphCanvas?.clearBatchSelection()
                }
            }))
        ])
    }

    /** Unpins every note and releases every group's saved center, so the forces lay out everything again. */
    private releaseAllPositions(): void {
        const ids = Object.keys(this.getSavedPositions())
        if (ids.length > 0) {
            this.graphCanvas?.unpinNodes(ids)
            this.setConfig('nodePositions', JSON.stringify({}))
        }
        const { groups, released } = withoutCenters(this.groups)
        if (released > 0) this.saveGroups(groups)
        new Notice(
            `Released ${ids.length} note${ids.length === 1 ? '' : 's'} and ${released} group${released === 1 ? '' : 's'}`
        )
    }

    /** Drops the saved positions of the given notes so the layout places them again. */
    private unpinNodes(ids: Iterable<string>): void {
        const list = [...ids]
        const { positions, removed } = withoutPositions(this.getSavedPositions(), list)
        if (removed === 0) return
        this.graphCanvas?.unpinNodes(list)
        this.setConfig('nodePositions', JSON.stringify(positions))
        new Notice(`Unpinned ${removed} note${removed === 1 ? '' : 's'}`)
    }

    private handleGroupDragEnd(
        groupId: string,
        center: { x: number; y: number },
        pinned: Record<string, { x: number; y: number }>
    ): void {
        if (Object.keys(pinned).length > 0) {
            this.setConfig(
                'nodePositions',
                JSON.stringify({ ...this.getSavedPositions(), ...pinned })
            )
        }
        this.updateGroup(groupId, (g) => ({ ...g, center }))
    }

    // ── New notes ─────────────────────────────────────────────

    /** Review state on the graph: the reviewed and done badges. */
    private refreshReviewState(): void {
        const review = this.plugin.noteReview
        const reviewed = new Set<string>()
        const done = new Set<string>()
        for (const node of this.currentGraphData.nodes) {
            if (node.frontier || node.external) continue
            if (review.isDone(node.id)) done.add(node.id)
            else if (review.isRecentlyReviewed(node.id)) reviewed.add(node.id)
        }
        this.graphCanvas?.setReviewState(reviewed, done)
    }

    /** Selects a random note on this graph that is due for review and shows it in the side panel. */
    private openRandomReview(skipId: string | null = null): void {
        const review = this.plugin.noteReview
        const node = pickReviewNode(
            this.currentGraphData.nodes,
            (p) => review.isCandidate(p),
            skipId
        )
        if (!node) {
            new Notice('No note on this graph is due for review')
            return
        }
        this.reviewingId = node.id
        this.handleNavigateToNode(node.id)
    }

    private async markReviewed(file: TFile): Promise<void> {
        const reviewing = this.reviewingId === file.path
        await this.plugin.noteReview.markReviewed(file)
        if (reviewing) this.openRandomReview(file.path)
    }

    private async markDone(file: TFile): Promise<void> {
        const reviewing = this.reviewingId === file.path
        await this.plugin.noteReview.setDone(file, true)
        if (reviewing) this.openRandomReview(file.path)
    }

    private async archiveNote(file: TFile): Promise<void> {
        const from = file.path
        const reviewing = this.reviewingId === from
        if (!(await this.plugin.noteReview.archive(file))) return
        if (reviewing) {
            this.openRandomReview(from)
        } else if (this.selectedNodeId === from) {
            this.closeSidePanel()
            this.selectNode(null)
        }
    }

    /** Deletes through Obsidian's confirm dialog (follows the "Confirm file deletion" setting). */
    private async deleteNote(file: TFile): Promise<void> {
        const confirmed = await this.app.fileManager.promptForDeletion(file)
        if (!confirmed) return
        // The API docs only promise the prompt, not the deletion
        if (this.app.vault.getAbstractFileByPath(file.path)) {
            await this.app.fileManager.trashFile(file)
        }
        if (this.selectedNodeId === file.path) {
            this.closeSidePanel()
            this.selectNode(null)
        }
    }

    /** The selected note, unless it is unresolved or open as a card (the card covers it). */
    private getQuickAddTarget(): string | null {
        const id = this.selectedNodeId
        if (!id || id in this.expandedCards) return null
        const node = this.currentGraphData.nodes.find((n) => n.id === id)
        return node && !node.frontier ? id : null
    }

    /** Asks for a name, then creates the note; `from` gets a link to it, `position` pins it. */
    private promptNewNote(from: GraphNode | null, position: { x: number; y: number } | null): void {
        const heading = from ? `New note linked from ${from.name}` : 'New note'
        new NewNoteModal(this.app, heading, (name) => {
            void this.createNote(name, from, position)
        }).open()
    }

    private async createNote(
        name: string,
        from: GraphNode | null,
        position: { x: number; y: number } | null
    ): Promise<void> {
        const folder =
            (await this.newNoteFolder()) ?? this.app.fileManager.getNewFileParent('').path
        if (folder !== '/' && !this.app.vault.getFolderByPath(folder)) {
            await this.app.vault.createFolder(folder)
        }
        const path = availableNotePath(
            folder,
            name,
            (p) => this.app.vault.getAbstractFileByPath(p) !== null
        )
        let file: TFile
        try {
            file = await this.app.vault.create(path, '')
        } catch (error) {
            log(`Could not create ${path}`, 'error', error)
            new Notice(`Could not create ${path}`)
            return
        }

        if (position) this.handleNodeDragEnd(file.path, position.x, position.y)

        const source = from ? this.app.vault.getAbstractFileByPath(from.id) : null
        if (source instanceof TFile) {
            const link = this.app.fileManager.generateMarkdownLink(file, source.path)
            await this.app.vault.process(source, (content) => appendLine(content, link))
        }

        this.pendingNewNotePath = file.path
        this.openPendingNewNote()
    }

    /** Folder the base asks new notes to go to (see newNoteFolderFromBase), if any. */
    private async newNoteFolder(): Promise<string | null> {
        const baseFile = this.findBaseFile()
        if (!baseFile) return null
        try {
            return newNoteFolderFromBase(parseYaml(await this.app.vault.cachedRead(baseFile)))
        } catch (error) {
            log(`Could not read ${baseFile.path}`, 'warn', error)
            return null
        }
    }

    /** The .base file whose tab holds this view; null for a base embedded in a note. */
    private findBaseFile(): TFile | null {
        let found: TFile | null = null
        this.app.workspace.iterateAllLeaves((leaf) => {
            const file = (leaf.view as { file?: unknown }).file
            if (
                !found &&
                file instanceof TFile &&
                file.extension === 'base' &&
                leaf.view.containerEl.contains(this.containerEl)
            ) {
                found = file
            }
        })
        return found
    }

    /** Selects the just-created note and opens it in the side panel once it is in the graph. */
    private openPendingNewNote(): void {
        const path = this.pendingNewNotePath
        if (!path || !this.currentGraphData.nodes.some((n) => n.id === path)) return
        this.pendingNewNotePath = null
        this.selectNode(path)
        const node = this.currentGraphData.nodes.find((n) => n.id === path)
        if (node) this.openSidePanel(node)
    }

    // ── Batch operations ──────────────────────────────────────

    private handleBatchSelectionChange(selectedIds: Set<string>): void {
        this.controls?.setBatchSelectionCount(selectedIds.size)
    }

    // ── Node positions ───────────────────────────────────────

    private handleNodeDragEnd(nodeId: string, x: number, y: number): void {
        const positions = this.getSavedPositions()
        positions[nodeId] = { x, y }
        this.setConfig('nodePositions', JSON.stringify(positions))
    }

    private getSavedPositions(): Record<string, { x: number; y: number }> {
        const raw = this.config?.get('nodePositions') as string | undefined
        if (!raw) return {}
        try {
            return JSON.parse(raw) as Record<string, { x: number; y: number }>
        } catch {
            return {}
        }
    }

    private pruneStalePositions(positions: Record<string, { x: number; y: number }>): void {
        let changed = false
        for (const path of Object.keys(positions)) {
            if (!this.app.vault.getAbstractFileByPath(path)) {
                delete positions[path]
                changed = true
            }
        }
        if (changed) {
            this.setConfig('nodePositions', JSON.stringify(positions))
        }
    }

    private async handleBatchToggleExplored(): Promise<void> {
        const selectedIds = this.graphCanvas?.getBatchSelectedIds()
        if (!selectedIds || selectedIds.size === 0) return

        const exploredProperty = (this.config?.get('exploredProperty') as string) || 'explored'

        for (const nodeId of selectedIds) {
            const node = this.currentGraphData.nodes.find((n) => n.id === nodeId)
            if (!node || node.frontier || node.external) continue

            const file = this.app.vault.getAbstractFileByPath(nodeId)
            if (!(file instanceof TFile)) continue

            const newExplored = !node.explored
            await setNoteExplored(this.app, file, exploredProperty, newExplored)
        }

        this.graphCanvas?.clearBatchSelection()
        log(`Batch toggled explored for ${selectedIds.size} nodes`, 'debug')
    }

    private async handleBatchSetMaturity(maturity: MaturityLevel): Promise<void> {
        const selectedIds = this.graphCanvas?.getBatchSelectedIds()
        if (!selectedIds || selectedIds.size === 0) return

        const maturityProperty = (this.config?.get('maturityProperty') as string) || 'maturity'

        for (const nodeId of selectedIds) {
            const node = this.currentGraphData.nodes.find((n) => n.id === nodeId)
            if (!node || node.frontier || node.external) continue

            const file = this.app.vault.getAbstractFileByPath(nodeId)
            if (!(file instanceof TFile)) continue

            await setNoteMaturity(this.app, file, maturityProperty, maturity)
            node.maturity = maturity
        }

        this.graphCanvas?.clearBatchSelection()
        log(`Batch set maturity to ${maturity} for ${selectedIds.size} nodes`, 'debug')
    }

    // ── Keyboard navigation ───────────────────────────────────

    private handleKeyDown(e: KeyboardEvent): void {
        // Don't capture when typing in search
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
            return
        }
        // Don't capture while typing in the side panel editor (Tab, Enter, arrows, Escape)
        if (e.target instanceof HTMLElement && e.target.closest('.gr-side-panel, .gr-card')) {
            return
        }

        switch (e.key) {
            case 'Tab':
                e.preventDefault()
                if (e.shiftKey) {
                    this.graphCanvas?.focusPrevNode()
                } else {
                    this.graphCanvas?.focusNextNode()
                }
                break
            case 'Enter':
                e.preventDefault()
                if (e.shiftKey) {
                    this.graphCanvas?.toggleBatchSelectFocused()
                } else {
                    this.graphCanvas?.selectFocusedNode()
                }
                break
            case 'Escape':
                e.preventDefault()
                this.contextMenu?.hide()
                this.handleBackgroundClick()
                this.graphCanvas?.clearFocus()
                this.graphCanvas?.setFocusedGroup(null)
                this.graphCanvas?.clearBatchSelection()
                break
            case 'ArrowUp':
            case 'ArrowDown':
            case 'ArrowLeft':
            case 'ArrowRight':
                e.preventDefault()
                this.graphCanvas?.focusConnectedNode(e.key)
                break
        }
    }

    // ── Search ────────────────────────────────────────────────

    private handleSearchChange(query: string): void {
        this.searchQuery = query
        this.applySearchHighlight(query)
    }

    private applySearchHighlight(query: string): void {
        if (!query.trim()) {
            this.graphCanvas?.setSearchHighlight(new Set())
            return
        }
        const lowerQuery = query.toLowerCase()
        const matchIds = new Set<string>(
            this.currentGraphData.nodes
                .filter((n) => n.name.toLowerCase().includes(lowerQuery))
                .map((n) => n.id)
        )
        this.graphCanvas?.setSearchHighlight(matchIds)
    }
}
