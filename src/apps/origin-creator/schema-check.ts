import { PROJECT } from "./projects";
import { activeCreator } from "./params";

export function checkFulkorImport() {
    if (activeCreator == "genshin") return;

    PROJECT.showSnack("This pack uses Fulkor Lib, but the Genshin Origins schema isn't loaded. Fulkor fields may be removed when files open. Pick Genshin Origins in Settings, then reload the creator without a link.", "warning");
}
