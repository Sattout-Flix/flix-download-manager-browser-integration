/** the playlist and the player of the same video can have a little difference */
export function isSameDuration(a: number | null | undefined, b: number | null | undefined) {
    if (!a || !b) {
        return false
    }
    return Math.abs(a - b) <= Math.max(1.5, a * 0.003)
}
