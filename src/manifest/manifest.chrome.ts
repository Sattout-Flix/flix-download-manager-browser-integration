import {
    getBackgroundScript,
    getBaseManifest,
    getBrowserActionInfo,
    getCommonPermissions,
    getHostPermissions
} from "./shared";
import ManifestV3 = chrome.runtime.ManifestV3;
// import ManifestV2 = chrome.runtime.ManifestV2;

export function getManifestForChrome(): ManifestV3 {
    return {
        // as far as I know manifest version 3 does not allow request blocking
        manifest_version: 3,
        ...getBaseManifest(),
        // fixed public key => the extension id is the same on every machine when loaded unpacked.
        // the desktop app only accepts native messaging from this id
        key: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArEmAnn/q2CVXhzNFTfCwNQrVTzhaSTiyOyNcGiMJW5HVOauZaj641EQJzJesFob7SO0k70CFX+5mJuDT/bAIsuy+OypUjcB4L4lW4Hv/JCyams50xWLYpq627YKQNv65DgRqUV9CbKbdEzqvqwFOF8k+DQHUPpbYwUwJnoQtG39RtJ3s6tDAl35LTD+UWs6qD0llhDbnCLi71SAgrXEOqW7ZuLSOVaY7nNbNOK5tJB5sfkI9I+Nvr1Zuo2DpDiXIm40LO/f0Ro6mpj2P6+dH4ZM3QMt0dyfMh8zZvg6SlHeNtMWHSox8miLyfyL/5h4UNvaXZzlWi3n5NrJP3DTN1wIDAQAB",
        background: {
            service_worker: getBackgroundScript(),
        },
        action: getBrowserActionInfo(),
        host_permissions: getHostPermissions(),
        // the logo in the download buttons that are shown on the pages
        web_accessible_resources: [{
            resources: ["icons/icon-48.png"],
            matches: ["<all_urls>"],
        }],
        permissions: [
            ...getCommonPermissions(),
            "nativeMessaging",
        ],
    }
    /*return {
        manifest_version: 2,
        ...getBaseManifest(),
        background: {
            scripts: [getBackgroundScript()],
        },
        browser_action: getBrowserActionInfo(),
        permissions: [
            ...getHostPermissions(),
            ...getCommonPermissions(),
        ],
    }*/
}
