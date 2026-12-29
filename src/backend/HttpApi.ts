import isNetworkError from "is-network-error";
import {HttpApiError, NetworkError} from "~/backend/BackendError";
import {AddDownloadRequest} from "~/interfaces/AddDownloadRequest";
import {IAppApi} from "~/backend/IAppApi";
import {getLatestConfig} from "~/configs/Config";
import {isNullOrBlank} from "~/utils/StringUtils";
import {head} from "lodash";
import Constants from "~/utils/Constants";
import type {ActiveDownload} from "~/interfaces/ActiveDownload";
import {AddDownloadRequestWithExtraInfo} from "~/interfaces/AddDownloadRequestWithExtraInfo";

export function createHttpApiClient(
    port: number,
    basePath: string = "",
) {
    return new HttpApi(
        `http://localhost:${port}/${basePath}`
    )
}

export class HttpApi implements IAppApi {
    constructor(private apiUrl: string) {
    }

    private async request(
        path: string,
        payload: any,
        method: "GET" | "POST" = "POST",
        timeout: number = 500,
    ) {
        const apiKey = getLatestConfig().apiKey
        const headers: HeadersInit = {}
        if (!isNullOrBlank(apiKey)) {
            headers[Constants.authHeaderName] = apiKey
        }
        const controller = new AbortController()
        const id = setTimeout(() => controller.abort(), timeout)
        let response: Response
        try {
            response = await fetch(this.apiUrl + path, {
                method: method,
                headers: headers,
                body: method === "GET" ? undefined : JSON.stringify(payload),
                signal: controller.signal,
            })
        } catch (e) {
            if (isNetworkError(e) || controller.signal.aborted) {
                throw new NetworkError()
            } else {
                throw e
            }
        } finally {
            clearTimeout(id)
        }
        if (!response.ok) {
            throw new HttpApiError(response)
        }
        return response
    }

    async addDownload(request: AddDownloadRequestWithExtraInfo) {
        await this.request("add", request.downloadRequest)
        return true
    }

    async listDownloads(): Promise<ActiveDownload[]> {
        // the app takes a moment to refresh the list
        const response = await this.request("downloads", null, "GET", 2000)
        return await response.json()
    }

    async ping(): Promise<boolean> {
        await this.request("ping", null)
        return true
    }
}
