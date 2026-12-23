export const DASH_CONTENT_TYPES = [
    "application/dash+xml",
    "video/vnd.mpeg.dash.mpd",
]

export type DashManifest = {
    isProtected: boolean,
    isLive: boolean,
    /** seconds */
    duration?: number,
    videos: { height: number, bandwidth?: number }[],
}

function getAttribute(tag: string, name: string): string | undefined {
    return new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1]
}

function getNumber(tag: string, name: string): number | undefined {
    const value = Number(getAttribute(tag, name))
    return value > 0 ? value : undefined
}

/** PT1H2M3.5S */
function parseDuration(text: string | undefined): number | undefined {
    const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(text ?? "")
    if (!match) {
        return undefined
    }
    const [days, hours, minutes, seconds] = match.slice(1).map(value => Number(value ?? 0))
    return ((days * 24 + hours) * 60 + minutes) * 60 + seconds || undefined
}

/** there's no xml parser in the background of the extension, and we only need a few attributes */
export function parseDash(content: string): DashManifest | null {
    const root = /<MPD\b[^>]*>/.exec(content)?.[0]
    if (!root) {
        return null
    }
    const videos = Array.from(content.matchAll(/<Representation\b[^>]*>/g)).flatMap(([tag]) => {
        const width = getNumber(tag, "width")
        const height = getNumber(tag, "height")
        return width && height ? [{height: Math.min(width, height), bandwidth: getNumber(tag, "bandwidth")}] : []
    })
    return {
        isProtected: /<(\w+:)?ContentProtection\b/.test(content),
        isLive: getAttribute(root, "type") === "dynamic",
        duration: parseDuration(getAttribute(root, "mediaPresentationDuration")),
        videos,
    }
}
