
export interface DownloadRequestItem {
    link: string
    downloadPage: string | null
    headers: DownloadRequestHeaders | null
    description: string | null,
    suggestedName: string | null,
    // "media" is a page that contains a video, the app extracts it
    type: "hls" | "http" | "media"
    quality?: string
}
export type DownloadRequestHeaders = Record<string, string>
