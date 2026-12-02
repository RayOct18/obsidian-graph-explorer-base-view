/** First folder of a vault path; notes at the vault root give `/` */
export function topFolder(path: string): string {
    const slash = path.indexOf('/')
    return slash > 0 ? path.slice(0, slash) : '/'
}
