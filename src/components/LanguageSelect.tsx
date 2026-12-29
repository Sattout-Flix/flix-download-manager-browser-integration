import * as Configs from "~/configs/Config";
import {Config} from "~/configs/Config";
import {translate} from "~/utils/I18n";

/** saves the language and reloads the page to show it */
export function LanguageSelect() {
    return <select
        aria-label={translate("config_language")}
        className="rounded-lg border border-white/[0.15] bg-[#20222C] px-2 py-1 text-xs font-semibold"
        value={Configs.getLatestConfig().language}
        onChange={async event => {
            await Configs.setConfigItem("language", event.target.value as Config["language"])
            location.reload()
        }}>
        <option value="auto">{translate("config_language_auto")}</option>
        <option value="ar">العربية</option>
        <option value="en">English</option>
    </select>
}
