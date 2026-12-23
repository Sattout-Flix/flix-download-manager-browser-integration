import {hashLink} from "~/utils/LinkHash";

/** in the viewport of its document */
export type Area = { x: number, y: number, width: number, height: number }

export type VideoInfo = {
    area: Area,
    /** seconds, null when it isn't loaded yet or doesn't have an end */
    duration: number | null,
    /** @see hashLink */
    source: string,
}

export type VideoAreaMessage = {
    flixVideoArea: {
        /** identifies the document that has the video */
        token: string,
        /** null when the document is closed */
        video: VideoInfo | null,
    }
}

const SEND_INTERVAL = 500
const MIN_VIDEO_WIDTH = 200
const MIN_VIDEO_HEIGHT = 100

function isBigEnough({width, height}: { width: number, height: number }) {
    return width >= MIN_VIDEO_WIDTH && height >= MIN_VIDEO_HEIGHT
}

/** null when it's too small, or not in the page anymore */
export function getAreaOfVideo(video: HTMLVideoElement): Area | null {
    const {x, y, width, height} = video.getBoundingClientRect()
    return isBigEnough({width, height}) ? {x, y, width, height} : null
}

const SHADOW_ROOTS_INTERVAL = 2_000
let shadowRoots: ShadowRoot[] = []
let shadowRootsFoundAt = -Infinity

/** some players are in a shadow root, which is not searched by the selectors of the document */
function getShadowRoots(): ShadowRoot[] {
    // it looks at all elements, so not each time
    if (performance.now() - shadowRootsFoundAt > SHADOW_ROOTS_INTERVAL) {
        const find = (root: Document | ShadowRoot): ShadowRoot[] => Array.from(root.querySelectorAll("*"))
            .flatMap(({shadowRoot}) => shadowRoot ? [shadowRoot, ...find(shadowRoot)] : [])
        shadowRoots = find(document)
        shadowRootsFoundAt = performance.now()
    }
    return shadowRoots.filter(root => root.isConnected)
}

/** the videos of this document, the biggest one is the first */
export function getVideos(): { element: HTMLVideoElement, info: VideoInfo }[] {
    return [document, ...getShadowRoots()]
        .flatMap(root => Array.from(root.querySelectorAll("video")))
        .flatMap(element => {
            const area = getAreaOfVideo(element)
            return area ? [{
                element,
                info: {
                    area,
                    duration: Number.isFinite(element.duration) ? element.duration : null,
                    source: hashLink(element.currentSrc),
                },
            }] : []
        })
        .sort(({info: {area: a}}, {info: {area: b}}) => b.width * b.height - a.width * a.height)
}

/** for audio and the players that we can't look into */
export function getDocumentArea(): Area {
    return {x: 0, y: 0, width: document.documentElement.clientWidth, height: innerHeight}
}

/** the biggest video of this document or the whole document */
function getMainVideo(): VideoInfo {
    return getVideos()[0]?.info ?? {area: getDocumentArea(), duration: null, source: ""}
}

let ownToken: string | null = null

/**
 * Many videos are in a frame of another site and fill it, so there's no space for their button in that frame.
 * It's shown by the page instead, which can't look into the frame: the frame tells its parent where the video is,
 * and each parent adds the place of the frame until it arrives in the page.
 *
 * @returns the token of this document, or null if it's too small to have a visible video
 */
export function startSendingVideoArea(): string | null {
    if (ownToken) {
        return ownToken
    }
    if (!isBigEnough({width: innerWidth, height: innerHeight})) {
        return null
    }
    const token = ownToken = crypto.getRandomValues(new Uint32Array(4)).join("-")
    const send = (video: VideoInfo | null) => {
        // the parent can be of any site. there's nothing secret in it, and its scripts don't receive it
        window.parent.postMessage({flixVideoArea: {token, video}} satisfies VideoAreaMessage, "*")
    }
    const sendArea = () => send(getMainVideo())
    sendArea()
    // there's no event for the changes of the player's size and place
    setInterval(sendArea, SEND_INTERVAL)
    addEventListener("resize", sendArea)
    addEventListener("scroll", sendArea, {capture: true, passive: true})
    addEventListener("pagehide", () => send(null))
    addEventListener("pageshow", sendArea)
    return token
}
