import {DownloadButton} from "~/media/button/DownloadButton";
import type {Area} from "~/media/button/VideoAreas";

const CHECK_INTERVAL = 500
export const BAR_HEIGHT = 32
// from the corner when it's inside the video
const MARGIN = 12

/** a download button on top of the right corner of a video, or inside the corner if there's no space above it */
export class VideoButton extends DownloadButton {
    private readonly timer: ReturnType<typeof setInterval>

    constructor(
        /** the place of the video in the viewport, null if it's not visible */
        private readonly getArea: () => Area | null,
        callbacks: ConstructorParameters<typeof DownloadButton>[0],
        /** the height of the page's header, if it always stays at the top of the viewport */
        private readonly getHeaderHeight: () => number = () => 0,
    ) {
        super(callbacks)
        // there's no event for the changes of the player's size and place
        this.timer = setInterval(this.updatePosition, CHECK_INTERVAL)
        addEventListener("scroll", this.updatePosition, {capture: true, passive: true})
        addEventListener("resize", this.updatePosition)
        document.addEventListener("fullscreenchange", this.updatePosition)
        this.updatePosition()
    }

    private getPosition() {
        // the browser ignores the clicks on what is outside the fullscreen element, so don't show it at all
        const area = document.fullscreenElement ? null : this.getArea()
        if (!area) {
            return null
        }
        const headerHeight = this.getHeaderHeight()
        const right = document.documentElement.clientWidth - area.x - area.width
        const maxListHeight = Math.min(300, Math.max(100, area.height - BAR_HEIGHT - MARGIN * 2))
        if (area.y - BAR_HEIGHT >= headerHeight) {
            return {top: area.y - BAR_HEIGHT, right, maxListHeight}
        }
        // stay in the visible part of the video
        const top = Math.max(area.y, headerHeight) + MARGIN
        if (top + BAR_HEIGHT > area.y + area.height) {
            return null
        }
        return {top, right: right + MARGIN, maxListHeight}
    }

    private updatePosition = () => {
        if (!this.element.isConnected) {
            // some pages replace the whole document after it's loaded
            document.documentElement.appendChild(this.element)
        }
        const position = this.getPosition()
        this.element.style.display = position ? "" : "none"
        if (position) {
            this.element.style.top = `${position.top + scrollY}px`
            this.element.style.right = `${position.right - scrollX}px`
            this.setListMaxHeight(position.maxListHeight)
        }
    }

    remove() {
        clearInterval(this.timer)
        removeEventListener("scroll", this.updatePosition, {capture: true})
        removeEventListener("resize", this.updatePosition)
        document.removeEventListener("fullscreenchange", this.updatePosition)
        super.remove()
    }
}
