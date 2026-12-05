import { Component } from 'obsidian'

export interface LegendEntry {
    color: string
    label: string
    /** 'swatch' = filled circle (default), 'ring' = hollow ring, 'dot' = small dot */
    style?: 'swatch' | 'ring' | 'dot'
    /** Shown after the label, e.g. a note count */
    detail?: string
    /** Makes the row clickable */
    onClick?: () => void
}

export interface LegendSection {
    title: string
    entries: LegendEntry[]
}

export interface LegendConfig {
    sections: LegendSection[]
}

/**
 * Toggleable legend panel displayed near the zoom controls.
 * Shows what colors, rings, and indicators mean.
 */
export class GraphLegend extends Component {
    private toggleBtn: HTMLElement
    private panelEl: HTMLElement
    private visible = false

    constructor(containerEl: HTMLElement) {
        super()

        this.toggleBtn = containerEl.createEl('button', {
            text: '\u25A3',
            cls: 'gr-legend__toggle clickable-icon',
            attr: { 'aria-label': 'Toggle legend', 'title': 'Toggle legend' }
        })
        this.registerDomEvent(this.toggleBtn, 'click', () => this.toggle())

        this.panelEl = containerEl.createDiv({ cls: 'gr-legend gr-legend--hidden' })
    }

    override onunload(): void {
        this.toggleBtn.remove()
        this.panelEl.remove()
    }

    update(config: LegendConfig): void {
        this.panelEl.empty()

        for (const section of config.sections) {
            if (section.entries.length === 0) continue
            const sectionEl = this.panelEl.createDiv({ cls: 'gr-legend__section' })
            sectionEl.createDiv({ cls: 'gr-legend__title', text: section.title })

            for (const entry of section.entries) {
                const row = sectionEl.createDiv({ cls: 'gr-legend__entry' })
                const indicatorStyle = entry.style ?? 'swatch'
                const indicator = row.createDiv({
                    cls: `gr-legend__indicator gr-legend__indicator--${indicatorStyle}`
                })
                indicator.style.borderColor = entry.color
                if (indicatorStyle === 'swatch' || indicatorStyle === 'dot') {
                    indicator.style.backgroundColor = entry.color
                }
                row.createSpan({ text: entry.label, cls: 'gr-legend__label' })
                if (entry.detail) {
                    row.createSpan({ text: entry.detail, cls: 'gr-legend__detail' })
                }
                const onClick = entry.onClick
                if (onClick) {
                    row.addClass('gr-legend__entry--clickable')
                    this.registerDomEvent(row, 'click', () => onClick())
                }
            }
        }
    }

    private toggle(): void {
        this.visible = !this.visible
        if (this.visible) {
            this.panelEl.removeClass('gr-legend--hidden')
            this.toggleBtn.addClass('gr-legend__toggle--active')
        } else {
            this.panelEl.addClass('gr-legend--hidden')
            this.toggleBtn.removeClass('gr-legend__toggle--active')
        }
    }
}
