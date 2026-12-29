/** a download of the app that is running or waiting, see the /downloads path of its api */
export type ActiveDownload = {
    id: number,
    name: string,
    percent: number | null,
    downloaded: number,
    size: number,
    waiting: boolean,
}
