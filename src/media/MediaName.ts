/** the title of a page without what isn't a part of the video's name */
export function getNameFromTitle(title: string) {
    // many sites show the number of notifications there
    return title.replace(/^\s*\(\d{1,3}\+?\)\s*/, "").replace(/\s+/g, " ").trim()
}

const GENERIC_NAMES = /^(video|videoplayback|index|master|playlist|file|movie|media|stream|source|play|get|download|output|default|\d+p?)$/i

/** many sites have only an id in the link of their files, it doesn't tell what the file is */
export function isMeaningfulName(name: string) {
    if (GENERIC_NAMES.test(name)) {
        return false
    }
    // at least one word: letters with nothing else around them. other languages are never in an id
    const words = name.split(/[\s_.\-+()\[\]]+/).filter(word => /^\p{L}{3,}$/u.test(word) && !/^[a-f]+$/i.test(word))
    // the letters of a random id have both cases, like "aBcDeF"
    return words.some(word => /^(\p{Lu}?[^\p{Lu}]+|\p{Lu}+)$/u.test(word))
}
