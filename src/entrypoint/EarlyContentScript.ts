import {keepButtonEventsFromPage} from "~/media/button/ButtonEvents";
import {receiveVideoAreas} from "~/media/button/VideoAreaReceiver";

// runs before the scripts of the page. the build only keeps it so early if it shares no code with the other
// entrypoints, so it can only import their types
keepButtonEventsFromPage()
receiveVideoAreas()
