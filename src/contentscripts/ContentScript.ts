import {translate} from "~/utils/I18n";
import {getLinksFromSelection} from "~/utils/LinkExtractor";
import * as selectionPopup from "~/popup/selection/SelectionPopup";
import {showMediaButton} from "~/media/button/MediaButton";
import {startSendingVideoArea} from "~/media/button/VideoAreas";
import {detectUnknownVideos} from "~/media/UnknownVideoDetector";
import {MAX_PLAYLIST_SIZE} from "~/media/PlaylistSize";
import {getContentLength} from "~/utils/HeaderUtils";
import {debounce} from "~/utils/Debaunce";
import * as mousePosition from "~/utils/MouseUtil"
import * as HoldingKeyTracker from "~/utils/HoldingKeyTracker"
import * as Configs from "~/configs/Config"
import {run} from "~/utils/ScopeFunctions";
import {onMessage} from "webext-bridge/content-script"
import browser from "webextension-polyfill";
import {createAlertStringForMyExtension} from "~/utils/AlertMessageCreator";
import {addDownloads} from "~/contentscripts/AddDownloads";
import {sendMessage} from "webext-bridge/content-script";
import {DefinedCommands} from "~/message/Commands";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import {bootYouTubeButton} from "~/media/youtube/YouTubeButton";
import ContentScriptEntryType from "~/utils/EntryPointTypes/ContentScript/ContentScriptEntryType";

const showPopupDelayed = debounce(500)

async function checkAndReportLinks() {
    const selection = window.getSelection();
    if (selection == null) {
        alert(createAlertStringForMyExtension(translate("popup_alert_nothing_selected")))
        return
    }
    let downloadItems = getLinksFromSelection(selection)
    if (downloadItems.length == 0) {
        alert(createAlertStringForMyExtension(translate("popup_alert_no_link_detected")))
        return
    }
    await addDownloads(downloadItems)
}

let lastSelectionConsumed = true

function shouldCreatePopup() {
    return lastSelectionConsumed && Configs.getLatestConfig().popupEnabled
}

// the background sends these as soon as we are connected, so don't wait for the init
onMessage(DefinedCommands.LOCATE_VIDEO, () => startSendingVideoArea())
onMessage(DefinedCommands.DOWNLOADABLE_MEDIA_DETECTED, (msg) => {
    showMediaButton(msg.data.token, msg.data.media, (media) => {
        addDownloads([
            {
                link: media.uri,
                suggestedName: media.suggestedFullName ?? "",
                type: media.type,
                quality: media.quality,
                stream: media.isStream,
                downloadPage: media.pageUrl,
                headers: media.requestHeaders ?? null,
                description: null
            }
        ])
    })
})

onMessage(DefinedCommands.FETCH_PLAYLIST, async (msg) => {
    try {
        const response = await fetch(msg.data)
        const length = getContentLength(response.headers) ?? 0
        return response.ok && length <= MAX_PLAYLIST_SIZE ? await response.text() : null
    } catch (e) {
        return null
    }
})

const isYouTube = /(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname)

export default defineExtensionEntry()
    .withType(ContentScriptEntryType)
    .withInit(async () => {
        if (!isYouTube) {
            detectUnknownVideos((url, duration) => {
                sendMessage(DefinedCommands.UNKNOWN_VIDEO_PLAYED, {url, duration}, "background")
            })
        }
        if (window !== window.top) {
            // frames only tell where their videos are
            return
        }
        try {
            mousePosition.boot()
            HoldingKeyTracker.boot()
            selectionPopup.setOnPopupClicked(async () => {
                checkAndReportLinks()
            })

            if (isYouTube) {
                bootYouTubeButton((videoLink, title, quality) => {
                    addDownloads([
                        {
                            link: videoLink,
                            suggestedName: `${title}.${quality.extension}`,
                            type: "media",
                            quality: quality.id,
                            downloadPage: videoLink,
                            headers: null,
                            description: null,
                        }
                    ])
                })
            }

            document.addEventListener("selectionchange", () => {
                lastSelectionConsumed = true
                const selection = window.getSelection();
                if (!selection || selection.type !== "Range") {
                    selectionPopup.closeAddDownloadPopupUi();
                }
            })

            document.addEventListener("mousedown", () => {
                showPopupDelayed.cancel()
            })

            document.addEventListener("mouseup", (mouseEvent) => {
                showPopupDelayed(() => {
                    const mousePositionInPage = mousePosition.getMousePositionInPage();
                    if (!shouldCreatePopup() || mousePositionInPage === null) {
                        return;
                    }
                    const selection = window.getSelection();
                    if (selection == null) {
                        return;
                    }
                    if (selection.type !== "Range") {
                        return;
                    }
                    const linksFromSelection = getLinksFromSelection(selection);
                    if (linksFromSelection.length == 0) {
                        return
                    }
                    lastSelectionConsumed = false
                    selectionPopup.showAddDownloadPopupUi(mousePositionInPage)
                })
                run(async () => {
                    try {
                        await sendMessage(
                            DefinedCommands.SET_HOLDING_KEY,
                            HoldingKeyTracker.getHoldingShortcut(mouseEvent),
                            "background"
                        )
                    } catch (e) {
                        // ignored
                    } finally {
                        HoldingKeyTracker.clear()
                    }
                })
            })

            onMessage(DefinedCommands.SHOW_LOG, (msg) => {
                console.log(...msg.data)
            })
            onMessage(DefinedCommands.SHOW_ALERT, (msg) => {
                alert(createAlertStringForMyExtension(msg.data))
            })
            onMessage(DefinedCommands.CHECK_SELECTED_TEXT_FOR_LINKS, (msg) => {
                checkAndReportLinks()
            })
        } catch (e) {
            console.log("failed to load ab-dm-extension", e)
            throw e
        }
    })



