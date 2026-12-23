import pkg from "../../package.json";
import ManifestPermissions = chrome.runtime.ManifestPermissions;

export function getBaseManifest() {
    const icon48="icons/icon-48.png"
    const icon96="icons/icon-96.png"
    const icon128="icons/icon-128.png"
    return {
        name: pkg.displayName,
        short_name: "FDM",
        description: pkg.description,
        version: pkg.version,
        homepage_url:pkg.homepage,
        author: pkg.author,
        default_locale: "en",
        icons: {
            48: icon48,
            96: icon96,
            128: icon128,
        },
        content_scripts: [{
            matches: ["*://*/*"],
            js: ["src/entrypoint/EarlyContentScript.ts"],
            all_frames: true,
            run_at: "document_start" as const,
        }, {
            matches: ["*://*/*"],
            js: ["src/entrypoint/ContentScript.ts"],
            // many videos are in a frame of another site
            all_frames: true,
        }],
        options_ui: {
            page: "src/entrypoint/OptionUi/index.html",
            open_in_tab: true,
        },
    }
}


export function getBrowserActionInfo(){
    return  {
        default_title: "Flix Download Manager (FDM)",
        default_popup: "src/entrypoint/BrowserAction/index.html",
    }
}
export function getBackgroundScript(){
    return "src/entrypoint/Background.ts"
}
export function getHostPermissions(){
    return [
        "*://*/*",
    ]
}
export function getCommonPermissions():ManifestPermissions[]{
    return [
        "contextMenus",
        "webRequest",
        "cookies",
        "storage",
        "tabs",
        "downloads",
        "notifications",
    ]
}
