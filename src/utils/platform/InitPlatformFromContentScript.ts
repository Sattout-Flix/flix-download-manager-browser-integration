import {Runtime} from "webextension-polyfill";
import {sendMessage} from "webext-bridge/content-script";
import {PlatformInfoProvider} from "~/utils/platform/PlatformInfoProvider";


export default {
    async getPlatformInfo(): Promise<Runtime.PlatformInfo> {
        // the background registers its handlers after its own boot,
        // so when the browser has just started it, the first messages may fail
        for (let retries = 20; ; retries--) {
            try {
                return await sendMessage("get_platform", undefined, "background")
            } catch (e) {
                if (retries === 0) throw e
                await new Promise(resolve => setTimeout(resolve, 250))
            }
        }
    }
} satisfies PlatformInfoProvider
