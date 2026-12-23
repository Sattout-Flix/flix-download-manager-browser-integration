import type {DownloadableMedia} from "~/media/MediaOnTab";
import type {VideoInfo} from "~/media/button/VideoAreas";
import {isSameDuration} from "~/media/Duration";

function isPlayedBy(media: DownloadableMedia, video: VideoInfo) {
    if (media.sources.includes(video.source)) {
        return true
    }
    // the page gives the parts of a stream to the video by itself, so there's no link. but the duration is the same,
    // and it's different for the ads and the other videos of the page
    return media.type !== "http" && isSameDuration(media.durationSeconds, video.duration)
}

/** @returns the ones that are played by this video, empty if we can't tell */
export function selectMediaOfVideo(
    media: DownloadableMedia[],
    video: VideoInfo,
    /** the link of the picture that is shown before the video */
    poster: string = "",
): DownloadableMedia[] {
    const played = media.filter(item => isPlayedBy(item, video))
    // when the page is loaded again, its links can be different
    const current = played.some(item => !item.isOld) ? played.filter(item => !item.isOld) : played
    // two videos with the same duration: many sites have the id of the video in both of the links
    const ids = (poster.match(/[\w-]{10,}/g) ?? []).filter(id => /\d/.test(id))
    const withSameId = current.filter(item => ids.some(id => item.uri.includes(id)))
    return withSameId.length > 0 ? withSameId : current
}
