import {DownloadableMedia} from "~/media/MediaOnTab";
import {VideoButton} from "~/media/button/VideoButton";
import {selectMediaOfVideo} from "~/media/button/MediaOfVideo";
import {Area, getAreaOfVideo, getDocumentArea, getVideos} from "~/media/button/VideoAreas";

// some frames can't tell where their video is
const FRAME_TIMEOUT = 1_500
const UPDATE_INTERVAL = 500

type OnSelected = (media: DownloadableMedia) => void
/** a video of this document, the token of a frame's document, or null for this document itself */
type Player = HTMLVideoElement | string | null
type Target = {
    getArea: () => Area | null,
    media: DownloadableMedia[],
}

/** what the documents play by their token, null for this one */
const mediaOfDocuments = new Map<string | null, { media: DownloadableMedia[], receivedAt: number }>()
const buttons = new Map<Player, { button: VideoButton, mediaId: string }>()
/** the user has closed the button of these */
const closedLinks = new Set<string>()
let timer: ReturnType<typeof setInterval> | null = null

/** the videos of this document with the media that they play */
function addTargetsOfDocument(media: DownloadableMedia[], targets: Map<Player, Target>) {
    const videos = getVideos()
    const known = new Set<DownloadableMedia>()
    for (const {element, info} of videos) {
        const mediaOfVideo = selectMediaOfVideo(media, info, element.poster)
        if (mediaOfVideo.length > 0) {
            mediaOfVideo.forEach(item => known.add(item))
            targets.set(element, {getArea: () => getAreaOfVideo(element), media: mediaOfVideo})
        }
    }
    // when we don't know what the main video plays, it can be any of the others
    const main = videos[0]?.element ?? null
    const others = media.filter(item => !known.has(item) && !item.isOld)
    if (!targets.has(main) && others.length > 0) {
        targets.set(main, {
            getArea: main ? () => getAreaOfVideo(main) : getDocumentArea,
            media: others,
        })
    }
}

function getTargetOfFrame(token: string, media: DownloadableMedia[], receivedAt: number): Target {
    const getVideo = globalThis.flixVideoAreas?.get(token)
    const video = getVideo?.()
    const mediaOfVideo = video ? selectMediaOfVideo(media, video) : []
    return {
        getArea: () => {
            const getVideo = globalThis.flixVideoAreas?.get(token)
            if (getVideo) {
                return getVideo()?.area ?? null
            }
            const isUnknown = !knownFrames.has(token) && Date.now() - receivedAt > FRAME_TIMEOUT
            return isUnknown ? getVideos()[0]?.info.area ?? getDocumentArea() : null
        },
        media: mediaOfVideo.length > 0 ? mediaOfVideo : media.filter(item => !item.isOld),
    }
}

const knownFrames = new Set<string>()

function update(onSelected: OnSelected) {
    const targets = new Map<Player, Target>()
    for (const [token, {media, receivedAt}] of mediaOfDocuments) {
        if (token !== null && knownFrames.has(token) && !globalThis.flixVideoAreas?.has(token)) {
            mediaOfDocuments.delete(token)
            continue
        }
        const notClosed = media.filter(item => !closedLinks.has(item.uri))
        if (token === null) {
            addTargetsOfDocument(notClosed, targets)
        } else {
            if (globalThis.flixVideoAreas?.has(token)) {
                knownFrames.add(token)
            }
            targets.set(token, getTargetOfFrame(token, notClosed, receivedAt))
        }
    }
    for (const [player, {button}] of buttons) {
        if (!targets.get(player)?.media.length) {
            button.remove()
            buttons.delete(player)
        }
    }
    for (const [player, target] of targets) {
        if (target.media.length > 0) {
            showButton(player, target, onSelected)
        }
    }
}

function showButton(player: Player, {getArea, media}: Target, onSelected: OnSelected) {
    const mediaId = media.map(item => `${item.uri} ${item.quality} ${item.resolution} ${item.suggestedFullName}`).join("\n")
    let current = buttons.get(player)
    if (current?.mediaId === mediaId) {
        return
    }
    const button = current?.button ?? new VideoButton(getArea, {
        onClosed: () => {
            for (const link of buttons.get(player)?.mediaId.split("\n") ?? []) {
                closedLinks.add(link.split(" ")[0])
            }
            update(onSelected)
        },
    })
    buttons.set(player, {button, mediaId})
    button.setCount(media.length)
    button.showItems(media.map(item => ({
        quality: item.resolution,
        title: item.displayName ?? "Unnamed media",
        details: [
            item.duration,
            item.size,
            item.bandwidth,
            item.extension,
        ].filter(Boolean).join(" · "),
        onClick: () => onSelected(item),
    })))
}

/**
 * Shows the media in the button of the video that plays it
 * @param token the document that has the video, null for this one
 */
export function showMediaButton(
    token: string | null,
    media: DownloadableMedia[],
    onSelected: OnSelected,
) {
    const receivedAt = mediaOfDocuments.get(token)?.receivedAt ?? Date.now()
    mediaOfDocuments.set(token, {media, receivedAt})
    update(onSelected)
    // there's no event when a site shows another video, or plays another one with the same element
    timer ??= setInterval(() => update(onSelected), UPDATE_INTERVAL)
}
