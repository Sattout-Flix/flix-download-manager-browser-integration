
export interface DownloadRequestItem {
    link: string
    downloadPage: string | null
    headers: DownloadRequestHeaders | null
    description: string | null,
    suggestedName: string | null,
    // "media" is a page that contains a video or the playlist of a stream, the app extracts it
    type: "hls" | "http" | "media"
    quality?: string
    // the link of the "media" is a playlist (HLS or DASH)
    stream?: boolean
}
export type DownloadRequestHeaders = Record<string, string>
