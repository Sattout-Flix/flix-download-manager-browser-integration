import browser from "webextension-polyfill";
import {sendMessage} from "webext-bridge/background";
import {DefinedCommands} from "~/message/Commands";
import {InterceptedMediaResult, InterceptedMediaType} from "~/linkgrabber/LinkGrabberResponse";
import {inRange} from "~/utils/NumberUtils";
import {run} from "~/utils/ScopeFunctions";
import {MasterPlaylist, MediaPlaylist, Variant} from "hls-parser/types";
import * as HLSUtils from "~/media/HLSUtils";
import {DASH_CONTENT_TYPES, parseDash} from "~/media/DASHUtils";
import * as MultiMediaUtils from "~/media/MultiMediaUtils"
import _ from "lodash";
import HLS from "hls-parser"
import {getContentDisposition, getContentLength, getContentType} from "~/utils/HeaderUtils";
import {getFileExtension, getFileFromUrl, getFileNameWithoutExtension} from "~/utils/URLUtils";
import {getFileNameFromHeader} from "~/utils/ExtractFileNameFromHeader";
import {MAX_PLAYLIST_SIZE} from "~/media/PlaylistSize";
import {isSameDuration} from "~/media/Duration";
import {hashLink} from "~/utils/LinkHash";

/** one of the qualities of a stream */
type Quality = {
    height?: number,
    bandwidth?: number,
}

type MediaLinkToProcess = {
    isRemoved?: boolean, // its document is closed, so we don't process it
    visitIndex: number, // some sites open another page without a new document, then this is not the current one
    link: string,
    initialUrl?: string,
    frameId?: number,
    requestHeaders?: Record<string, string>,
    name?: string,
    fileExtension?: string,
    type?: DownloadableMedia["type"],
    isEncrypted?: boolean,
    duration?: number,
    size?: number,
    /** the playlist that this one belongs to, and what it says about it */
    masterUrl?: string,
    myVariant?: Variant,
    /** it's only a part of the media (like its audio), so it isn't shown */
    isPart?: boolean,
    /** the link is a page that has a video, we don't know where the video comes from */
    isPage?: boolean,
    /** the link is a playlist with these qualities, the app selects one of them */
    qualities?: Quality[],
    isProcessed: boolean, // when it is processed
}

export interface OnMedialListUpdated {
    onListUpdated(list: DownloadableMedia[]): void;
}

function applyHeadersToProcessingItem(mediaToProcess: MediaLinkToProcess, requestHeaders: Headers) {
    const headersRecord: Record<string, string> = {}
    requestHeaders.forEach((value, key) => {
        headersRecord[key] = value
    })
    mediaToProcess.requestHeaders = headersRecord
    return headersRecord
}

export class MediaOnTab {
    private currentMediaToProcess: Record<string, MediaLinkToProcess> = {}
    private isClosed = false
    private visitIndex = 0
    private readonly parentsOfFrames: Record<number, number | undefined> = {}
    private readonly framesWithEncryptedMedia = new Set<number>()

    public constructor(
        public tabId: number,
        private onMediaListUpdated: OnMedialListUpdated
    ) {
    }

    close(): void {
        this.reset()
        this.isClosed = true;
    }

    private isCanceled(
        mediaLinkToProcess: MediaLinkToProcess,
    ) {
        if (this.isClosed) {
            return true
        }
        return mediaLinkToProcess.isRemoved;
    }

    reset() {
        this.removeFrames(() => true)
    }

    /** a frame is going to have another document, for example when the user selects another server */
    async onFrameRequested(frameId: number, parentFrameId: number) {
        this.parentsOfFrames[frameId] = parentFrameId
        const isInside = (id: number | undefined): boolean =>
            id !== undefined && id >= 0 && (id === frameId || isInside(this.parentsOfFrames[id]))
        if (this.removeFrames(isInside)) {
            await this.reloadList()
        }
    }

    /** @returns whether something is removed */
    private removeFrames(shouldRemove: (frameId: number) => boolean) {
        const removed = Object.entries(this.currentMediaToProcess)
            .filter(([_, media]) => shouldRemove(media.frameId ?? 0))
        for (const [link, media] of removed) {
            media.isRemoved = true
            delete this.currentMediaToProcess[link]
        }
        this.framesWithEncryptedMedia.forEach(frameId => {
            if (shouldRemove(frameId)) {
                this.framesWithEncryptedMedia.delete(frameId)
            }
        })
        return removed.length > 0
    }

