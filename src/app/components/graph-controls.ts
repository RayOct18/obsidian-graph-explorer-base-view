import { Component, debounce } from 'obsidian'
import { DEFAULT_SETTINGS } from '../types/plugin-settings.intf'
import {
    DISPLAY_SCALE_DEFAULT,
    LINK_PULL_DEFAULT,
    LINK_PULL_MAX,
    LINK_PULL_MIN,
    LINK_PULL_STEP
} from '../types/graph-types'
import {
    CARD_FONT_SIZE_DEFAULT,
    CARD_FONT_SIZE_MAX,
    CARD_FONT_SIZE_MIN
} from '../utils/expanded-cards'
import type { Debouncer } from 'obsidian'
import type {
    ExploredFilter,
    GraphStats,
    ConfidenceLevel,
    MaturityLevel
} from '../types/graph-types'
import { NODE_SPACING_MAX, NODE_SPACING_MIN, NODE_SPACING_STEP } from '../types/graph-types'

export interface GraphControlsCallbacks {
    onSearchChange: (query: string) => void
    onExploredFilterChange: (filter: ExploredFilter) => void
    onBatchToggleExplored: () => void
    onBatchSetMaturity: (maturity: MaturityLevel) => void
    /** Make a group from the batch selection, or add it to a group */
    onBatchGroup: (event: MouseEvent) => void
    onNodeSpacingChange: (spacing: number) => void
    onLinkPullChange: (pull: number) => void
    onNodeScaleChange: (scale: number) => void
    onTextScaleChange: (scale: number) => void
    /** Text size inside expanded cards, in px */
    onCardFontSizeChange: (size: number) => void
    onResetSliders: () => void
}

/**
 * Overlay controls for search, filtering, and stats on the graph.
 */
export class GraphControls extends Component {
    private controlsEl: HTMLElement
    private bodyEl: HTMLElement
    private statsEl: HTMLElement
    private progressEl: HTMLElement
    private batchActionsEl: HTMLElement
    private searchInput: HTMLInputElement
    private spacingSlider: HTMLInputElement
    private spacingValue: HTMLSpanElement
    private linkSlider: HTMLInputElement
    private linkValue: HTMLSpanElement
    private scaleSlider: HTMLInputElement
    private scaleValue: HTMLSpanElement
    private textSlider: HTMLInputElement
    private textValue: HTMLSpanElement
    private cardFontSlider: HTMLInputElement
    private cardFontValue: HTMLSpanElement
    private callbacks: GraphControlsCallbacks
    private currentFilter: ExploredFilter = 'all'
    private debouncedSearch: Debouncer<[string], void>
    private collapsed = false

