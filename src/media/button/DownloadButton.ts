import browser from "webextension-polyfill";

export type DownloadButtonItem = {
    /** shown as a tag before the title, for example "1080p" */
    quality?: string,
    title?: string,
    /** shown after the title */
    type?: string,
    /** shown below the title */
    details?: string,
    onClick: () => void,
}

const HD_HEIGHT = 720

const STYLE = `
  :host {
    all: initial; position: absolute; z-index: 2147483647; direction: ltr;
    /* the page is clickable next to the bar when the list is wider */
    pointer-events: none;
  }
  * { box-sizing: border-box; font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .bar, .list {
    background: linear-gradient(to bottom right, #1B1F2A, #0B0D12);
    border: 1px solid rgba(255, 160, 64, 0.45);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
    color: #fff;
    font-size: 13px;
    pointer-events: auto;
  }
  .bar { display: flex; align-items: center; border-radius: 16px; overflow: hidden; width: max-content; margin-left: auto; }
  button { all: unset; box-sizing: border-box; cursor: pointer; }
  button:focus-visible { outline: 2px solid #FFA040; outline-offset: -2px; }
  .open { display: flex; align-items: center; gap: 6px; padding: 6px 4px 6px 10px; font-weight: 600; }
  .open img { width: 18px; height: 18px; }
  .close { padding: 6px 12px 6px 6px; color: #A9AFBF; }
  .open:hover, .close:hover { background: rgba(255, 122, 0, 0.18); }
  .close:hover { color: #fff; }
  .list { margin-top: 4px; border-radius: 12px; overflow: auto; max-height: 300px; min-width: 150px; max-width: 380px; color-scheme: dark; scrollbar-width: thin; }
  .list[hidden] { display: none; }
  .item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 12px; }
  .item + .item { border-top: 1px solid rgba(255, 255, 255, 0.1); }
  .item:hover, .item:focus-visible { background: rgba(255, 122, 0, 0.18); }
  .quality {
    flex: none; min-width: 48px; padding: 2px 6px; border-radius: 6px; text-align: center;
    background: rgba(255, 255, 255, 0.16); color: #fff; font-size: 11px; font-weight: 700;
  }
  .quality.hd { background: #FF8A1F; color: #14161D; }
  .text { flex: 1; min-width: 0; }
  .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  .type, .details, .loading { color: #A9AFBF; font-size: 11px; }
  .type { text-transform: uppercase; }
  .details { margin-top: 2px; }
  .loading { padding: 10px 12px; }
`

function createElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
    const element = document.createElement(tag)
    element.className = className
    element.textContent = text
    return element
}

/** a download button for the corner of a video, with a list that is opened by a click */
export class DownloadButton {
    readonly element = document.createElement("flix-download-button")
    private readonly root = this.element.attachShadow({mode: "closed"})
    private readonly openButton = createElement("button", "open")
    private readonly label = createElement("span", "", browser.i18n.getMessage("video_download"))
    private readonly list = createElement("div", "list")
    private readonly actions = new WeakMap<Element, () => void>()

    constructor(callbacks: {
        onOpened?: () => void,
        onClosed: () => void,
    }) {
        const icon = document.createElement("img")
        icon.src = browser.runtime.getURL("icons/icon-48.png")
        icon.alt = ""
        this.openButton.append(icon, this.label)
        this.openButton.setAttribute("aria-expanded", "false")
        const close = createElement("button", "close", "\u2715")
        close.setAttribute("aria-label", browser.i18n.getMessage("video_close"))
        const bar = createElement("div", "bar")
        bar.append(this.openButton, close)
        this.list.hidden = true
        this.root.append(createElement("style", "", STYLE), bar, this.list)

        this.actions.set(close, callbacks.onClosed)
        this.actions.set(this.openButton, () => {
            this.setListVisible(this.list.hidden)
            if (!this.list.hidden) {
                callbacks.onOpened?.()
            }
        })
        // the page doesn't see these events, @see keepButtonEventsFromPage
        globalThis.flixDownloadButtons?.set(this.element, event => this.onEvent(event))
    }

    private onEvent(event: Event) {
        if (!(event instanceof MouseEvent) || event.type !== "click") {
            return
        }
        // a click by the keyboard has no position
        const target = event.detail === 0
            ? this.root.activeElement
            : this.root.elementFromPoint(event.clientX, event.clientY)
        const button = target?.closest("button")
        if (button) {
            this.actions.get(button)?.()
        }
    }

    get isEmpty() {
        return this.list.childElementCount === 0
    }

    setCount(count: number) {
        const label = browser.i18n.getMessage("video_download")
        this.label.textContent = count > 1 ? `${label} (${count})` : label
    }

    setListVisible(visible: boolean) {
        this.list.hidden = !visible
        this.openButton.setAttribute("aria-expanded", String(visible))
    }

    setListMaxHeight(height: number) {
        this.list.style.maxHeight = `${height}px`
    }

    showLoading() {
        this.list.replaceChildren(createElement("div", "loading", browser.i18n.getMessage("video_loading")))
    }

    showItems(items: DownloadButtonItem[]) {
        this.list.replaceChildren(...items.map(item => {
            const button = createElement("button", "item")
            if (item.quality) {
                const isHd = parseInt(item.quality) >= HD_HEIGHT
                button.append(createElement("span", isHd ? "quality hd" : "quality", item.quality))
            }
            const text = createElement("div", "text")
            if (item.title) {
                const title = createElement("div", "title", item.title)
                title.dir = "auto"
                title.title = item.title
                text.append(title)
            }
            if (item.details) {
                text.append(createElement("div", "details", item.details))
            }
            button.append(text)
            if (item.type) {
                button.append(createElement("span", "type", item.type))
            }
            this.actions.set(button, () => {
                this.setListVisible(false)
                item.onClick()
            })
            return button
        }))
    }

    remove() {
        globalThis.flixDownloadButtons?.delete(this.element)
        this.element.remove()
    }
}
