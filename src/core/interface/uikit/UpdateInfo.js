import {UIKitInterface} from "./UIKit";
import InterfaceUtil from "../InterfaceUtil";
import {TranslationUtil} from "../../utils/TranslationUtil";
import AssetsManager from "../../manager/AssetsManager";
import {invoke} from "@tauri-apps/api/core";

export class UpdateInfo {
    /** @type {UIKitInterface} **/
    kitInterface = null;
    #interactListener = []

    constructor(header, text) {
	this.kitInterface = new UIKitInterface("update_info")
	    .removeBackground()
	    .addHeader(header)
	    .unsafe_addRawParagraph(text)

	this.kitInterface
	    .createButton(TranslationUtil.of("close"))
	    .onButton(TranslationUtil.of("close"), () => {
		for (const listener of Object.values(this.#interactListener)) {
		    listener(false);
		}
		this.kitInterface.close()
	    })

	invoke("grab_focus").then(_ => {})

	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND);

	InterfaceUtil.registerInterface(this.kitInterface);
    }

    listen(listener) {
	this.#interactListener.push(listener);
    }
}