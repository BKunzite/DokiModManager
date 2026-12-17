import Christmas from "./Seasons/Christmas";
import programData from "../utils/ConfigDataHelper";

class SeasonsManager {
    SEASON = {
        "NONE": 0x90,
        "CHRISTMAS": 0x91,
    };

    async init(season = this.SEASON.NONE) {
        switch (season) {
            case this.SEASON.CHRISTMAS:
                console.log("Christmas Loading")
                await Christmas.init();
                break;
            default:
                console.log("No season!")
                break;
        }
    }

    unfocus(season = this.SEASON.NONE) {
        switch (season) {
            case this.SEASON.CHRISTMAS:
                Christmas.unfocus();
                break;
        }
    }

    focus(season = this.SEASON.NONE) {
        if (programData.getOr("seasons", true) === false) return;
        switch (season) {
            case this.SEASON.CHRISTMAS:
                Christmas.focus();
                break;
        }
    }
}

export default new SeasonsManager();
