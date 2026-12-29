// set by the build, see vite.config.ts
const repository = `https://github.com/${process.env.FLIX_REPOSITORY}`
// the page of the app, served by GitHub Pages from its repository
const [owner, name] = `${process.env.FLIX_REPOSITORY}`.split("/")
const website = `https://${owner.toLowerCase()}.github.io/${name}/`
export default {
    packageName: "com.flixdownloadmanager",
    defaultPort: 15251,
    website: website,
    downloadAppUrl: `${repository}/releases/latest`,
    repository: repository,
    authHeaderName: "X-Api-Key"
}
