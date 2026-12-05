import { setIcon } from 'obsidian'

/** A button with a Lucide icon, an optional short label, and the tooltip `title` */
export function createIconButton(
    parent: HTMLElement,
    opts: { icon: string; title: string; cls: string; label?: string }
): HTMLButtonElement {
    const btn = parent.createEl('button', {
        cls: opts.cls,
        attr: { 'aria-label': opts.title, 'title': opts.title }
    })
    setIconLabel(btn, opts.icon, opts.label)
    return btn
}

export function setIconLabel(btn: HTMLElement, icon: string, label?: string): void {
    btn.empty()
    setIcon(btn.createSpan({ cls: 'gr-icon' }), icon)
    if (label) btn.createSpan({ text: label })
}
