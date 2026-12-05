import { Component } from 'obsidian'
import type { NodeDisplay } from '../utils/title-box'
import { createIconButton, setIconLabel } from '../utils/icon-button'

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

        this.controlsEl = containerEl.createDiv({ cls: 'gr-zoom-controls' })

        const buttons: { icon: string; title: string; callback: () => void }[] = [
            { icon: 'zoom-in', title: 'Zoom in', callback: callbacks.onZoomIn },
            { icon: 'zoom-out', title: 'Zoom out', callback: callbacks.onZoomOut },
            { icon: 'maximize', title: 'Fit to screen', callback: callbacks.onZoomToFit },
            { icon: 'rotate-ccw', title: 'Reset view', callback: callbacks.onReset }
        ]
        const cls = 'gr-zoom-controls__btn clickable-icon'

        for (const b of buttons) {
            const btn = createIconButton(this.controlsEl, { icon: b.icon, title: b.title, cls })
            this.registerDomEvent(btn, 'click', b.callback)
        }

        this.displayBtn = this.controlsEl.createEl('button', { cls })
        this.registerDomEvent(this.displayBtn, 'click', callbacks.onToggleNodeDisplay)
        this.setNodeDisplay('dot')

        this.reviewBtn = createIconButton(this.controlsEl, {
            icon: 'shuffle',
            title: 'Random note to review',
            cls
        })
        this.registerDomEvent(this.reviewBtn, 'click', callbacks.onRandomReview)
    }

    /** Shows the mode the button switches to. */
    setNodeDisplay(display: NodeDisplay): void {
        const toTitles = display === 'dot'
        setIconLabel(this.displayBtn, toTitles ? 'rectangle-horizontal' : 'circle')
        const label = toTitles ? 'Show nodes as title boxes' : 'Show nodes as dots'
        this.displayBtn.setAttr('aria-label', label)
        this.displayBtn.setAttr('title', label)
    }

    override onunload(): void {
        this.controlsEl.remove()
    }
}