    constructor(containerEl: HTMLElement, callbacks: GraphControlsCallbacks) {
        super()
        this.callbacks = callbacks
        this.debouncedSearch = debounce((query: string) => {
            this.callbacks.onSearchChange(query)
        }, 300)

        this.controlsEl = containerEl.createDiv({ cls: 'gr-controls' })

        // Header with collapse toggle
        const header = this.controlsEl.createDiv({ cls: 'gr-controls__header' })
        header.createSpan({ text: 'Graph', cls: 'gr-controls__header-title' })
        const collapseBtn = header.createEl('button', {
            cls: 'gr-controls__collapse-btn clickable-icon',
            attr: { 'title': 'Toggle controls', 'aria-label': 'Toggle controls' }
        })
        collapseBtn.textContent = '\u25B2'
        header.addEventListener('click', () => {
            this.collapsed = !this.collapsed
            this.bodyEl.toggleClass('gr-controls__body--hidden', this.collapsed)
            collapseBtn.textContent = this.collapsed ? '\u25BC' : '\u25B2'
        })

        // Collapsible body
        this.bodyEl = this.controlsEl.createDiv({ cls: 'gr-controls__body' })

        // Search
        const searchSection = this.bodyEl.createDiv({ cls: 'gr-controls__search' })
        this.searchInput = searchSection.createEl('input', {
            type: 'search',
            placeholder: 'Search notes...',
            cls: 'gr-controls__search-input'
        })

        // Stats
        this.statsEl = this.bodyEl.createDiv({ cls: 'gr-controls__stats' })

        // Progress bar
        this.progressEl = this.bodyEl.createDiv({ cls: 'gr-controls__progress' })

        // Sliders
        const slidersSection = this.bodyEl.createDiv({ cls: 'gr-controls__sliders' })

        // Spacing slider
        const spacingRow = slidersSection.createDiv({ cls: 'gr-controls__slider-row' })
        spacingRow.createSpan({ text: 'Spacing', cls: 'gr-controls__slider-label' })
        this.spacingValue = spacingRow.createSpan({
            cls: 'gr-controls__slider-value gr-controls__slider-value--hidden'
        })
        this.spacingSlider = spacingRow.createEl('input', {
            type: 'range',
            cls: 'gr-controls__slider',
            attr: {
                min: String(NODE_SPACING_MIN),
                max: String(NODE_SPACING_MAX),
                step: String(NODE_SPACING_STEP),
                title: 'Node spacing'
            }
        })
        this.spacingSlider.value = String(DEFAULT_SETTINGS.nodeSpacing)

        // Link pull slider: how tightly linked notes cluster
        const linkRow = slidersSection.createDiv({ cls: 'gr-controls__slider-row' })
        linkRow.createSpan({ text: 'Link', cls: 'gr-controls__slider-label' })
        this.linkValue = linkRow.createSpan({
            cls: 'gr-controls__slider-value gr-controls__slider-value--hidden'
        })
        this.linkSlider = linkRow.createEl('input', {
            type: 'range',
            cls: 'gr-controls__slider',
            attr: {
                min: String(LINK_PULL_MIN),
                max: String(LINK_PULL_MAX),
                step: String(LINK_PULL_STEP),
                title: 'Link pull: how tightly linked notes cluster'
            }
        })
        this.linkSlider.value = String(LINK_PULL_DEFAULT)

        // Scale slider
        const scaleRow = slidersSection.createDiv({ cls: 'gr-controls__slider-row' })
        scaleRow.createSpan({ text: 'Size', cls: 'gr-controls__slider-label' })
        this.scaleValue = scaleRow.createSpan({
            cls: 'gr-controls__slider-value gr-controls__slider-value--hidden'
        })
        this.scaleSlider = scaleRow.createEl('input', {
            type: 'range',
            cls: 'gr-controls__slider',
            attr: { min: '20', max: '300', step: '10', title: 'Node size' }
        })
        this.scaleSlider.value = String(DISPLAY_SCALE_DEFAULT)

        // Text scale slider
        const textRow = slidersSection.createDiv({ cls: 'gr-controls__slider-row' })
        textRow.createSpan({ text: 'Text', cls: 'gr-controls__slider-label' })
        this.textValue = textRow.createSpan({
            cls: 'gr-controls__slider-value gr-controls__slider-value--hidden'
        })
        this.textSlider = textRow.createEl('input', {
            type: 'range',
            cls: 'gr-controls__slider',
            attr: { min: '20', max: '300', step: '10', title: 'Label size' }
        })
        this.textSlider.value = String(DISPLAY_SCALE_DEFAULT)

        // Card text size slider (px)
        const cardFontRow = slidersSection.createDiv({ cls: 'gr-controls__slider-row' })
        cardFontRow.createSpan({ text: 'Card', cls: 'gr-controls__slider-label' })
        this.cardFontValue = cardFontRow.createSpan({
            cls: 'gr-controls__slider-value gr-controls__slider-value--hidden'
        })
        this.cardFontSlider = cardFontRow.createEl('input', {
            type: 'range',
            cls: 'gr-controls__slider',
            attr: {
                min: String(CARD_FONT_SIZE_MIN),
                max: String(CARD_FONT_SIZE_MAX),
                step: '1',
                title: 'Card text size'
            }
        })
        this.cardFontSlider.value = String(CARD_FONT_SIZE_DEFAULT)

        const resetBtn = slidersSection.createEl('button', {
            text: 'Reset',
            cls: 'gr-controls__slider-reset',
            attr: { title: 'Reset spacing, link, size, text and card sliders to their defaults' }
        })
        this.registerDomEvent(resetBtn, 'click', () => {
            this.callbacks.onResetSliders()
        })

        // Explored filter
        const filterSection = this.bodyEl.createDiv({ cls: 'gr-controls__filter' })
        filterSection.createDiv({ cls: 'gr-controls__filter-label', text: 'Show:' })
        const filterBtns = filterSection.createDiv({ cls: 'gr-controls__filter-buttons' })

        const filters: { key: ExploredFilter; label: string; tooltip: string }[] = [
            { key: 'all', label: 'All', tooltip: 'Show all notes' },
            { key: 'explored', label: 'Explored', tooltip: 'Show only explored notes' },
            { key: 'unexplored', label: 'New', tooltip: 'Show only unexplored notes' }
        ]

        for (const f of filters) {
            const btn = filterBtns.createEl('button', {
                text: f.label,
                cls: `gr-controls__filter-btn${f.key === 'all' ? ' gr-controls__filter-btn--active' : ''}`,
                attr: { 'data-filter': f.key, 'title': f.tooltip }
            })
            this.registerDomEvent(btn, 'click', () => {
                this.setFilter(f.key)
            })
        }

        // Batch actions (hidden by default)
        this.batchActionsEl = this.bodyEl.createDiv({
            cls: 'gr-controls__batch gr-controls__batch--hidden'
        })
        const batchToggleBtn = this.batchActionsEl.createEl('button', {
            text: 'Toggle explored',
            cls: 'gr-controls__batch-btn',
            attr: { title: 'Toggle explored status on all selected nodes' }
        })
        this.registerDomEvent(batchToggleBtn, 'click', () => {
            this.callbacks.onBatchToggleExplored()
        })

        const batchGroupBtn = this.batchActionsEl.createEl('button', {
            text: 'Group\u2026',
            cls: 'gr-controls__batch-btn',
            attr: { title: 'Make a group of the selected nodes, or add them to a group' }
        })
        this.registerDomEvent(batchGroupBtn, 'click', (e) => {
            this.callbacks.onBatchGroup(e)
        })

        const batchMaturitySelect = this.batchActionsEl.createEl('select', {
            cls: 'gr-controls__batch-maturity-select',
            attr: { title: 'Set maturity level on all selected nodes' }
        })
        batchMaturitySelect.createEl('option', { text: 'Set maturity\u2026', value: '' })
        const levels: { value: MaturityLevel; label: string }[] = [
            { value: 'stub', label: 'Stub' },
            { value: 'draft', label: 'Draft' },
            { value: 'substantial', label: 'Substantial' },
            { value: 'mature', label: 'Mature' }
        ]
        for (const level of levels) {
            batchMaturitySelect.createEl('option', { text: level.label, value: level.value })
        }
        this.registerDomEvent(batchMaturitySelect, 'change', () => {
            const val = batchMaturitySelect.value as MaturityLevel
            if (val) {
                this.callbacks.onBatchSetMaturity(val)
                batchMaturitySelect.value = ''
            }
        })
    }

