import {InterceptedMediaResult, InterceptedMediaType} from "~/linkgrabber/LinkGrabberResponse";

export interface OnMediaInterceptedFromRequestListener {
    onMediaDetected(
        tabId: number,
        mediaResult: InterceptedMediaResult,
    ): void

    /** the tab is going to open a new page, or to download the link */
    onPageRequested(tabId: number, url: string): void

    onFrameRequested(tabId: number, frameId: number, parentFrameId: number): void
}