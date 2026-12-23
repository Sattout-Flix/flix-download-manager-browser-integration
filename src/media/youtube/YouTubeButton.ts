import browser from "webextension-polyfill";
import {getQualities, getYouTubeVideoLink, VideoQuality} from "~/media/youtube/YouTubePage";

type OnSelected = (videoLink: string, title: string, quality: VideoQuality) => void

const CHECK_INTERVAL = 500

const STYLE = `
  :host { all: initial; position: absolute; z-index: 2147483000; direction: ltr; }
  * { box-sizing: border-box; font-family: "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .bar, .list {
    background: linear-gradient(to bottom right, #1B1F2A, #0B0D12);
    border: 1px solid rgba(255, 160, 64, 0.45);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
    color: #fff;
    font-size: 13px;
  }
  .bar { display: flex; align-items: center; border-radius: 16px; overflow: hidden; width: max-content; margin-left: auto; }
  button { all: unset; box-sizing: border-box; cursor: pointer; }
  button:focus-visible { outline: 2px solid #FFA040; outline-offset: -2px; }
  .open { display: flex; align-items: center; gap: 6px; padding: 6px 4px 6px 10px; font-weight: 600; }
  .open img { width: 18px; height: 18px; }
  .close { padding: 6px 12px 6px 6px; color: #A9AFBF; }
  .open:hover, .close:hover { color: #FFA040; }
  .list { margin-top: 4px; border-radius: 12px; overflow: auto; max-height: 300px; min-width: 150px; color-scheme: dark; scrollbar-width: thin; }
  .list[hidden] { display: none; }
  .item { display: flex; width: 100%; justify-content: space-between; gap: 16px; padding: 8px 12px; }
  .item + .item { border-top: 1px solid rgba(255, 255, 255, 0.1); }
  .item:hover, .item:focus-visible { background: rgba(255, 122, 0, 0.18); }
  .type, .loading { color: #A9AFBF; font-size: 11px; text-transform: uppercase; }
  .loading { padding: 10px 12px; }
`

function createElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
    const element = document.createElement(tag)
    element.className = className
    element.textContent = text
    return element
}

/** the visible player: watch page, shorts and embeds use the same class */
function getPlayer(): HTMLElement | null {
    return Array.from(document.querySelectorAll<HTMLElement>(".html5-video-player"))
        .map(element => ({element, rect: element.getBoundingClientRect()}))
        .filter(({rect}) => rect.width > 200 && rect.height > 100 && rect.bottom > 0 && rect.top < innerHeight)
        .sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height)[0]?.element ?? null
}

function getVideoTitle() {
    // "(3) title - YouTube", the number is the notifications count
    return document.title.replace(/^\(\d+\+?\)\s*/, "").replace(/\s*-\s*YouTube( Music)?$/, "").trim() || "video"
}

/** a download button with a quality list in the corner of the YouTube player */
export function bootYouTubeButton(onSelected: OnSelected) {
    let host: HTMLElement | null = null
    let currentLink: string | null = null
    let dismissedLink: string | null = null

    function remove() {
        host?.remove()
        host = null
        currentLink = null
    }

    function create(videoLink: string): HTMLElement {
        const element = document.createElement("flix-download-button")
        const root = element.attachShadow({mode: "closed"})
        root.appendChild(createElement("style", "", STYLE))

        const bar = createElement("div", "bar")
        const open = createElement("button", "open")
        const icon = document.createElement("img")
        icon.src = browser.runtime.getURL("icons/icon-48.png")
        icon.alt = ""
        open.append(icon, browser.i18n.getMessage("youtube_download"))
        open.setAttribute("aria-expanded", "false")
        const close = createElement("button", "close", "\u2715")
        close.setAttribute("aria-label", browser.i18n.getMessage("youtube_close"))
        bar.append(open, close)

        const list = createElement("div", "list")
        list.hidden = true
        root.append(bar, list)

        function setListVisible(visible: boolean) {
            list.hidden = !visible
            open.setAttribute("aria-expanded", String(visible))
        }

        // the player pauses the video on click and has a lot of keyboard shortcuts
        for (const type of ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup", "keydown", "keyup"]) {
            element.addEventListener(type, event => event.stopPropagation())
        }
        close.addEventListener("click", () => {
            dismissedLink = videoLink
            remove()
        })
        open.addEventListener("click", async () => {
            if (!list.hidden) {
                setListVisible(false)
                return
            }
            setListVisible(true)
            if (list.childElementCount > 0) {
                return
            }
            list.append(createElement("div", "loading", browser.i18n.getMessage("youtube_loading")))
            const qualities = await getQualities(videoLink)
            list.replaceChildren(...qualities.map(quality => {
                const item = createElement("button", "item")
                item.append(quality.title, createElement("span", "type", quality.extension))
                item.addEventListener("click", () => {
                    setListVisible(false)
                    onSelected(videoLink, getVideoTitle(), quality)
                })
                return item
            }))
        })
        return element
    }

    function update() {
        const videoLink = getYouTubeVideoLink(location.href)
        const player = videoLink && videoLink !== dismissedLink ? getPlayer() : null
        if (!videoLink || !player) {
            remove()
            return
        }
        if (videoLink !== currentLink || !host) {
            remove()
            host = create(videoLink)
            currentLink = videoLink
        }
        // inside the player it's also visible in fullscreen
        if (host.parentElement !== player) {
            player.appendChild(host)
        }
        host.style.top = "12px"
        host.style.right = "12px"
    }

    update()
    // neither YouTube's navigation nor its player replacement have a reliable event
    setInterval(update, CHECK_INTERVAL)
}
