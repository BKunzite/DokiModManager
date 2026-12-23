import Hud from "../../utils/HTMLHelper";
import DOMBatch from "../../fragment/DOMBatch";
import {TranslationUtil} from "../../utils/TranslationUtil";
import InterfaceUtil from "../InterfaceUtil";
import HTMLHelper from "../../utils/HTMLHelper";

export class UIKitInterface {
    #id = ""
    /**
     * @type {HTMLDivElement}
     */
    #panel = null
    #scrollArea = null
    #textGradientBottom = null
    /**
     * @type {HTMLDivElement}
     */
    #buttons = null

    #buttonList = {}
    #buttonListeners = {}
    #pendingForRemoval = false
    #closeListeners = []
    #toggleList = {}
    #toggleListeners = {}
    #pictorials = []

    get pendingForRemoval() {
        return this.#pendingForRemoval;
    }

    constructor(id) {
        this.#id = id;
        DOMBatch.batchRender(Hud.ofId("uikit"), (frag) => {
            this.#panel = document.createElement("div");
            this.#scrollArea = document.createElement("div");
            this.#buttons = document.createElement("div");
            this.#textGradientBottom = document.createElement("div");

            this.#panel.classList.add("uikit-panel", "hide", "smooth-hide");
            this.#scrollArea.classList.add("uikit-scroll");
            this.#buttons.classList.add("uikit-buttons");
            this.#textGradientBottom.classList.add("uikit-text-gradient-bottom")

            setTimeout(() => {
                this.#panel.classList.remove("hide");
            }, 10)

            frag.appendChild(this.#panel);
            this.#panel.appendChild(this.#scrollArea);
            this.#panel.appendChild(this.#buttons);
            this.#panel.appendChild(this.#textGradientBottom);
        })
    }

    removeBackground() {
        HTMLHelper.ofId("uikit_blur").classList.add("no-display")
        return this
    }

    createDefaultButtons() {
        this.createButton(TranslationUtil.of("close"));
        return this;
    }

    addHeader(text) {
        let p = document.createElement("header");
        p.classList.add("uikit-headerwidget");
        p.textContent = text;
        this.#scrollArea.appendChild(p);
        return this;
    }

    addParagraph(text) {
        let p = document.createElement("header");
        p.classList.add("uikit-textwidget");
        p.textContent = text;
        this.#scrollArea.appendChild(p);
        return this;
    }

    unsafe_addRawParagraph(text) {
        let p = document.createElement("header");
        p.classList.add("uikit-textwidget");
        p.innerHTML = text;
        this.#scrollArea.appendChild(p);
        return this;
    }

    /**
     * @param {string} text
     * @param {boolean} enabled
     * @param {(value: Event) => void | Promise<Event>} funct
     * @return {UIKitInterface}
     */

    addToggle(text, enabled = true, funct) {
       DOMBatch.batchRender(this.#scrollArea, (frag) => {
           let bg = document.createElement("div")
           let toggle = document.createElement("input")

           toggle.type = "checkbox"
           toggle.checked = enabled
           toggle.classList.add("uikit-toggle")
           toggle.addEventListener("change", funct)

           this.#toggleList[text.toLowerCase()] = toggle
           this.#toggleListeners[text.toLowerCase()] = funct

           bg.classList.add("uikit-toggle-bg")

           let label = document.createElement("label")
           label.classList.add("uikit-toggle-label")
           label.textContent = text

           bg.appendChild(label)
           bg.appendChild(toggle)
           frag.appendChild(bg)
       })
        return this;
    }


    /**
     * @param {string} description
     * @param {string} text
     * @param {(value: Event) => void | Promise<Event>} funct
     * @return {UIKitInterface}
     */

    addButton(description, text, funct) {
        DOMBatch.batchRender(this.#scrollArea, (frag) => {
            let bg = document.createElement("div")
            let toggle = document.createElement("div")

            toggle.classList.add("uikit-ui-button")
            toggle.textContent = text
            toggle.addEventListener("mousedown", funct)

            this.#toggleList[text.toLowerCase()] = toggle
            this.#toggleListeners[text.toLowerCase()] = funct

            bg.classList.add("uikit-toggle-bg")

            let label = document.createElement("label")
            label.classList.add("uikit-toggle-label")
            label.textContent = description

            bg.appendChild(label)
            bg.appendChild(toggle)
            frag.appendChild(bg)
        })
        return this;
    }

    /**
     * @param {(value: UIKitFlex) => void | Promise<UIKitFlex>} func
     * @return {UIKitInterface}
     */

    addFlexBox(func) {
        DOMBatch.batchRender(this.#scrollArea, (frag) => {
            let uiKitFlex = new UIKitFlex(this.#scrollArea)
            this.#pictorials.push(uiKitFlex)
            func.call(self, uiKitFlex)
        })
        return this;
    }

    /**
     * Add Listener to Close Event
     * @param {() => {}} listener
     */

    onClose(listener) {
        this.#closeListeners.push(listener);
        return this;
    }

    /**
     * Create Button (elementId = text)
     * @param {string} text
     * @param isHighlight
     * @returns UIKitInterface
     */

    createButton(text, isHighlight = false) {
        let button = document.createElement("button");
        button.classList.add("uikit-button");

        if (isHighlight) {
            button.classList.add("uikit-makeup-button-highlight");
        }

        button.textContent = text;
        this.#buttons.appendChild(button);
        this.#buttonList[text.toLowerCase()] = button;
        return this;
    }

    /**
     * Listen to Button Click
     * @param {String} id
     * @param {() => {}} event
     * @returns UIKitInterface
     */

    onButton(id, event) {
        id = id.toLowerCase()
        let button = this.#buttonList[id];
        this.#buttonListeners[id] = button;
        button.addEventListener("click", event);
        return this;
    }

    close() {
        if (this.#pendingForRemoval) return;

        for (const listener of this.#closeListeners) {
            try {
                listener();
            } catch (e) {
                console.error("Error in UIKit Close Listener: ", e);
            };
        }

        this.#pendingForRemoval = true;

        for (const id in this.#buttonListeners) {
            this.#buttonList[id].removeEventListener("click", this.#buttonListeners[id]);
        }

        for (const id in this.#toggleListeners) {
            this.#toggleList[id].removeEventListener("click", this.#toggleListeners[id]);
        }

        this.#panel.classList.add("hide");

        InterfaceUtil.unregisterInterface(this)

        setTimeout(() => {
            HTMLHelper.ofId("uikit_blur").classList.remove("no-display")
            this.#buttons.remove()
            this.#textGradientBottom.remove()
            this.#scrollArea.remove()
            this.#panel.remove();
        }, 1000)
    }

    get id() {
        return this.#id;
    }
}

class UIKitFlex {
    /**
     * @type {HTMLDivElement}
     */
    #flexBox = null
    #imageListener = {}
    constructor(frag) {
        this.#flexBox = document.createElement("div")
        this.#flexBox.classList.add("uikit-flex")

        frag.appendChild(this.#flexBox)
    }

    addPictorialButton(name, bg, onclick, onreset) {
        const image = document.createElement("div")
        const resetButton = document.createElement("button")

        resetButton.classList.add("uikit-flex-pictorial-reset")
        resetButton.textContent = "Reset"

        image.classList.add("uikit-flex-pictorial-bg")
        image.classList.add(bg)
        image.textContent = name

        image.appendChild(resetButton)

        this.#imageListener[image] = onclick
        image.addEventListener("click", onclick)

        this.#imageListener[resetButton] = onreset
        resetButton.addEventListener("click", onreset)

        this.#flexBox.appendChild(image)
        return this
    }
}