    /**
     * The site has changed its address without a new document. What we have may still be in use: the video can
     * continue in the new page, and its playlist isn't requested again
     */
    onVisitedInDocument() {
        this.visitIndex++
    }

    getOrCreateProcessingMedia(uri: string) {
        const current = this.currentMediaToProcess[uri]
        if (typeof current === "object") {
            return current;
        }

        const newObject: MediaLinkToProcess = {
            link: uri,
            visitIndex: this.visitIndex,
            isProcessed: false,
        };
        this.currentMediaToProcess[uri] = newObject;
        const links = Object.keys(this.currentMediaToProcess)
        // the user can stay in the same document for hours
        links.slice(0, Math.max(links.length - MAX_LINKS, 0)).forEach(link => delete this.currentMediaToProcess[link])
        return newObject
    }

    async process(
        interceptedMedia: InterceptedMediaResult
    ) {
        // the browser keeps the hash of a link, but it isn't sent to the server
        const mediaResult = {...interceptedMedia, url: interceptedMedia.url.split("#")[0]}
        if (this.isAlreadyProcessed(mediaResult.url)) {
            return
        }

        switch (mediaResult.mediaType) {
            case "hls":
            case "dash":
                await this.processPlaylist(mediaResult)
                break
            case "http":
                await this.processHttp(mediaResult)
                break;
        }
    }

    /**
     * A video is playing, but nothing that we know was requested for it. Some sites put the playlist into their own
     * data, so let the app look at the page
     */
    async processPage(url: string, frameId: number, duration: number) {
        // it isn't unknown, we just can't download it
        if (this.framesWithEncryptedMedia.size > 0) {
            return
        }
        const media = this.getOrCreateProcessingMedia(`page:${url}`)
        if (media.isProcessed) {
            return
        }
        media.isProcessed = true
        media.link = url
        media.isPage = true
        media.type = "media"
        media.frameId = frameId
        media.duration = duration
        media.fileExtension = "mp4"
        media.qualities = [{}]
        await this.onMediaProcessed(media)
    }

    private async processHttp(
        {url, initialUrl, frameId, requestHeaders, responseHeaders}: InterceptedMediaResult,
    ) {
        const mediaToProcess = this.getOrCreateProcessingMedia(url);
        if (mediaToProcess.isProcessed) {
            return
        }
        mediaToProcess.isProcessed = true;
        mediaToProcess.type = "http"
        mediaToProcess.initialUrl = initialUrl
        mediaToProcess.frameId = frameId
        applyHeadersToProcessingItem(mediaToProcess, requestHeaders)
        let filenameWithExtension: string | null = null;
        let extension: string | null = null;
        const contentDisposition = getContentDisposition(responseHeaders);
        if (contentDisposition) {
            filenameWithExtension = getFileNameFromHeader(contentDisposition)
        }
        if (!filenameWithExtension) {
            filenameWithExtension = getFileFromUrl(url)
        }
        if (filenameWithExtension) {
            extension = getFileExtension(filenameWithExtension)
        }
        if (!extension) {
            const contentType = getContentType(responseHeaders)
            if (contentType) {
                extension = MultiMediaUtils.getExtensionFromContentType(contentType)
            }
        }
        if (!extension) {
            // no extension ignore it
            return
        }
        mediaToProcess.fileExtension = extension
        if (filenameWithExtension) {
            mediaToProcess.name = getFileNameWithoutExtension(filenameWithExtension)
        }
        mediaToProcess.size = getContentLength(responseHeaders) ?? undefined
        this.onMediaProcessed(mediaToProcess)
    }

    private async processPlaylist(
        {url, initialUrl, mediaType, frameId, requestHeaders}: Omit<InterceptedMediaResult, "type" | "responseHeaders">,
    ) {
        const media = this.getOrCreateProcessingMedia(url);
        if (media.isProcessed) {
            return
        }
        media.isProcessed = true // even if it fails!
        media.initialUrl = initialUrl
        media.frameId = frameId
        // the links in a playlist need the same headers
        applyHeadersToProcessingItem(media, requestHeaders)
        const content = await this.fetchPlaylist(url, frameId, requestHeaders)
        if (content === null || this.isCanceled(media)) {
            return
        }
        if (mediaType === "dash") {
            this.processDash(media, content)
        } else {
            const playlist = this.parseHLS(content)
            if (playlist?.isMasterPlaylist) {
                await this.processMasterPlaylist(media, playlist, requestHeaders)
            } else if (playlist) {
                this.processMediaPlaylist(media, playlist as MediaPlaylist)
            }
        }
        await this.onMediaProcessed(media)
    }

