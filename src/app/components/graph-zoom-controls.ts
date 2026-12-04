import { Component } from 'obsidian'
import type { NodeDisplay } from '../utils/title-box'

export interface ZoomCallbacks {
    onZoomIn: () => void
    onZoomOut: () => void
    onZoomToFit: () => void
    onReset: () => void
    onToggleNodeDisplay: () => void
    onRandomReview: () => void
}

/**
 * Zoom control buttons positioned on the right side of the graph, plus the dots / title boxes switch.
 */
export class GraphZoomControls extends Component {
    private controlsEl: HTMLElement
    private displayBtn: HTMLElement
    private reviewBtn: HTMLElement

    constructor(containerEl: HTMLElement, callbacks: ZoomCallbacks) {
        super()

        this.controlsEl = containerEl.createDiv({ cls: 'ge-zoom-controls' })

        const buttons: { label: string; ariaLabel: string; callback: () => void }[] = [
            { label: '+', ariaLabel: 'Zoom in', callback: callbacks.onZoomIn },
            { label: '−', ariaLabel: 'Zoom out', callback: callbacks.onZoomOut },
            { label: '⊡', ariaLabel: 'Fit to screen', callback: callbacks.onZoomToFit },
            { label: '⟲', ariaLabel: 'Reset view', callback: callbacks.onReset }
        ]

        for (const b of buttons) {
            const btn = this.controlsEl.createEl('button', {
                text: b.label,
                cls: 'ge-zoom-controls__btn clickable-icon',
                attr: { 'aria-label': b.ariaLabel, 'title': b.ariaLabel }
            })
            this.registerDomEvent(btn, 'click', b.callback)
        }

        this.displayBtn = this.controlsEl.createEl('button', {
            cls: 'ge-zoom-controls__btn clickable-icon'
        })
        this.registerDomEvent(this.displayBtn, 'click', callbacks.onToggleNodeDisplay)
        this.setNodeDisplay('dot')

        this.reviewBtn = this.controlsEl.createEl('button', {
            text: '🔀',
            cls: 'ge-zoom-controls__btn clickable-icon',
            attr: { 'aria-label': 'Random note to review', 'title': 'Random note to review' }
        })
        this.registerDomEvent(this.reviewBtn, 'click', callbacks.onRandomReview)
        this.setReviewAvailable(false)
    }

    /** The review button shows only while the Note Review plugin is on. */
    setReviewAvailable(available: boolean): void {
        this.reviewBtn.toggle(available)
    }

    /** Shows the mode the button switches to. */
    setNodeDisplay(display: NodeDisplay): void {
        const toTitles = display === 'dot'
        this.displayBtn.setText(toTitles ? '▭' : '•')
        const label = toTitles ? 'Show nodes as title boxes' : 'Show nodes as dots'
        this.displayBtn.setAttr('aria-label', label)
        this.displayBtn.setAttr('title', label)
    }

    override onunload(): void {
        this.controlsEl.remove()
    }
}
