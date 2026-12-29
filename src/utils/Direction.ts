import browser from "webextension-polyfill";

/** "rtl" when the language of the browser is written from the right, like arabic */
export function textDirection() {
    return browser.i18n.getMessage("@@bidi_dir") === "rtl" ? "rtl" : "ltr"
}

export function applyDirection() {
    document.documentElement.dir = textDirection()
    document.documentElement.lang = browser.i18n.getUILanguage()
}
