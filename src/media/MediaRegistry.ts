import browser from "webextension-polyfill";
import {InterceptedMediaResult} from "~/linkgrabber/LinkGrabberResponse";
import {OnMediaInterceptedFromRequestListener} from "~/media/OnMediaInterceptedFromRequestListener";
import {DownloadableMedia, MediaOnTab} from "~/media/MediaOnTab";
import {onMessage, sendMessage} from "webext-bridge/background";
import * as HLSUtils from "~/media/HLSUtils"
import {DefinedCommands} from "~/message/Commands";
import _ from "lodash";
import urlMatch from "match-url-wildcard"
import {getLatestConfig} from "~/configs/Config";
import {MEDIA_BLACKLIST_URLS} from "~/media/MediaBlackList";

export class MediaRegistry implements OnMediaInterceptedFromRequestListener {
    private readonly tabsMap: Record<number, MediaOnTab | undefined> = {}
    /** the last address of each tab that was loaded from the server, the other changes are in the same document */
    private readonly requestedPages: Record<number, { url: string, isWaiting: boolean } | undefined> = {}

    constructor() {
        HLSUtils.parseHLSSilently()
    }

    private getOrCreateMediaInPage(
        tabId: number
    ): MediaOnTab {
        let result = this.tabsMap[tabId]

        if (!result) {
            let latestList: DownloadableMedia[] = []
            const locatedFrames = new Set<number>()
            result = new MediaOnTab(tabId, {
                onListUpdated(list: DownloadableMedia[]) {
                    latestList = list
                    showMedia(tabId, list, locatedFrames, () => latestList === list)
                }
            })
            this.tabsMap[tabId] = result
        }
        return result
    }

    boot() {
        browser.tabs.onRemoved.addListener(
            (tabId, _) => {
                delete this.requestedPages[tabId]
                const page = this.tabsMap[tabId]
                if (!page) {
                    return
                }
                page.close()
                delete this.tabsMap[tabId]
            }
        )
        browser.tabs.onUpdated.addListener(
            (tabId, changeInfo, _) => {
                const mediaOnTab = this.tabsMap[tabId]
                const requestedPage = this.requestedPages[tabId]
                if (requestedPage?.isWaiting && (changeInfo.status === "loading" || changeInfo.url)) {
                    requestedPage.isWaiting = false
                    mediaOnTab?.reset()
                } else if (changeInfo.url && changeInfo.url.split("#")[0] !== requestedPage?.url) {
                    mediaOnTab?.onVisitedInDocument()
                }
                if (changeInfo.title) {
                    mediaOnTab?.onTitleChanged()
                }
            }
        )
        onMessage(DefinedCommands.UNKNOWN_VIDEO_PLAYED, ({data, sender}) => {
            const {popupEnabled, blacklistedUrls} = getLatestConfig()
            const isBlocked = [...blacklistedUrls, ...MEDIA_BLACKLIST_URLS].length > 0
                && urlMatch(data.url, [...blacklistedUrls, ...MEDIA_BLACKLIST_URLS])
            if (popupEnabled && !isBlocked) {
                this.getOrCreateMediaInPage(sender.tabId).processPage(data.url, sender.frameId ?? 0, data.duration)
            }
        })
    }

    onFrameRequested(tabId: number, frameId: number, parentFrameId: number) {
        if (tabId >= 0) {
            this.getOrCreateMediaInPage(tabId).onFrameRequested(frameId, parentFrameId)
        }
    }

    onPageRequested(tabId: number, url: string) {
        this.requestedPages[tabId] = {url: url.split("#")[0], isWaiting: true}
    }


    async onMediaDetected(tabId: number, mediaResult: InterceptedMediaResult) {
        if (tabId < 0) {
            return
        }
        await (
            this
                .getOrCreateMediaInPage(tabId)
                .process(mediaResult)
        )
    }
}

// a frame may still be loading when it requests its media, and some of them don't have our content script
const FRAME_ANSWER_TIMEOUT = 5_000

/** @returns the token of the frame's document, or null if it can't tell where its video is */
async function locateVideo(tabId: number, frameId: number): Promise<string | null> {
    try {
        return await Promise.race([
            sendMessage(
                DefinedCommands.LOCATE_VIDEO,
                null,
                {
                    tabId: tabId,
                    frameId: frameId,
                    context: "content-script"
                }
            ),
            new Promise<null>(resolve => setTimeout(() => resolve(null), FRAME_ANSWER_TIMEOUT)),
        ])
    } catch (e) {
        return null
    }
}

/** the page shows the buttons of all videos, also of those in its frames */
async function showMedia(
    tabId: number,
    media: DownloadableMedia[],
    /** the frames that have told where their video is */
    locatedFrames: Set<number>,
    isLatest: () => boolean,
) {
    const send = (token: string | null, media: DownloadableMedia[]) => sendMessage(
        DefinedCommands.DOWNLOADABLE_MEDIA_DETECTED,
        {token, media},
        {
            tabId: tabId,
            context: "content-script"
        }
    )
    const [mediaOfPage, mediaOfFrames] = _.partition(media, item => item.frameId === 0)
    send(null, mediaOfPage)
    const located = await Promise.all(
        Object.values(_.groupBy(mediaOfFrames, item => item.frameId)).map(async media => {
            const {frameId} = media[0]
            const token = await locateVideo(tabId, frameId)
            // when it doesn't answer anymore, the page has removed it
            const isGone = token === null && locatedFrames.has(frameId)
            if (token !== null) {
                locatedFrames.add(frameId)
            }
            return {token, media: isGone ? [] : media}
        })
    )
    if (!isLatest()) {
        return
    }
    const notLocated = located.filter(({token}) => token === null).flatMap(({media}) => media)
    if (notLocated.length > 0) {
        send(null, [...mediaOfPage, ...notLocated])
    }
    for (const {token, media} of located) {
        if (token !== null) {
            send(token, media)
        }
    }
}
