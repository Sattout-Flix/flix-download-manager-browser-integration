import {LanguageSelect} from "~/components/LanguageSelect";
import React, {ReactNode, useEffect, useState} from "react";
import "~/assets/css/styles.css"
import {BaseViewModel, useViewModel} from "~/base/BaseViewModel";
import {action, makeObservable, observable} from "mobx";
import {observer} from "mobx-react-lite"
import {run} from "~/utils/ScopeFunctions";
import * as Configs from "~/configs/Config";
import browser from "webextension-polyfill";
import {AppIcon, NextIcon, SettingsIcon} from "~/components/ReactIcons";
import {sendMessage} from "webext-bridge/popup";
import {DefinedCommands} from "~/message/Commands";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import {createRoot} from "react-dom/client";
import BrowserActionEntryType from "~/utils/EntryPointTypes/BrowserAction/BrowserActionEntryType";
import {isMobile} from "~/utils/platform/Platform";
import {Disposable} from "~/utils/disposable";
import {convertRxSubscriptionToDisposable} from "~/utils/DisposableUtils";
import * as Permissions from "~/utils/Permissions";
import Constants from "~/utils/Constants";
import {ActiveDownloads} from "~/browseractionpopup/ActiveDownloads";
import {applyDirection, translate} from "~/utils/I18n";

function getHttpHostname(url: string | undefined): string | null {
    if (!url) {
        return null
    }
    try {
        const parsed = new URL(url)
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null
        }
        return parsed.hostname || null
    } catch (e) {
        return null
    }
}

function getHostnameFromPattern(pattern: string): string | null {
    const trimmed = pattern.trim()
    if (!trimmed || trimmed.includes("*")) {
        return null
    }
    try {
        const hasProtocol = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
        const parsed = new URL(hasProtocol ? trimmed : `http://${trimmed}`)
        return parsed.hostname.toLowerCase() || null
    } catch (e) {
        return null
    }
}

class BrowserActionViewModel extends BaseViewModel {
    private readonly keys: string[]

    constructor(initialStates: Configs.Config) {
        super();
        makeObservable(this)
        this.keys = Object.keys(initialStates)
        this.keys
            .forEach((k) => {
                // @ts-ignore
                this[k] = initialStates[k]
            })
    }

    private disposable = new Disposable()

    protected setUp() {
        const configChangeSubscription = Configs.getOnChanged().subscribe((config) => {
            this.autoCaptureLinks = config.autoCaptureLinks
            this.popupEnabled = config.popupEnabled
            this.silentAddDownload = config.silentAddDownload
            this.blacklistedUrls = config.blacklistedUrls
        })
        this.disposable.add(convertRxSubscriptionToDisposable(configChangeSubscription))
        run(async () => {
            const activeTabs = await browser.tabs.query({active: true, currentWindow: true})
            this.setCurrentHost(getHttpHostname(activeTabs[0]?.url))
        })
        run(async () => {
            const isAppReachable = await sendMessage(
                DefinedCommands.IS_APP_REACHABLE,
                undefined,
                "background",
            )
            this.setCanReachable(isAppReachable)
        })
    }

    protected cleanUp() {
        this.disposable.dispose()
    }

    @observable
    popupEnabled!: boolean
    @observable
    autoCaptureLinks!: boolean
    @observable
    silentAddDownload!: boolean

    @observable
    blacklistedUrls!: string[]

    @observable
    currentHost: string | null = null

    @action
    setCurrentHost(value: string | null) {
        this.currentHost = value
    }

    get isCurrentSiteIgnored(): boolean {
        const host = this.currentHost
        if (host === null) {
            return false
        }
        return this.blacklistedUrls.some(url => getHostnameFromPattern(url) === host)
    }

    setIgnoreCurrentSite(ignore: boolean) {
        const host = this.currentHost
        if (!host) {
            return
        }
        const others = this.blacklistedUrls.filter(url => getHostnameFromPattern(url) !== host)
        Configs.setConfigItem("blacklistedUrls", ignore ? [...others, host] : others)
    }

    @observable
    canReachable: boolean | null = null

    @action
    setCanReachable(value: boolean) {
        this.canReachable = value
    }

    setAutoCaptureLinks(value: boolean) {
        Configs.setConfigItem("autoCaptureLinks", value)
    }

    setPopupEnabled(value: boolean) {
        Configs.setConfigItem("popupEnabled", value)
    }

    setSilentAddDownload(value: boolean) {
        Configs.setConfigItem("silentAddDownload", value)
    }

}


function MoreSettings() {
    return <OptionItem
        onClick={() => {
            browser.runtime.openOptionsPage()
            window.close()
        }}
        left={
            translate("browser_action_more_settings")
        }
        right={
            <SettingsIcon className="w-5 h-5 text-secondary"/>
        }
    />

}

function Website() {
    return <OptionItem
        onClick={() => {
            browser.tabs.create({url: Constants.website})
            window.close()
        }}
        left={translate("project_website")}
        right={<NextIcon className="w-5 h-5 text-secondary rtl:-scale-x-100"/>}
    />
}

function Header(
    props: {
        canReachable: boolean | null
    }
) {
    const reachable = props.canReachable
    let status = run(() => {
        const commonStyles = "inline-flex items-center gap-1.5 rounded-full border border-white/[0.15] bg-[#20222C]/60 px-2.5 py-1 text-xs font-semibold "
        const dot = <span className="h-1.5 w-1.5 rounded-full bg-current"/>
        if (reachable === true) {
            return <div className={commonStyles + "text-success"}>
                {dot}
                {translate("connection_connected")}
            </div>
        } else if (reachable === false) {
            return <div className={commonStyles + "text-error"}>
                {dot}
                {translate("connection_not_connected")}
            </div>
        } else {
            return <div className={commonStyles + "text-muted"}>
                {dot}
                {translate("connection_checking")}...
            </div>
        }
    })


    return <div className="fx-hero p-4">
        <div className="text-xs font-bold text-secondary">{translate("browser_action_popup_title")}</div>
        <div className="mt-1 flex items-center gap-2.5">
            <AppIcon className="w-9 h-9"/>
            <span dir="ltr" className="fx-wordmark text-[32px]">FDM</span>
        </div>
        {!isMobile() && <div className="mt-3">{status}</div>}
    </div>
}

