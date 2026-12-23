import {getQualities, getYouTubeVideoLink, VideoQuality} from "~/media/youtube/YouTubePage";
import {BAR_HEIGHT, VideoButton} from "~/media/button/VideoButton";

type OnSelected = (videoLink: string, title: string, quality: VideoQuality) => void

const CHECK_INTERVAL = 500

/** the visible player: watch page, shorts and embeds use the same class */
function getPlayer() {
    return Array.from(document.querySelectorAll<HTMLElement>(".html5-video-player"))
        .map(element => ({element, rect: element.getBoundingClientRect()}))
        .filter(({rect}) => rect.width > 200 && rect.height > 100 && rect.bottom > 0 && rect.top < innerHeight)
        .sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height)[0] ?? null
}

function getHeaderHeight() {
    const header = document.querySelector("#masthead-container")
    return header ? Math.max(header.getBoundingClientRect().bottom, 0) : 0
}

/** the content below the header of the watch page, it doesn't have the player in the theater mode */
function getColumns() {
    return document.querySelector<HTMLElement>("ytd-watch-flexy #columns")
}

/** YouTube's search button is just above the player, so move the player down until our button fits between them */
function makeSpaceAbovePlayer() {
    const columns = getColumns()
    const player = getPlayer()
    if (!columns || !player || document.fullscreenElement) {
        return
    }
    const margin = parseFloat(columns.style.marginTop) || 0
    const ownSpace = player.rect.y + scrollY - margin - getHeaderHeight()
    const newMargin = columns.contains(player.element) ? Math.max(BAR_HEIGHT - ownSpace, 0) : 0
    if (newMargin !== margin) {
        columns.style.marginTop = `${newMargin}px`
    }
}

function getVideoTitle() {
    // "(3) title - YouTube", the number is the notifications count
    return document.title.replace(/^\(\d+\+?\)\s*/, "").replace(/\s*-\s*YouTube( Music)?$/, "").trim() || "video"
}

/** a download button with a quality list on the YouTube player */
export function bootYouTubeButton(onSelected: OnSelected) {
    let button: VideoButton | null = null
    let currentLink: string | null = null
    let dismissedLink: string | null = null

    function remove() {
        if (!button) {
            return
        }
        button.remove()
        button = null
        currentLink = null
        getColumns()?.style.removeProperty("margin-top")
    }

    function create(videoLink: string) {
        const newButton = new VideoButton(() => getPlayer()?.rect ?? null, {
            onClosed: () => {
                dismissedLink = videoLink
                remove()
            },
            onOpened: async () => {
                if (!newButton.isEmpty) {
                    return
                }
                newButton.showLoading()
                const qualities = await getQualities(videoLink)
                newButton.showItems(qualities.map(quality => ({
                    quality: quality.title,
                    title: quality.note,
                    type: quality.extension,
                    onClick: () => onSelected(videoLink, getVideoTitle(), quality),
                })))
            },
        }, getHeaderHeight)
        return newButton
    }

    function update() {
        const videoLink = getYouTubeVideoLink(location.href)
        if (!videoLink || videoLink === dismissedLink) {
            remove()
            return
        }
        if (videoLink !== currentLink || !button) {
            remove()
            button = create(videoLink)
            currentLink = videoLink
        }
        makeSpaceAbovePlayer()
    }

    update()
    // YouTube's navigation doesn't have a reliable event
    setInterval(update, CHECK_INTERVAL)
}
