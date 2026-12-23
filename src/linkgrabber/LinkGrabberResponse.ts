export type InterceptedMediaType = "hls" | "dash" | "http";
export type InterceptedMediaResult = {
    type: "media",
    mediaType: InterceptedMediaType,
    url: string,
    /** the link that the page has requested, it's different from the url after a redirect */
    initialUrl: string,
    /** the frame that requested it, 0 is the page itself */
    frameId: number,
    requestHeaders: Headers,
    responseHeaders: Headers,
}