const BrowserActionUi: React.FC<{
    vm: BrowserActionViewModel
}> = observer((props) => {
    const vm = useViewModel(() => props.vm)
    return <div data-theme="flix" className="w-[340px] bg-base-100 p-3 space-y-3 text-sm">
        <Header canReachable={vm.canReachable}/>
        {!isMobile() && <ActiveDownloads/>}
        <div className="fx-card overflow-hidden divide-y divide-white/5">
            <PermissionsRequests/>
            <AutoCaptureSection enabled={vm.autoCaptureLinks} toggle={(v) => vm.setAutoCaptureLinks(v)}/>
            <EnableSection enabled={vm.popupEnabled} toggle={(v) => vm.setPopupEnabled(v)}/>
            <SilentAddDownload enabled={vm.silentAddDownload} toggle={(v) => vm.setSilentAddDownload(v)}/>
            <IgnoreWebsiteSection
                host={vm.currentHost}
                ignored={vm.isCurrentSiteIgnored}
                toggle={(v) => vm.setIgnoreCurrentSite(v)}
            />
        </div>
        <div className="fx-card overflow-hidden divide-y divide-white/5">
            <div className="flex items-center gap-3 px-4 py-3 font-semibold">
                <div>{translate("config_language")}</div>
                <div className="flex-grow"></div>
                <LanguageSelect/>
            </div>
            <MoreSettings/>
            <Website/>
        </div>
    </div>
})

function OptionItem(
    props: {
        left: ReactNode,
        right: ReactNode,
        onClick: () => void,
    }
) {
    return <div onClick={props.onClick}
                className="flex flex-col px-4 py-3 cursor-pointer select-none font-semibold hover:bg-white/5 transition-colors">
        <div className="flex flex-row items-center">
            {props.left}
            <div className="flex-grow min-w-[0.75rem]"></div>
            {props.right}
        </div>
    </div>
}

function EnableSection(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        left={
            <div>{translate("config_show_popups")}</div>
        }
        onClick={
            () => props.toggle(!props.enabled)
        }
        right={
            <input
                checked={props.enabled}
                type="checkbox"
                className="fx-switch"/>
        }
    />
}

function SilentAddDownload(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        left={
            <div>{translate("config_silent_add_download")}</div>
        }
        onClick={
            () => props.toggle(!props.enabled)
        }
        right={
            <input
                checked={props.enabled}
                type="checkbox"
                className="fx-switch"/>
        }
    />
}

function IgnoreWebsiteSection(
    props: {
        host: string | null,
        ignored: boolean,
        toggle: (v: boolean) => void,
    }
) {
    const available = props.host !== null
    return <OptionItem
        left={
            <div className="flex flex-col min-w-0">
                <div>{translate("config_ignore_this_website")}</div>
                <div dir="auto" className="truncate text-xs font-normal text-muted">
                    {props.host ?? translate("config_ignore_this_website_unavailable")}
                </div>
            </div>
        }
        onClick={() => {
            if (available) {
                props.toggle(!props.ignored)
            }
        }}
        right={
            <input
                checked={props.ignored}
                disabled={!available}
                type="checkbox"
                className="fx-switch disabled:opacity-40"/>
        }
    />
}

function PermissionsRequests() {
    return <>
        <NativeMessagingPermission/>
    </>
}

function NativeMessagingPermission() {
    const [nativeMessagingGranted, setNativeMessagingGranted] = useState<boolean | null>(null)
    useEffect(
        () => {
            Permissions
                .isNativeMessagingPermissionGranted()
                .then(setNativeMessagingGranted)
            const subscription = Permissions
                .observeIsNativeMessagingPermissionGranted()
                .subscribe(setNativeMessagingGranted)
            return () => {
                subscription.unsubscribe()
            }
        }, []
    )

    const shouldRequestPermission = !isMobile() && nativeMessagingGranted === false
    return <>
        {shouldRequestPermission && <PermissionButton
            onClick={() => {
                Permissions.requestNativeMessagingPermission()
            }}
            title={translate("config_native_messaging_host")}
            description={translate("config_native_messaging_grant_permission")}
        />}
    </>
}

function PermissionButton(
    props: {
        title: string,
        description: string,
        onClick: () => void,
    }
) {
    return <OptionItem
        onClick={
            () => {
                props.onClick()
                window.close()
            }
        }
        left={
            <div className="flex flex-col">
            <span>
                {props.title}
            </span>
                <span className="text-xs text-warning">
                {props.description}
            </span>
            </div>
        }
        right={
            <NextIcon className="w-5 h-5 rtl:-scale-x-100"/>
        }
    />
}

function AutoCaptureSection(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <OptionItem
        onClick={
            () => props.toggle(!props.enabled)
        }
        left={
            <div>{translate("config_auto_capture_links")}</div>
        }
        right={
            <input checked={props.enabled} type="checkbox"
                   className="fx-switch"/>
        }
    />
}


export default defineExtensionEntry()
    .withType(BrowserActionEntryType)
    .withInit(async (context) => {
        applyDirection()
        const vm = new BrowserActionViewModel(context.getLatestConfig())
        const container = document.getElementById("app")!
        createRoot(container).render(
            <BrowserActionUi vm={vm}/>,
        )
    })
