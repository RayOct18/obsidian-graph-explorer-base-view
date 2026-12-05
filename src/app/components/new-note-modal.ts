import { Modal, Setting } from 'obsidian'
import type { App } from 'obsidian'
import { cleanNoteName } from '../utils/new-note'

/** Asks for the new note's name; calls onSubmit with a cleaned, valid name. */
export class NewNoteModal extends Modal {
    private name = ''
    private errorEl: HTMLElement | null = null

    constructor(
        app: App,
        private readonly heading: string,
        private readonly onSubmit: (name: string) => void
    ) {
        super(app)
    }

    override onOpen(): void {
        this.setTitle(this.heading)
        new Setting(this.contentEl).setName('Note name').addText((text) => {
            text.setPlaceholder('Untitled').onChange((value) => {
                this.name = value
                this.errorEl?.setText('')
            })
            text.inputEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.isComposing) {
                    e.preventDefault()
                    this.submit()
                }
            })
            window.setTimeout(() => text.inputEl.focus(), 0)
        })
        this.errorEl = this.contentEl.createDiv({ cls: 'gr-new-note-error' })
        new Setting(this.contentEl).addButton((button) =>
            button
                .setButtonText('Create')
                .setCta()
                .onClick(() => this.submit())
        )
    }

    override onClose(): void {
        this.contentEl.empty()
    }

    private submit(): void {
        const name = cleanNoteName(this.name)
        if (!name) {
            this.errorEl?.setText('Name is empty or has characters like / \\ : # ^ [ ] |')
            return
        }
        this.close()
        this.onSubmit(name)
    }
}
