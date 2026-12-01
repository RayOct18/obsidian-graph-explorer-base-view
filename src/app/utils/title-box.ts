export type NodeDisplay = 'dot' | 'title'

export function parseNodeDisplay(value: unknown): NodeDisplay {
    return value === 'title' ? 'title' : 'dot'
}

export interface TitleBoxLayout {
    lines: string[]
    /** Box size in graph units, padding included */
    w: number
    h: number
}

export interface TitleBoxMetrics {
    fontSize: number
    maxTextWidth: number
    maxLines: number
    padX: number
    padY: number
    lineHeight: number
}

/**
 * Title box metrics for a text scale in percent. Sizes are in graph units, so boxes
 * zoom with the graph; at the default 60% text and a typical zoom of 0.5–0.8 the
 * text comes out around 11–17 px on screen.
 */
export function titleBoxMetrics(textScale: number): TitleBoxMetrics {
    const fontSize = 36 * (textScale / 100)
    return {
        fontSize,
        maxTextWidth: fontSize * 12,
        maxLines: 2,
        padX: fontSize * 0.6,
        padY: fontSize * 0.4,
        lineHeight: fontSize * 1.25
    }
}

/**
 * Wraps a title into at most `maxLines` lines of `maxTextWidth`, breaking at any
 * character (titles are often Chinese, with no spaces); the last line ends in "…"
 * when the title does not fit.
 */
export function layoutTitleBox(
    title: string,
    measure: (text: string) => number,
    m: TitleBoxMetrics
): TitleBoxLayout {
    const chars = [...title]
    const lines: string[] = []
    let i = 0
    while (i < chars.length && lines.length < m.maxLines) {
        const isLast = lines.length === m.maxLines - 1
        let line = ''
        while (i < chars.length && measure(line + chars[i]) <= m.maxTextWidth) {
            line += chars[i]
            i++
        }
        if (!line) {
            line = chars[i] ?? ''
            i++
        }
        if (isLast && i < chars.length) {
            while (line && measure(`${line}…`) > m.maxTextWidth)
                line = [...line].slice(0, -1).join('')
            line = `${line}…`
            i = chars.length
        }
        lines.push(line)
    }
    if (lines.length === 0) lines.push('')

    const textWidth = Math.max(...lines.map(measure))
    return {
        lines,
        w: textWidth + m.padX * 2,
        h: lines.length * m.lineHeight + m.padY * 2
    }
}
