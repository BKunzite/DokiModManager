import {UIKitInterface} from "./UIKit";
import InterfaceUtil from "../InterfaceUtil";
import {TranslationUtil} from "../../utils/TranslationUtil";
import AssetsManager from "../../manager/AssetsManager";
import {invoke} from "@tauri-apps/api/core";

export class UpdateAlert {
    /** @type {UIKitInterface} **/
    kitInterface = null;
    #interactListener = []

    constructor(header, text) {
	this.kitInterface = new UIKitInterface("update_alert")
	    .removeBackground()
	    .addHeader(header)
	    .unsafe_addRawParagraph(text)
	    .createButton(TranslationUtil.of("ignore"))
	    .createButton(TranslationUtil.of("update"), true)
	    .onButton(TranslationUtil.of("update"), () => {
		for (const listener of Object.values(this.#interactListener)) {
		    listener(true);
		}
		this.kitInterface.close()
	    })
	    .onButton(TranslationUtil.of("ignore"), () => {
		for (const listener of Object.values(this.#interactListener)) {
		    listener(false);
		}
		this.kitInterface.close()
	    })

	invoke("grab_focus").then(r => {})

	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND);

	InterfaceUtil.registerInterface(this.kitInterface);
    }

    listen(listener) {
	this.#interactListener.push(listener);
    }
}