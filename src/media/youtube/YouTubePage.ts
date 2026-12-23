/**
 * YouTube doesn't have a direct link for its videos, so we only send the page link and the
 * selected quality to the app.
 */
export type VideoQuality = {
    // must be the same as MediaQuality.id in the app
    id: string,
    title: string,
    /** another name of this quality */
    note?: string,
    extension: string,
}

const VIDEO_QUALITIES: (VideoQuality & { height: number })[] = [
    {id: "2160", title: "2160p", note: "4K", height: 2160, extension: "mp4"},
    {id: "1440", title: "1440p", height: 1440, extension: "mp4"},
    {id: "1080", title: "1080p", height: 1080, extension: "mp4"},
    {id: "720", title: "720p", height: 720, extension: "mp4"},
    {id: "480", title: "480p", height: 480, extension: "mp4"},
    {id: "360", title: "360p", height: 360, extension: "mp4"},
    {id: "240", title: "240p", height: 240, extension: "mp4"},
    {id: "144", title: "144p", height: 144, extension: "mp4"},
]
const AUDIO_QUALITIES: VideoQuality[] = [
    {id: "mp3", title: "MP3", extension: "mp3"},
    {id: "m4a", title: "M4A", extension: "m4a"},
]

/** returns a clean link (without playlist, time, ...) or null if this page is not a video */
export function getYouTubeVideoLink(pageUrl: string): string | null {
    let url: URL
    try {
        url = new URL(pageUrl)
    } catch (e) {
        return null
    }
    const host = url.hostname.replace(/^(www|m|music)\./, "")
    if (host !== "youtube.com") {
        return null
    }
    let id: string | null | undefined
    if (url.pathname === "/watch") {
        id = url.searchParams.get("v")
    } else {
        id = url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1]
    }
    if (!id || !/^[\w-]{11}$/.test(id)) {
        return null
    }
    return `https://www.youtube.com/watch?v=${id}`
}

/** finds the qualities of the video in the html of its page */
export function parseAvailableHeights(html: string): number[] {
    const heights = new Set<number>()
    for (const match of html.matchAll(/"qualityLabel":"(\d+)p/g)) {
        heights.add(Number(match[1]))
    }
    return [...heights]
}

export function createQualityList(availableHeights: number[]): VideoQuality[] {
    let videos = VIDEO_QUALITIES
    if (availableHeights.length > 0) {
        // vertical and ultra wide videos have unusual heights, the app picks the best one below the selected quality
        const max = Math.max(...availableHeights)
        const limit = VIDEO_QUALITIES.filter(q => q.height >= max).pop() ?? VIDEO_QUALITIES[0]
        videos = VIDEO_QUALITIES.filter(q => q.height <= limit.height)
    }
    return [
        ...videos.map(({height, ...quality}) => quality),
        ...AUDIO_QUALITIES,
    ]
}

const cache = new Map<string, Promise<VideoQuality[]>>()

/** YouTube changes the page without reloading it, so the scripts in the current document may belong to another video */
export function getQualities(videoLink: string): Promise<VideoQuality[]> {
    let result = cache.get(videoLink)
    if (!result) {
        result = fetch(videoLink.replace("https://www.youtube.com", location.origin))
            .then(response => response.text())
            .then(html => createQualityList(parseAvailableHeights(html)))
            .catch(() => createQualityList([]))
        cache.set(videoLink, result)
    }
    return result
}
