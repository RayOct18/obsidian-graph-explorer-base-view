/** View config keys written by the left panel's Spacing / Link / Size / Text / Card sliders */
export const DISPLAY_SLIDER_KEYS = [
    'nodeSpacing',
    'linkPull',
    'nodeScale',
    'textScale',
    'cardFontSize'
] as const

export interface ConfigWriter {
    set(key: string, value: unknown): void
}

/**
 * Clears the saved slider values so each one resolves to its default again
 * (the plugin's node spacing setting, the default scales, the default card text size).
 */
export function resetDisplaySliders(config: ConfigWriter): void {
    for (const key of DISPLAY_SLIDER_KEYS) {
        config.set(key, null)
    }
}
