declare global {
    /**
     * The download buttons of this document with the handlers of their events.
     * It's only visible to our own content scripts.
     */
    var flixDownloadButtons: Map<EventTarget, (event: Event) => void> | undefined
}

const EVENTS = [
    "pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend",
    "click", "dblclick", "auxclick", "keydown", "keypress", "keyup",
]

/**
 * Players pause the video on every click and have a lot of keyboard shortcuts, and many pages open an ad
 * wherever they are clicked. So the page must not receive the events of our buttons.
 *
 * The first listener of the window is the first one to be called, so this has to run before the scripts of
 * the page.
 */
export function keepButtonEventsFromPage() {
    const buttons = globalThis.flixDownloadButtons = new Map()
    for (const type of EVENTS) {
        window.addEventListener(type, event => {
            const handler = event.target && buttons.get(event.target)
            if (handler) {
                event.stopImmediatePropagation()
                handler(event)
            }
        }, true)
    }
}