    private async processMasterPlaylist(media: MediaLinkToProcess, master: MasterPlaylist, requestHeaders: Headers) {
        // the links in a playlist can be relative to it
        const resolve = (uri: string) => resolveUrl(uri, media.link)
        // these only have some pictures of the video, for the preview of the seek bar
        const variants = master.variants.filter(variant => !variant.isIFrameOnly)
        if (variants.length === 0) {
            return
        }
        // the page may have requested some of them before we know that they are a part of this
        const parts = variants.map(variant => {
            const part = this.getOrCreateProcessingMedia(resolve(variant.uri))
            part.myVariant = variant
            return part
        })
        const separateTracks = _.uniq(
            variants.flatMap(variant => [...variant.audio, ...variant.video]).flatMap(({uri}) => uri ? [resolve(uri)] : [])
        )
        for (const part of [...parts, ...separateTracks.map(url => this.getOrCreateProcessingMedia(url))]) {
            part.isPart = true
            part.frameId ??= media.frameId
            part.masterUrl = media.link
        }

        // the others are the same video with another quality
        const examples = await Promise.all([parts[0].link, ...separateTracks.slice(0, 1)].map(async url => {
            const content = await this.fetchPlaylist(url, media.frameId ?? 0, requestHeaders)
            const playlist = content === null ? null : this.parseHLS(content)
            return playlist && !playlist.isMasterPlaylist ? playlist as MediaPlaylist : null
        }))
        const example = examples[0]
        if (this.isCanceled(media)) {
            return
        }
        if (!example) {
            // we may still see them when the page requests them, but without their other tracks they are useless
            parts.forEach(part => part.isPart = separateTracks.length > 0)
            return
        }
        if (
            HLSUtils.isPlayListEncrypted(master)
            || examples.some(playlist => playlist && HLSUtils.isMediaPlayListEncrypted(playlist))
        ) {
            this.setEncrypted(media)
            return
        }
        if (separateTracks.length === 0 && HLSUtils.hasOnlySimpleSegments(example)) {
            parts.forEach(part => part.isPart = false)
            await Promise.all(parts.map(part => this.processPlaylist({
                url: part.link,
                initialUrl: part.link,
                mediaType: "hls",
                frameId: media.frameId ?? 0,
                requestHeaders,
            })))
            return
        }
        this.setStream(media, example, variants.map(({resolution, bandwidth}) => ({
            height: resolution && Math.min(resolution.width, resolution.height),
            bandwidth,
        })))
    }

    private processMediaPlaylist(media: MediaLinkToProcess, playlist: MediaPlaylist) {
        if (playlist.segments.length == 0) {
            return // empty list?
        }
        if (HLSUtils.isMediaPlayListEncrypted(playlist)) {
            this.setEncrypted(media)
            return
        }
        if (HLSUtils.hasOnlySimpleSegments(playlist)) {
            media.type = "hls"
            media.fileExtension = "ts"
            media.duration = getPlaylistDuration(playlist)
        } else {
            this.setStream(media, playlist, [{}])
        }
    }

    private setStream(media: MediaLinkToProcess, playlist: MediaPlaylist, qualities: Quality[]) {
        if (HLSUtils.isLive(playlist)) {
            return // it doesn't have an end
        }
        media.type = "media"
        media.fileExtension = "mp4"
        media.duration = getPlaylistDuration(playlist)
        media.qualities = selectQualities(qualities)
    }

    private processDash(media: MediaLinkToProcess, content: string) {
        const manifest = parseDash(content)
        if (!manifest) {
            return
        }
        if (manifest.isProtected) {
            this.setEncrypted(media)
            return
        }
        if (manifest.isLive) {
            return
        }
        media.type = "media"
        media.fileExtension = "mp4"
        media.duration = manifest.duration
        media.qualities = selectQualities(manifest.videos)
    }

    private setEncrypted(media: MediaLinkToProcess) {
        media.isEncrypted = true
        this.framesWithEncryptedMedia.add(media.frameId ?? 0)
    }

    private async fetchPlaylist(url: string, frameId: number, requestHeaders: Headers): Promise<string | null> {
        const content = await fetchPlaylistText(new Request(url, {headers: requestHeaders}))
        if (content !== null) {
            return content
        }
        // the browser doesn't let us send all of these headers, and some servers only accept the requests of their page
        try {
            return await sendMessage(DefinedCommands.FETCH_PLAYLIST, url, {
                tabId: this.tabId,
                frameId,
                context: "content-script",
            })
        } catch (e) {
            return null
        }
    }