    override onload(): void {
        this.registerDomEvent(this.searchInput, 'input', () => {
            this.debouncedSearch(this.searchInput.value)
        })

        // Spacing slider — show value while dragging
        this.registerDomEvent(this.spacingSlider, 'input', () => {
            const val = parseInt(this.spacingSlider.value, 10)
            this.spacingValue.textContent = String(val)
            this.spacingValue.removeClass('gr-controls__slider-value--hidden')
            this.callbacks.onNodeSpacingChange(val)
        })
        this.registerDomEvent(this.spacingSlider, 'change', () => {
            window.setTimeout(() => {
                this.spacingValue.addClass('gr-controls__slider-value--hidden')
            }, 800)
        })

        // Link pull slider — show value while dragging
        this.registerDomEvent(this.linkSlider, 'input', () => {
            const val = parseInt(this.linkSlider.value, 10)
            this.linkValue.textContent = `${val}%`
            this.linkValue.removeClass('gr-controls__slider-value--hidden')
            this.callbacks.onLinkPullChange(val)
        })
        this.registerDomEvent(this.linkSlider, 'change', () => {
            window.setTimeout(() => {
                this.linkValue.addClass('gr-controls__slider-value--hidden')
            }, 800)
        })

        // Scale slider — show value while dragging
        this.registerDomEvent(this.scaleSlider, 'input', () => {
            const val = parseInt(this.scaleSlider.value, 10)
            this.scaleValue.textContent = `${val}%`
            this.scaleValue.removeClass('gr-controls__slider-value--hidden')
            this.callbacks.onNodeScaleChange(val)
        })
        this.registerDomEvent(this.scaleSlider, 'change', () => {
            window.setTimeout(() => {
                this.scaleValue.addClass('gr-controls__slider-value--hidden')
            }, 800)
        })

        // Text slider — show value while dragging
        this.registerDomEvent(this.textSlider, 'input', () => {
            const val = parseInt(this.textSlider.value, 10)
            this.textValue.textContent = `${val}%`
            this.textValue.removeClass('gr-controls__slider-value--hidden')
            this.callbacks.onTextScaleChange(val)
        })
        this.registerDomEvent(this.textSlider, 'change', () => {
            window.setTimeout(() => {
                this.textValue.addClass('gr-controls__slider-value--hidden')
            }, 800)
        })

        // Card text slider — show value while dragging
        this.registerDomEvent(this.cardFontSlider, 'input', () => {
            const val = parseInt(this.cardFontSlider.value, 10)
            this.cardFontValue.textContent = `${val}px`
            this.cardFontValue.removeClass('gr-controls__slider-value--hidden')
            this.callbacks.onCardFontSizeChange(val)
        })
        this.registerDomEvent(this.cardFontSlider, 'change', () => {
            window.setTimeout(() => {
                this.cardFontValue.addClass('gr-controls__slider-value--hidden')
            }, 800)
        })
    }

    override onunload(): void {
        this.controlsEl.remove()
    }

