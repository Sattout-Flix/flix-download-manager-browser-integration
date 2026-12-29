import {translate} from "~/utils/I18n";
import React, {useEffect, useRef, useState} from "react";
import browser from "webextension-polyfill";
import {sendMessage} from "webext-bridge/popup";
import {DefinedCommands} from "~/message/Commands";
import type {ActiveDownload} from "~/interfaces/ActiveDownload";

type Row = ActiveDownload & { speed: number | null }

const MAX_ROWS = 3

function formatSize(bytes: number) {
    const units = ["B", "KB", "MB", "GB", "TB"]
    let unit = 0
    while (bytes >= 1024 && unit < units.length - 1) {
        bytes /= 1024
        unit++
    }
    return `${bytes.toFixed(unit < 2 ? 0 : 1)} ${units[unit]}`
}

/** asks the app every second while the popup is open */
function useDownloads(): Row[] {
    const [rows, setRows] = useState<Row[]>([])
    const previous = useRef(new Map<number, { downloaded: number, time: number }>())
    useEffect(() => {
        let timer: number | undefined
        let closed = false

        async function refresh() {
            const downloads = await sendMessage(DefinedCommands.LIST_DOWNLOADS, undefined, "background")
                .catch(() => null)
            if (closed) {
                return
            }
            const time = Date.now()
            setRows((downloads ?? []).map(download => {
                const last = previous.current.get(download.id)
                const speed = last && download.downloaded >= last.downloaded
                    ? (download.downloaded - last.downloaded) * 1000 / (time - last.time)
                    : null
                return {...download, speed}
            }))
            previous.current = new Map((downloads ?? []).map(d => [d.id, {downloaded: d.downloaded, time}]))
            timer = window.setTimeout(refresh, 1000)
        }

        refresh()
        return () => {
            closed = true
            window.clearTimeout(timer)
        }
    }, [])
    return rows
}

export function ActiveDownloads() {
    const rows = useDownloads()
    if (rows.length === 0) {
        return null
    }
    return <div className="fx-card divide-y divide-white/5">
        {rows.slice(0, MAX_ROWS).map(row => <DownloadRow key={row.id} row={row}/>)}
        {rows.length > MAX_ROWS && <div className="px-4 py-2 text-xs text-muted">
            {translate("downloads_more", [String(rows.length - MAX_ROWS)])}
        </div>}
    </div>
}

function DownloadRow({row}: { row: Row }) {
    const details = row.waiting
        ? translate("downloads_waiting")
        : [
            row.size > 0 ? `${formatSize(row.downloaded)} / ${formatSize(row.size)}` : formatSize(row.downloaded),
            row.speed !== null ? `${formatSize(row.speed)}/s` : null,
        ].filter(Boolean).join(" · ")
    return <div className="px-4 py-2.5 space-y-1.5">
        <div className="flex items-center gap-2">
            <span dir="auto" className="min-w-0 flex-1 truncate font-semibold">{row.name}</span>
            {row.percent !== null && <span className="text-xs font-bold text-secondary">{row.percent}%</span>}
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="fx-progress h-full rounded-full" style={{width: `${row.percent ?? 0}%`}}/>
        </div>
        <div dir="auto" className="text-xs text-muted">{details}</div>
    </div>
}