    parseHLS(
        hlsContent: string,
    ) {
        return run(() => {
            try {
                return HLS.parse(hlsContent)
            } catch (e) {
                return null
            }
        })
    }

    private isAlreadyProcessed(link: string) {
        return this.currentMediaToProcess[link]?.isProcessed ?? false
    }

    async getTab() {
        try {
            return (await browser.tabs.get(this.tabId))
        } catch (e) {
            return null
        }
    }

    private async onMediaProcessed(
        media: MediaLinkToProcess
    ) {
        if (this.isCanceled(media)) {
            return
        }
        await this.reloadList()
    }

    /** the stream of a page can be found later than its video */
    private isPageKnown(page: MediaLinkToProcess, media: MediaLinkToProcess[]) {
        return this.framesWithEncryptedMedia.size > 0 || media.some(item =>
            !item.isPage
            && item.type !== undefined
            && item.type !== "http"
            && item.frameId === page.frameId
            && (item.visitIndex === page.visitIndex || isSameDuration(item.duration, page.duration))
        )
    }

    private async reloadList() {
        const tab = await this.getTab()
        if (!tab) {
            return
        }
        const tabTitle = tab.title
        const tabUrl = tab.url
        if (!tabTitle || !tabUrl) {
            return
            // tab title is not defined
        }

        const pageInfo = {
            pageTitle: tabTitle,
            pageUrl: tabUrl,
            pageUrlHash: shortSafeHash(tabUrl, 6),
        }
        const media = Object.values(this.currentMediaToProcess)
        const downloadableMediaList = media
            .filter(item => !item.isPage || !this.isPageKnown(item, media))
            .flatMap(item => createDownloadableMedia(item, pageInfo, item.visitIndex !== this.visitIndex))
        this.onMediaListUpdated.onListUpdated(downloadableMediaList)
    }


}

export type DownloadableMedia = {
    /** @see DownloadRequestItem.type */
    type: "hls" | "http" | "media",
    uri: string,
    /** the uri is a playlist with different qualities, for the type "media" */
    isStream: boolean,
    /** the quality that the app has to select, for the type "media" */
    quality?: string,
    /** the frame that plays it, 0 is the page itself */
    frameId: number,
    /** the page in the address bar, also when the media is in a frame */
    pageUrl: string,
    /** a video element with one of these links plays it, @see hashLink */
    sources: string[],
    durationSeconds?: number,
    /** it's from the previous address of the page, so it may not be here anymore */
    isOld: boolean,
    requestHeaders?: Record<string, string>,
    displayName?: string
    suggestedFullName?: string,
    duration?: string,
    bandwidth?: string,
    resolution?: string,
    extension?: string,
    size?: string,
}

// each quality of a stream has a link too
const MAX_LINKS = 300

function getPlaylistDuration(playlist: MediaPlaylist) {
    return _.sumBy(playlist.segments, segment => segment.duration)
}

/** one for each height, the app selects the best of it. from the best to the worst */
function selectQualities(qualities: Quality[]): Quality[] {
    const videos = qualities.filter(({height}) => height)
    if (videos.length === 0) {
        return [{}]
    }
    return _.uniqBy(_.orderBy(videos, ["height", "bandwidth"], ["desc", "desc"]), "height")
}

function createBandwidthString(bandwidth: number) {
    const kbps = Math.round(bandwidth / 1000); // 500 kbps
    return `${kbps}kbps`
}

