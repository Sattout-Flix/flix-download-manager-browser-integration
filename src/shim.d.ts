// shim.d.ts

import { ProtocolWithReturn } from "webext-bridge";
import {DownloadRequestHeaders, DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import {DownloadableMedia} from "~/media/MediaOnTab";
import {ActiveDownload} from "~/interfaces/ActiveDownload";
import type {Runtime} from "webextension-polyfill";

declare module "webext-bridge" {
    export interface ProtocolMap {
        add_download: ProtocolWithReturn<DownloadRequestItem[],boolean>;
        downloadable_media_detected: {
            // the document that plays them, null for the page itself
            token: string | null,
            media: DownloadableMedia[],
        };
        // asks a frame to tell the page where its video is, returns its token
        locate_video: ProtocolWithReturn<null, string | null>;
        // the servers of some sites only answer to the page itself
        fetch_playlist: ProtocolWithReturn<string, string | null>;
        // a video is playing, and its document doesn't know where it comes from
        unknown_video_played: { url: string, duration: number };
        show_alert: string;
        show_log:string[];
        check_selected_text_for_links:null;
        test_http_port: ProtocolWithReturn<number, boolean>;
        test_native_messaging: ProtocolWithReturn<undefined, boolean>;
        is_app_reachable: ProtocolWithReturn<undefined, boolean>;
        list_downloads: ProtocolWithReturn<undefined, ActiveDownload[] | null>;
        get_headers:ProtocolWithReturn<string[],(DownloadRequestHeaders | null)[]>;
        set_holding_key: string;
        get_platform: ProtocolWithReturn<undefined, Runtime.PlatformInfo>,
    }
}
