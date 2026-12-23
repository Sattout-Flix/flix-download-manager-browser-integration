import type {Area, VideoAreaMessage, VideoInfo} from "~/media/button/VideoAreas";

declare global {
    /**
     * The videos in the frames of this page by the token of their document. Their area is in the viewport of the page,
     * and they are null when they are gone. It's only visible to our own content scripts.
     */
    var flixVideoAreas: Map<string, () => VideoInfo | null> | undefined
}

// the frames send it every 500ms, but timers are slower in the background tabs
const MAX_AGE = 2_500

/** @returns the visible part of an area of the frame, in the viewport of this document */
function fromFrame(frame: HTMLIFrameElement, area: Area): Area {
    const rect = frame.getBoundingClientRect()
    const x = Math.max(area.x, 0)
    const y = Math.max(area.y, 0)
    return {
        x: rect.x + frame.clientLeft + x,
        y: rect.y + frame.clientTop + y,
        width: Math.max(Math.min(area.x + area.width, frame.clientWidth) - x, 0),
        height: Math.max(Math.min(area.y + area.height, frame.clientHeight) - y, 0),
    }
}

/**
 * Receives the places of the videos in frames, @see startSendingVideoArea
 *
 * It has to run before the scripts of the page, so they don't receive our messages.
 */
export function receiveVideoAreas() {
    const areas: Map<string, () => VideoInfo | null> = globalThis.flixVideoAreas = new Map()
    window.addEventListener("message", event => {
        const message = (event.data as Partial<VideoAreaMessage> | null)?.flixVideoArea
        if (!message) {
            return
        }
        event.stopImmediatePropagation()
        const {token, video} = message
        const frame = video && Array.from(document.querySelectorAll("iframe"))
            .find(frame => frame.contentWindow === event.source)
        if (window !== window.top) {
            // add the place of the frame, and let the parent do the same
            const flixVideoArea = {token, video: frame ? {...video, area: fromFrame(frame, video.area)} : null}
            window.parent.postMessage({flixVideoArea} satisfies VideoAreaMessage, "*")
        } else if (frame) {
            const receivedAt = Date.now()
            areas.set(token, () => {
                const isGone = !frame.isConnected || Date.now() - receivedAt > MAX_AGE
                return isGone ? null : {...video, area: fromFrame(frame, video.area)}
            })
        } else {
            areas.delete(token)
        }
    }, true)
}
