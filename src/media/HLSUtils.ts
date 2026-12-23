import {MasterPlaylist, MediaPlaylist} from "hls-parser/types";
import HLS from "hls-parser";
import {getFileExtension, getFileFromUrl} from "~/utils/URLUtils";

export function parseHLSSilently() {
    HLS.setOptions({
        silent: true,
    })
}

export function isPlayListEncrypted(playlist: MasterPlaylist) {
    return playlist
        .sessionKeyList
        .some(key => key.method && key.method !== "NONE");
}

export function isMediaPlayListEncrypted(playlist: MediaPlaylist) {
    return playlist.segments.some(
        segment =>
            segment.key &&
            segment.key.method &&
            segment.key.method !== "NONE"
    );
}

/** the app downloads these faster by itself, the others need its video tools */
export function hasOnlySimpleSegments(playlist: MediaPlaylist) {
    return playlist.segments.every(segment =>
        !segment.map
        && !segment.byterange
        && getFileExtension(getFileFromUrl(segment.uri) ?? "") === "ts"
    )
}

export function isLive(playlist: MediaPlaylist) {
    return !playlist.endlist && playlist.playlistType !== "VOD"
}

export const HLS_CONTENT_TYPES = [
    "application/x-mpegurl",
    "application/vnd.apple.mpegurl",
    "audio/mpegurl",
    "audio/x-mpegurl",
]
