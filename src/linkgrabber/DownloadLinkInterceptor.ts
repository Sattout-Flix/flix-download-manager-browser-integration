import * as Configs from "~/configs/Config";
import {getLatestConfig} from "~/configs/Config";
import {inRange} from "~/utils/NumberUtils";
import {DownloadRequestHeaders, DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import {addDownload, getHeadersForUrl} from "~/background/actions";
import {run} from "~/utils/ScopeFunctions";
import {Tabs, WebRequest} from "webextension-polyfill";
import browser from "webextension-polyfill";
import {isChrome} from "~/utils/ExtensionInfo";
import urlMatch from "match-url-wildcard"
import {InterceptedMediaResult,} from "~/linkgrabber/LinkGrabberResponse";
import * as DateUtils from "~/utils/DateUtils";

import {OnMediaInterceptedFromRequestListener} from "~/media/OnMediaInterceptedFromRequestListener";
import {MEDIA_BLACKLIST_URLS} from "~/media/MediaBlackList";
import {HLS_CONTENT_TYPES} from "~/media/HLSUtils";
import {DASH_CONTENT_TYPES} from "~/media/DASHUtils";
import {getContentLength, getContentType} from "~/utils/HeaderUtils";
import {getFileExtension, getFileFromHeaders, getFileFromUrl} from "~/utils/URLUtils";
import _ from "lodash";
import * as BackgroundSharedState from "~/background/BackgroundSharedState";
import {DownloadRequestExtraInfo} from "~/interfaces/DownloadRequestExtraInfo";
import {matchesFileTypePattern} from "~/utils/FileTypeMatcher";

type TabInfo = {
    title?: string,
    url?: string,
}

export type InterceptedBrowserRequestWithResponse = {
    initialRequest: WebRequest.OnSendHeadersDetailsType
    finalRequest: WebRequest.OnSendHeadersDetailsType,
    finalResponse?: WebRequest.OnHeadersReceivedDetailsType,
    handledOnWebRequest?: boolean,
}

export abstract class DownloadLinkInterceptor {
    protected readonly pendingRequests: Record<string, InterceptedBrowserRequestWithResponse> = {}
    private onMediaDetectedListener: OnMediaInterceptedFromRequestListener | null = null
    private tabCache: Record<number, TabInfo> = {}

    protected setPendingRequest(id: string, requestHeaders: WebRequest.OnSendHeadersDetailsType) {
        let request = this.pendingRequests[id]
        if (request) {
            // track redirects
            request.finalRequest = requestHeaders
        } else {
            this.pendingRequests[id] = {
                initialRequest: requestHeaders,
                finalRequest: requestHeaders,
            }
        }
    }

    removePendingRequest(id: string) {
        setTimeout(() => {
            delete this.pendingRequests[id]
        }, 20_000)
    }

    protected readonly newTabs: Record<number, string> = {}

    protected addItemToNewTabs(tabId: number, link: string) {
        this.newTabs[tabId] = link
    }

    protected removeItemInNewTabs(tabId: number) {
        delete this.newTabs[tabId]
    }

    //utils

    protected isInConfigBlacklist(url: string) {
        const blackList = Configs.getLatestConfig().blacklistedUrls
        if (blackList.length == 0) {
            return false
        }
        return urlMatch(url, blackList)
    }

    protected isWebPageComponents(responseHeaders: Headers) {
        const contentType = getContentType(responseHeaders)
        if (contentType?.toLowerCase().startsWith("text/")) {
            return true
        }
        return false
    }

    /** many sites have no extension in the link of their playlists, and some send a wrong content type */
    protected getPlaylistType(url: string, responseHeaders: Headers): "hls" | "dash" | null {
        const contentType = getContentType(responseHeaders)?.toLowerCase() ?? ""
        const extension = getFileExtension(getFileFromUrl(url) ?? "").toLowerCase()
        const isOneOf = (types: string[]) => types.some(type => contentType.startsWith(type))
        if (extension === "m3u8" || isOneOf(HLS_CONTENT_TYPES)) {
            return "hls"
        }
        if (extension === "mpd" || isOneOf(DASH_CONTENT_TYPES)) {
            return "dash"
        }
        return null
    }

    protected isDirectMedia(responseHeaders: Headers) {
        const type = getContentType(responseHeaders)?.toLowerCase() ?? ""
        return type.startsWith("video") || type.startsWith("audio")
    }

    protected isInRegisteredFileFormats(fileExtension: string) {
        return matchesFileTypePattern(fileExtension, Configs.getLatestConfig().registeredFileTypes)
    }

    private doWeAcceptThisFileSize(contentLength: number | null): boolean {
        if (contentLength === null) {
            // no Content-Length header, accept it
            return true
        }
        const minKb = Configs.getLatestConfig().captureFileSizeMinimumKb || 0
        if (minKb > 0) {
            // skip files smaller than the minimum size
            if (contentLength < minKb * 1024) {
                return false
            }
        }
        return true
    }

    protected shouldHandleRequestForDirectDownload(details: WebRequest.OnHeadersReceivedDetailsType): boolean {
        if (!(
            details.type === "main_frame"
            || details.type === "sub_frame"
        )) {
            // console.log("capture_error","frame type is not captured",details.type)
            return false
        }
        if (details.method !== "GET") {
            // console.log("capture_error","method not supported",details.method)
            // we only handle GET method
            return false
        }
        if (!Configs.getLatestConfig().autoCaptureLinks) {
            // console.log("capture_error","auto capture disabled")
            return false
        }
        if (!inRange(details.statusCode, 200, 299)) {
            // console.log("capture_error","not success",details.statusCode)
            return false
        }
        const responseHeaders = getHeaders(details.responseHeaders)
        if (this.isWebPageComponents(responseHeaders)) {
            // console.log("capture_error","is Web component")
            return false
        }
        if (this.isInConfigBlacklist(details.originUrl || details.url)) {
            return false
        }
        const downloadPage = this.getDownloadPage(details)
        if (downloadPage && this.isInConfigBlacklist(downloadPage)) {
            return false
        }
        // check file size minimum requirement
        const contentLength = getContentLength(responseHeaders)
        if (!this.doWeAcceptThisFileSize(contentLength)) {
            return false
        }

        if (this.isBypassShortcutPressed()) {
            return false
        }

        return this.isDirectDownloadContent(details, responseHeaders)
    }

    private isBypassShortcutPressed() {
        return BackgroundSharedState.isBypassShortcutPressed()
    }

    private isDirectDownloadContent(
        details: WebRequest.OnHeadersReceivedDetailsType,
        responseHeaders: Headers,
    ): boolean {
        let fileName = getFileFromHeaders(responseHeaders)
        if (fileName === null) {
            fileName = getFileFromUrl(details.url)
        }
        if (fileName == null) {
            // console.log("capture_error","filename isNull")
            return false
        }
        const ext = getFileExtension(fileName)
        if (!this.isInRegisteredFileFormats(ext)) {
            // console.log("capture_error",`extension is not registered`,ext)
            return false
        }
        return true
    }


    protected async requestAddDownload(
        item: DownloadRequestItem,
        extraInfo: DownloadRequestExtraInfo,
    ) {
        const result = await addDownload([item], extraInfo)
        if (getLatestConfig().allowPassDownloadIfAppNotRespond) {
            return result
        }
        return true
    }

    protected createDirectDownloadItemFromWebRequest(
        request: WebRequest.OnSendHeadersDetailsType,
    ): DownloadRequestItem {
        let headers: Record<string, string> | null = null
        if (request?.requestHeaders) {
            headers = {}
            request.requestHeaders.forEach((header) => {
                if (header.value) {
                    headers![header.name] = header.value
                }
            })
        }
        const documentUrl = this.getDownloadPage(request)
        return {
            link: request.url,
            headers: headers,
            downloadPage: documentUrl,
            description: null,
            type: "http",
            suggestedName: null,
        }
    }

    private getDownloadPage(request: WebRequest.OnSendHeadersDetailsType): string | null {
        let documentUrl = request.documentUrl
        if (documentUrl) {
            return documentUrl
        }
        try {
            const tab = this.tabCache[request.tabId]
            return tab.url ?? null
        } catch (error) {
            return null
        }
    }

    protected isItNewTab(tabId: number) {
        const link = this.newTabs[tabId]
        return link !== undefined
    }


    protected async closeIfItWasNewTab(request: WebRequest.OnSendHeadersDetailsType) {
        if (!getLatestConfig().closeNewTabIfItWasCaptured) {
            return
        }
        const tabId = request.tabId
        if (this.isItNewTab(tabId)) {
            await browser.tabs.remove(tabId)
        }
    }

    // end of helper functions

    redirectDownloadsToExtension() {
        const filter: WebRequest.RequestFilter = {
            urls: ["*://*/*"],
        }
        browser.tabs.onCreated.addListener((tab) => {
            if (tab.id && tab.url) {
                this.addItemToNewTabs(tab.id, tab.url)
            }
            this.updateTabCache(tab)
        })
        browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if (changeInfo.url) {
                this.removeItemInNewTabs(tabId)
            }
            this.updateTabCache(tab)
        })
        browser.tabs.onRemoved.addListener((tabId, _) => {
            this.removeItemInNewTabs(tabId)
            delete this.tabCache[tabId]
        })
        browser.webRequest.onSendHeaders.addListener(
            (details) => {
                this.setPendingRequest(details.requestId, details)
                if (details.type === "main_frame") {
                    this.onMediaDetectedListener?.onPageRequested(details.tabId, details.url)
                } else if (details.type === "sub_frame") {
                    this.onMediaDetectedListener?.onFrameRequested(details.tabId, details.frameId, details.parentFrameId)
                }
            },
            filter,
            run(() => {
                const extra: WebRequest.OnSendHeadersOptions[] = ["requestHeaders"]
                if (isChrome()) {
                    // chrome does not give us all headers unless we ask it
                    extra.push("extraHeaders")
                }
                return extra
            })
        )
        browser.webRequest.onErrorOccurred.addListener(
            (details) => {
                this.removePendingRequest(details.requestId)
            },
            filter,
        )
        browser.webRequest.onResponseStarted.addListener(
            (details) => {
                const request = this.pendingRequests[details.requestId]
                if (!request) {
                    return
                }
                this.checkForMedia(details, request)
            },
            {
                types: ["media", "xmlhttprequest", "other"],
                urls: ["*://*/*"],
            },
            [
                "responseHeaders"
            ],
        )
        browser.webRequest.onCompleted.addListener(
            (details) => {
                this.removePendingRequest(details.requestId)
            },
            filter
        )
        browser.webRequest.onHeadersReceived.addListener(
            async (details) => {
                try {
                    const request = this.pendingRequests[details.requestId]
                    if (request === undefined) {
                        return this.passResponse()
                    }
                    request.finalResponse = details
                    const result = this.shouldHandleRequestForDirectDownload(details);
                    if (!result) {
                        return this.passResponse()
                    }
                    // let the browser.download now that we handled the request here!
                    request.handledOnWebRequest = true
                    // direct download
                    const downloadRequestItem = this.createDirectDownloadItemFromWebRequest(request.finalRequest)
                    const requestAccepted = await this.requestAddDownload(
                        downloadRequestItem,
                        {
                            tabId: request.initialRequest.tabId
                        }
                    );
                    if (requestAccepted) {
                        // if (!this.canBlockResponse()) {
                        // in chrome, we must cancel download using downloads api
                        // so, we must let this response be available a little
                        // then removing it
                        // }
                        await this.onDownloadSendToAppSuccess(request.finalRequest)
                        return this.cancelResponse()
                    } else {
                        await this.onDownloadSendToAppFailed(request)
                    }
                    return this.passResponse()
                } finally {
                    //
                }
            },
            filter,
            run(() => {
                const extra: WebRequest.OnHeadersReceivedOptions[] = ["responseHeaders"]
                if (this.canBlockResponse()) {
                    extra.push("blocking")
                }
                return extra
            })
        )
        browser.downloads?.onCreated?.addListener(async (details) => {
            if (!getLatestConfig().autoCaptureLinks) {
                // console.log("autoCaptureLinks is disabled")
                return
            }
            // filter blob:, data: etc.
            if (!details.url.startsWith("http")) {
                // console.log("download url not starts with http", details.url)
                return
            }
            if (details.byExtensionId) {
                // console.log("download is initiated by an extension", details.byExtensionName, details.byExtensionId)
                return
            }
            const diffTime = DateUtils.diffTime(details.startTime, Date.now())
            if (diffTime !== null && diffTime > 10_000) {
                // console.log(`the download is not created now, diff is ${diffTime}ms`)
                return
            }
            if (details.endTime) {
                // console.log(`the download is already finished! at ${details.endTime}`)
                return
            }
            // do we have recorded its request?
            const interceptedRequest = this
                .getInterceptedRequestByUrl(details.url)

            if (!interceptedRequest && this.shouldSkipUninterceptedDownloads()) {
                return
            }

            // this will be sent to the app, might be overridden if there is a pending request related to this url
            let downloadUrl = details.url
            let downloadPage: string | null = null

            // we might already start download in webRequest so just cancel it here
            if (interceptedRequest?.handledOnWebRequest) {
                // console.log("interceptedRequest already handled")
                await this.cancelDownload(details.id)
                return
            }
            if (interceptedRequest) {
                // we only support GET downloads, if we recorded the request then we can check if it
                if (interceptedRequest.finalRequest.method !== "GET") {
                    // console.log("request method is not supported", interceptedRequest?.finalRequest.method)
                    return
                }
                downloadUrl = interceptedRequest.finalRequest.url
                downloadPage = this.getDownloadPage(interceptedRequest.finalRequest)
            }
            if (!downloadPage) {
                downloadPage = details.referrer || null
            }
            if (this.isInConfigBlacklist(downloadUrl)) {
                return
            }
            if (downloadPage && this.isInConfigBlacklist(downloadPage)) {
                return
            }
            // check file size minimum requirement
            const contentLength = details.fileSize
            if (!this.doWeAcceptThisFileSize(contentLength)) {
                return
            }
            if (this.isBypassShortcutPressed()) {
                return
            }
            let requestHeaders: DownloadRequestHeaders = {}
            if (interceptedRequest) {
                interceptedRequest.finalRequest.requestHeaders?.forEach((header) => {
                    if (header.value) {
                        requestHeaders[header.name] = header.value
                    }
                })
            }
            if (_.isEmpty(requestHeaders)) {
                requestHeaders = await getHeadersForUrl(downloadUrl) || {}
            } else if (!Object.keys(requestHeaders).some(name => name.toLowerCase() === "cookie")) {
                // some browsers show only a few of the headers of their own downloads, without the cookie
                const cookie = (await getHeadersForUrl(downloadUrl))?.["Cookie"]
                if (cookie) {
                    requestHeaders["Cookie"] = cookie
                }
            }
            if (interceptedRequest?.finalResponse) {
                const response = interceptedRequest.finalResponse
                if (this.isInConfigBlacklist(response.originUrl || response.url)) {
                    return
                }
                const responseHeaders = getHeaders(response.responseHeaders)
                if (!this.isDirectDownloadContent(response, responseHeaders)) {
                    return
                }
            }

            await this.cancelDownload(details.id)
            const item: DownloadRequestItem = {
                link: downloadUrl,
                description: null,
                downloadPage: downloadPage,
                headers: requestHeaders,
                suggestedName: null,
                type: "http",
            };
            await this.requestAddDownload(
                item,
                {
                    tabId: interceptedRequest?.initialRequest.tabId
                }
            )
        })
    }

    private shouldSkipUninterceptedDownloads() {
        // browser.downloads might creates download that are manually created without initial requests.
        // for example
        // - by the browser download ui (retry button)
        // - websites that somehow tell browser to download something without actually sending initial requests
        // even though skipping will ignore some downloads however it makes the extension more predictive
        // just keeping this function for future.
        // maybe browsers expose apis that allow me better understand who creates the download item (the browser or the website)

        return true
    }

    async cancelDownload(id: number) {
        try {
            await browser.downloads.cancel(id)
            await browser.downloads.erase({id: id})
            await browser.downloads.removeFile(id)
        } catch (error) {

        }
    }


    getInterceptedRequestByUrl(url: string) {
        return Object.values(this.pendingRequests).find(
            pr => {
                return pr.finalRequest.url === url || pr.initialRequest.url === url
            }
        )
    }

    onMediaDetected(tabId: number, mediaResult: InterceptedMediaResult) {
        this.onMediaDetectedListener?.onMediaDetected(
            tabId, mediaResult,
        )
    }

    protected async onDownloadSendToAppSuccess(request: WebRequest.OnSendHeadersDetailsType) {
        await this.closeIfItWasNewTab(request)
    }

    private async onDownloadSendToAppFailed(request: InterceptedBrowserRequestWithResponse) {
        if (!Configs.getLatestConfig().allowPassDownloadIfAppNotRespond) {
            // we shouldn't pass the download to browser
            return
        }
        // we should start download by browser itself here

        // in mv2 the request is not passed to browser download manager yet
        // since we check this flag in browser.download.onCreate
        // we can simply revert it back to false so the browser can automatically download it
        request.handledOnWebRequest = false
        if (!this.canBlockResponse()) {
            // NO-OP for now. needs improvements

            // chrome and other mv3 doesn't allow us to block the response
            // at this point the browser.download already removed the download!
            // so we have to create another one!
            // await this.startDownloadUsingBrowserApi(request)
        }
    }

    // TODO improve this function, if I run this - my interceptor capture its request again
    //  so the download will be cancelled from the browser.download.onCreate logic
    /*
    private async startDownloadUsingBrowserApi(request: InterceptedBrowserRequestWithResponse) {
        const downloadRequest = request.finalRequest
        const url = downloadRequest.url
        const headers: Downloads.DownloadOptionsTypeHeadersItemType[] = (downloadRequest.requestHeaders ?? [])
            .filter((h) => h.value !== undefined)
            .map((h) => {
                return {
                    name: h.name,
                    value: h.value!,
                }
            })
            .filter((h) => {
                return !isForbiddenHeader(h.name, h.value)
            })
        try {
            await browser.downloads.download(
                {
                    url: url,
                    headers: headers,
                }
            )
        } catch (e) {
            console.warn("unable to add this download to the browser", e)
        }
    }
    */

    abstract passResponse(): any

    abstract cancelResponse(): any

    abstract canBlockResponse(): boolean

    setOnMediaDetectedListener(
        onMediaDetectedListener: OnMediaInterceptedFromRequestListener | null
    ) {
        this.onMediaDetectedListener = onMediaDetectedListener
    }

    private async checkForMedia(
        details: WebRequest.OnResponseStartedDetailsType,
        request: InterceptedBrowserRequestWithResponse,
    ) {
        if (!inRange(details.statusCode, 200, 299)) {
            return
        }
        const responseHeaders = getHeaders(details.responseHeaders)
        // the parts of a stream are also videos, but the page requests them by itself and not with a video element
        const mediaType = this.getPlaylistType(details.url, responseHeaders)
            ?? (details.type === "media" && this.isDirectMedia(responseHeaders) ? "http" : null)
        // the minimum size is for files, a playlist is always small
        if (!mediaType || !this.shouldProcessMedia(details, mediaType === "http")) {
            return
        }
        const tabId = details.tabId >= 0 ? details.tabId : await findTabOfWorker(details)
        if (tabId === null) {
            return
        }
        this.onMediaDetected(tabId, {
            type: "media",
            mediaType,
            url: details.url,
            initialUrl: request.initialRequest.url,
            frameId: Math.max(details.frameId, 0),
            requestHeaders: getHeaders(request.finalRequest.requestHeaders),
            responseHeaders,
        })
    }

    private shouldProcessMedia(details: WebRequest.OnResponseStartedDetailsType, checkSize: boolean) {
        if (!Configs.getLatestConfig().popupEnabled) {
            return false
        }
        const resourceUrl = details.originUrl || details.url;
        if (this.isInConfigBlacklist(resourceUrl)) {
            return false
        }
        if (this.isInMediaBlackList(resourceUrl)) {
            return false
        }
        const downloadPage = this.getDownloadPage(details)
        if (downloadPage) {
            if (this.isInConfigBlacklist(downloadPage)) {
                return false
            }
            if (this.isInMediaBlackList(downloadPage)) {
                return false
            }
        }
        // check file size minimum requirement
        const contentLength = getContentLength(getHeaders(details.responseHeaders))
        if (checkSize && !this.doWeAcceptThisFileSize(contentLength)) {
            return false
        }
        return true
    }

    private isInMediaBlackList(url: string) {
        const blackList = MEDIA_BLACKLIST_URLS
        if (blackList.length == 0) {
            return false
        }
        return urlMatch(url, blackList)
    }

    private updateTabCache(tab: Tabs.Tab) {
        if (!tab.id) return
        let tabInfo = this.tabCache[tab.id]
        if (!tabInfo) {
            tabInfo = {}
            this.tabCache[tab.id] = tabInfo
        }
        tabInfo.url = tab.url
        tabInfo.title = tab.title
    }
}

