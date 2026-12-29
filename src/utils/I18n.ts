import browser from "webextension-polyfill";
import * as Configs from "~/configs/Config";
import en from "../../public/_locales/en/messages.json";
import ar from "../../public/_locales/ar/messages.json";

type Messages = Record<string, { message: string, placeholders?: Record<string, { content: string }> }>

// the browser can only translate to its own language, so a chosen language is read from here
const bundled: Record<"en" | "ar", Messages> = {en, ar}

function chosenLanguage(): Configs.Config["language"] {
    try {
        return Configs.getLatestConfig().language
    } catch {
        // the config is not loaded yet
        return "auto"
    }
}

export function translate(key: string, substitutions: string[] = []): string {
    const language = chosenLanguage()
    if (language === "auto") {
        return browser.i18n.getMessage(key, substitutions)
    }
    const entry = bundled[language][key] ?? bundled.en[key]
    if (!entry) {
        return ""
    }
    return entry.message.replace(/\$(\w+)\$/g, (match, name: string) => {
        const content = entry.placeholders?.[name.toLowerCase()]?.content
        const position = /^\$(\d+)$/.exec(content ?? "")
        return position ? substitutions[Number(position[1]) - 1] ?? "" : content ?? match
    })
}

export function textDirection(): "rtl" | "ltr" {
    const language = chosenLanguage()
    if (language === "auto") {
        return browser.i18n.getMessage("@@bidi_dir") === "rtl" ? "rtl" : "ltr"
    }
    return language === "ar" ? "rtl" : "ltr"
}

export function applyDirection() {
    const language = chosenLanguage()
    document.documentElement.dir = textDirection()
    document.documentElement.lang = language === "auto" ? browser.i18n.getUILanguage() : language
}
