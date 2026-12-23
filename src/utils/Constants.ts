// set by the build, see vite.config.ts
const repository = `https://github.com/${process.env.FLIX_REPOSITORY}`
export default {
    packageName: "com.flixdownloadmanager",
    defaultPort: 15251,
    website: repository,
    downloadAppUrl: `${repository}/releases/latest`,
    repository: repository,
    authHeaderName: "X-Api-Key"
}