/** the service worker of a site makes the requests for all of its tabs, the browser doesn't tell for which one */
async function findTabOfWorker(details: WebRequest.OnResponseStartedDetailsType): Promise<number | null> {
    // chrome and firefox have different names for it
    const {initiator, originUrl} = details as { initiator?: string, originUrl?: string }
    try {
        const {protocol, origin} = new URL(initiator ?? originUrl ?? "")
        if (!protocol.startsWith("http")) {
            return null // our own requests
        }
        const tabs = (await browser.tabs.query({})).filter(tab => tab.url?.startsWith(origin + "/"))
        return (tabs.find(tab => tab.active) ?? tabs[0])?.id ?? null
    } catch (e) {
        return null
    }
}

/**
 * A Headers object only takes latin-1, and throws on a file name in any other alphabet, which lost the download.
 * The other characters are percent encoded, the file name is decoded again when it is read.
 */
function toHeaderText(value: string): string {
    return value.replace(/[\u0100-\uffff]+/g, part => {
        try {
            return encodeURIComponent(part)
        } catch (e) {
            return "_"
        }
    })
}

function getHeaders(responseHeaders?: browser.WebRequest.HttpHeaders): Headers {
    const headers = new Headers()
    responseHeaders?.forEach((header) => {
        if (header.value) {
            headers.set(header.name, toHeaderText(header.value))
        }
    })
    return headers
}