    updateStats(stats: GraphStats): void {
        this.statsEl.empty()
        this.statsEl.createSpan({
            text: `${stats.totalNodes} notes`,
            cls: 'gr-controls__stat'
        })
        this.statsEl.createSpan({
            text: `${stats.totalLinks} links`,
            cls: 'gr-controls__stat'
        })
        this.statsEl.createSpan({
            text: `${stats.exploredCount}/${stats.exploredCount + stats.unexploredCount} explored`,
            cls: 'gr-controls__stat'
        })
        if (stats.frontierCount > 0) {
            this.statsEl.createSpan({
                text: `${stats.frontierCount} frontier`,
                cls: 'gr-controls__stat gr-controls__stat--frontier'
            })
        }

        this.progressEl.empty()
        if (stats.exploredCount + stats.unexploredCount > 0) {
            const barContainer = this.progressEl.createDiv({
                cls: 'gr-controls__progress-bar'
            })
            const fill = barContainer.createDiv({
                cls: 'gr-controls__progress-fill'
            })
            fill.style.width = `${stats.coveragePercent}%`
            this.progressEl.createSpan({
                text: `${stats.coveragePercent}% explored`,
                cls: 'gr-controls__progress-label'
            })
            this.renderConfidenceDistribution(stats)
            this.renderMaturityDistribution(stats)
        }
    }

    private renderConfidenceDistribution(stats: GraphStats): void {
        const confidenceLevels: ConfidenceLevel[] = ['high', 'medium', 'low', 'uncertain']
        const hasAnyConfidence = confidenceLevels.some((c) => stats.confidenceDistribution[c] > 0)
        if (!hasAnyConfidence) return

        const distEl = this.progressEl.createDiv({
            cls: 'gr-controls__confidence-dist'
        })
        for (const level of confidenceLevels) {
            const count = stats.confidenceDistribution[level]
            if (count > 0) {
                distEl.createSpan({
                    text: `${count}`,
                    cls: `gr-controls__confidence-dot gr-controls__confidence-dot--${level}`,
                    attr: { title: `${level}: ${count}` }
                })
            }
        }
    }

    private renderMaturityDistribution(stats: GraphStats): void {
        const maturityLevels: MaturityLevel[] = ['mature', 'substantial', 'draft', 'stub']
        const hasAnyMaturity = maturityLevels.some((m) => stats.maturityDistribution[m] > 0)
        if (!hasAnyMaturity) return

        const distEl = this.progressEl.createDiv({
            cls: 'gr-controls__maturity-dist'
        })
        for (const level of maturityLevels) {
            const count = stats.maturityDistribution[level]
            if (count > 0) {
                distEl.createSpan({
                    text: `${count}`,
                    cls: `gr-controls__maturity-dot gr-controls__maturity-dot--${level}`,
                    attr: { title: `${level}: ${count}` }
                })
            }
        }
        if (stats.graduatedCount > 0) {
            distEl.createSpan({
                text: `${stats.graduatedCount}`,
                cls: 'gr-controls__maturity-dot gr-controls__maturity-dot--graduated',
                attr: { title: `graduated: ${stats.graduatedCount}` }
            })
        }
    }

    setFilter(filter: ExploredFilter): void {
        this.currentFilter = filter
        const buttons = this.controlsEl.querySelectorAll('.gr-controls__filter-btn')
        buttons.forEach((btn) => {
            const el = btn as HTMLElement
            if (el.dataset['filter'] === filter) {
                el.addClass('gr-controls__filter-btn--active')
            } else {
                el.removeClass('gr-controls__filter-btn--active')
            }
        })
        this.callbacks.onExploredFilterChange(filter)
    }

    getFilter(): ExploredFilter {
        return this.currentFilter
    }

    setSpacingValue(value: number): void {
        this.spacingSlider.value = String(value)
    }

    setLinkPullValue(value: number): void {
        this.linkSlider.value = String(value)
    }

    setScaleValue(value: number): void {
        this.scaleSlider.value = String(value)
    }

    setTextScaleValue(value: number): void {
        this.textSlider.value = String(value)
    }

    setCardFontSizeValue(value: number): void {
        this.cardFontSlider.value = String(value)
    }

    setBatchSelectionCount(count: number): void {
        if (count > 0) {
            this.batchActionsEl.removeClass('gr-controls__batch--hidden')
            const label = this.batchActionsEl.querySelector('.gr-controls__batch-label')
            if (label) {
                label.textContent = `${count} selected`
            } else {
                this.batchActionsEl.createSpan({
                    text: `${count} selected`,
                    cls: 'gr-controls__batch-label'
                })
            }
        } else {
            this.batchActionsEl.addClass('gr-controls__batch--hidden')
        }
    }
}