function createSizeString(size: number): string {
    if (size < 1024) return `${size} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let unitIndex = -1;
    do {
        size /= 1024;
        unitIndex++;
    } while (size >= 1024 && unitIndex < units.length - 1);
    return `${size.toFixed(2)} ${units[unitIndex]}`;
}

function createDownloadableMedia(
    mediaLinkToProcess: MediaLinkToProcess,
    pageInfo: {
        pageTitle: string
        pageUrl: string
        pageUrlHash: string
    },
    isOld: boolean,
): DownloadableMedia[] {
    const {type, fileExtension, myVariant, duration, size, qualities} = mediaLinkToProcess
    if (!type || !fileExtension || mediaLinkToProcess.isEncrypted || mediaLinkToProcess.isPart) {
        return []
    }
    const name = mediaLinkToProcess.name ?? pageInfo.pageTitle
    const links = [mediaLinkToProcess.link, mediaLinkToProcess.initialUrl, mediaLinkToProcess.masterUrl]
    const common = {
        type,
        uri: mediaLinkToProcess.link,
        isStream: type === "media" && !mediaLinkToProcess.isPage,
        frameId: mediaLinkToProcess.frameId ?? 0,
        pageUrl: pageInfo.pageUrl,
        sources: _.uniq(links.flatMap(link => link ? [hashLink(link)] : [])),
        durationSeconds: duration,
        isOld,
        // the app opens a page by itself
        requestHeaders: mediaLinkToProcess.isPage ? undefined : mediaLinkToProcess.requestHeaders,
        displayName: name,
        duration: duration === undefined ? undefined : createDurationString(duration),
        extension: fileExtension,
        size: size === undefined ? undefined : createSizeString(size),
    }
    const createItem = (
        {height, bandwidth}: Quality,
        framerate?: number,
    ) => {
        const resolution = height ? createResolutionString(height) : undefined
        const nameParts = [
            name,
            mediaLinkToProcess.name ? undefined : pageInfo.pageUrlHash,
            resolution,
            framerate ? `${framerate}fps` : undefined,
        ]
        return {
            ...common,
            quality: type === "media" ? height?.toString() ?? "best" : undefined,
            resolution,
            bandwidth: bandwidth === undefined ? undefined : createBandwidthString(bandwidth),
            suggestedFullName: nameParts.filter(Boolean).join("-") + "." + fileExtension,
        }
    }
    if (qualities) {
        return qualities.map(quality => createItem(quality))
    }
    const resolution = myVariant?.resolution
    return [createItem({
        height: resolution && Math.min(resolution.width, resolution.height),
        bandwidth: myVariant?.bandwidth,
    }, myVariant?.frameRate)]
}

function createResolutionString(height: number) {
    return `${height}p`
}


function createDurationString(duration: number) {
    const seconds = Math.floor(duration % 60)
    const minutes = Math.floor((duration / 60) % 60)
    const hours = Math.floor(duration / 3600)
    const m = minutes.toString().padStart(2, "0");
    const s = seconds.toString().padStart(2, "0");
    if (hours == 0) {
        return `${m}:${s}`
    } else {
        const h = hours.toString().padStart(2, "0");
        return `${h}:${m}:${s}`
    }
}


async function fetchPlaylistText(
    request: Request
) {
    const acceptedContentTypes = [...HLSUtils.HLS_CONTENT_TYPES, ...DASH_CONTENT_TYPES]
    const maxHLSPlaylistSize = MAX_PLAYLIST_SIZE

    const response = await run(async () => {
        try {
            return await fetch(request);
        } catch (e) {
            return null
        }
    })
    if (!response) {
        return null
    }
    if (!inRange(response.status, 200, 299)) {
        return null;
    }
    const contentType = response
        .headers
        .get("Content-Type")
        ?.toLowerCase()
    if (!contentType) {
        return null
    }
    const contentTypeMatch = acceptedContentTypes.some(
        item => contentType.startsWith(item)
    )
    const length = getContentLength(response.headers)
    let largeOrUnknownSize = true
    if (length !== null && length < maxHLSPlaylistSize) {
        largeOrUnknownSize = false
    }
    // some servers don't send proper content-type (@see HLSUtils.HLS_CONTENT_TYPES)
    // however we parse the data as the request has the extension of a playlist in its url (@see DownloadLinkInterceptor.getPlaylistType)
    // which probably contains playlist
    // we first check content type if its valid we don't care about the size
    // if the content type is not available we only proceed
    // if the content-length exists and is smaller than max allowed size
    if (contentTypeMatch || !largeOrUnknownSize) {
        return await response.text();
    }
    return null
}


function resolveUrl(url: string, base: string) {
    try {
        const resolved = new URL(url, base)
        // it isn't in the requests of the browser
        resolved.hash = ""
        return resolved.toString()
    } catch (e) {
        return url
    }
}

/**
 * Generates a short unique string based on a URL.
 * This helps when a user downloads multiple videos from the same website,
 * as the default file names might be identical. The generated string
 * serves as a postfix to differentiate the files.
 */
function shortSafeHash(url: string, length = 6): string {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
        // mix character codes with a prime to reduce collisions
        hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
    }
    let str = '';
    for (let i = 0; i < length; i++) {
        str = String.fromCharCode(97 + (hash % 26)) + str;
        hash = Math.floor(hash / 26);
    }
    return str;
}