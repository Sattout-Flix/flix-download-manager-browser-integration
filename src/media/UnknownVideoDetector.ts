import {getVideos} from "~/media/button/VideoAreas";

const CHECK_INTERVAL = 1_000
// give the requests of the page enough time to be recognized
const MIN_CHECKS = 4
// the short ones are usually ads or a part of the design
const MIN_DURATION = 5

/**
 * Finds a video that the page itself gives the data to (so it has no link), after it has played for some seconds.
 * The background knows if it has seen where the data comes from.
 */
export function detectUnknownVideos(onDetected: (url: string, duration: number) => void) {
    let checks = 0
    let lastSource = ""
    let lastReport = ""
    setInterval(() => {
        const video = getVideos()[0]?.element
        // the address of the main page of a site doesn't tell which video it is
        const isUnknown = video
            && video.currentSrc.startsWith("blob:")
            && !video.mediaKeys // the site protects it
            && !video.paused
            && Number.isFinite(video.duration)
            && video.duration >= MIN_DURATION
            && location.pathname.length > 1
        if (!isUnknown) {
            return
        }
        if (video.currentSrc !== lastSource) {
            lastSource = video.currentSrc
            checks = 0
        }
        const report = `${location.href} ${lastSource}`
        if (++checks >= MIN_CHECKS && report !== lastReport) {
            lastReport = report
            onDetected(location.href, video.duration)
        }
    }, CHECK_INTERVAL)
}
