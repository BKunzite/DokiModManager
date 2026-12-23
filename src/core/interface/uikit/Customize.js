import {UIKitInterface} from "./UIKit";
import InterfaceUtil from "../InterfaceUtil";
import {TranslationUtil} from "../../utils/TranslationUtil";
import AssetsManager from "../../manager/AssetsManager";
import {invoke} from "@tauri-apps/api/core";

export class Customize {
    /** @type {UIKitInterface} **/
    kitInterface = null;
    #interactListener = []
	/**
	 * @type CustomizeListener
	 */
	#customizeListener

	/**
	 *
	 * @param {string} header
	 * @param {CustomizeListener} customizeListener
	 */
    constructor(header, customizeListener) {
		this.#customizeListener = customizeListener
		const closeAll = () => {
			for (const listener of Object.values(this.#interactListener)) {
				listener(false);
			}
			this.kitInterface.close()
		}
	this.kitInterface = new UIKitInterface("customize")
	    .addHeader(header)
		.addFlexBox((flexBox) =>
			{
			flexBox
				.addPictorialButton("Background", "background-house", () => {
					customizeListener.onBackground()
					closeAll()
				}, e => {
					e.stopPropagation()
					customizeListener.onResetBackground()
				})
				.addPictorialButton("Cover", "background-cover", () => {
					customizeListener.onCover()
					closeAll()
				}, e => {
					e.stopPropagation()
					customizeListener.onResetCover()
				})
				.addPictorialButton("Music", "background-music", () => {
					customizeListener.onMusic()
					closeAll()
				}, e => {
					e.stopPropagation()
					customizeListener.onResetMusic()
				})
			}
		)
		this.kitInterface
			.createButton(TranslationUtil.of("close"))
			.onButton(TranslationUtil.of("close"), closeAll)

	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND);

	InterfaceUtil.registerInterface(this.kitInterface);
    }

	close() {
		for (const listener of Object.values(this.#interactListener)) {
			listener(false);
		}
		this.kitInterface.close()
	}

    listen(listener) {
	this.#interactListener.push(listener);
    }
}

export class CustomizeListener {
	onBackground = () => {}
	onCover = () => {}
	onMusic = () => {}

	onResetBackground = () => {}
	onResetCover = () => {}
	onResetMusic = () => {}
}