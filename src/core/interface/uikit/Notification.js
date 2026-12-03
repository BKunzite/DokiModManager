import {UIKitInterface} from "./UIKit";
import InterfaceUtil from "../InterfaceUtil";
import {TranslationUtil} from "../../utils/TranslationUtil";
import AssetsManager from "../../manager/AssetsManager";
import {invoke} from "@tauri-apps/api/core";

export class Notification {
    /** @type {UIKitInterface} **/
    kitInterface = null;
    #interactListener = []

    constructor(header, text, confirmation = false) {
	this.kitInterface = new UIKitInterface("notification")
	    .addHeader(header)
	    .addParagraph(text)

	if (confirmation) {
	    this.kitInterface
		.createButton(TranslationUtil.of("no"))
		.createButton(TranslationUtil.of("yes"), true)
		.onButton(TranslationUtil.of("yes"), () => {
		    for (const listener of Object.values(this.#interactListener)) {
			listener(true);
		    }
		    this.kitInterface.close()
		})
		.onButton(TranslationUtil.of("no"), () => {
		    for (const listener of Object.values(this.#interactListener)) {
			listener(false);
		    }
		    this.kitInterface.close()
		})
	} else {
	    this.kitInterface
		.createButton(TranslationUtil.of("close"))
		.onButton(TranslationUtil.of("close"), () => {
		    for (const listener of Object.values(this.#interactListener)) {
			listener(false);
		    }
		    this.kitInterface.close()
		})
	}

	invoke("grab_focus").then(r => {})

	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND);

	InterfaceUtil.registerInterface(this.kitInterface);
    }

    listen(listener) {
	this.#interactListener.push(listener);
    }
}