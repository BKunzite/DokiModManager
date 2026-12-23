"use strict";
//// Vue

import {createApp} from "vue";

//// Tauri
import {invoke} from '@tauri-apps/api/core';
import {listen} from "@tauri-apps/api/event";
import {open} from '@tauri-apps/plugin-dialog';
import {openUrl} from "@tauri-apps/plugin-opener";
import {
    create,
    mkdir,
    readDir,
    readFile,
    readTextFile,
    remove,
    watch,
    writeFile,
    writeTextFile
} from '@tauri-apps/plugin-fs';
import {isDir, isExist, metadata} from "tauri-plugin-fs-pro-api";

//// Internal Pages
import App from "./App.vue";
import Desktop from "./Desktop.vue";

//// Utils
// ----- INTERNAL ------- //
import {
    coverIdToShortMap,
    covers,
    deref,
    getImage,
    lazyDeref,
    preloadCovers,
    preloadImageObject,
    regexImageName,
    shortToCoverIdMap
} from "./core/utils/ImageUtils";
import {Notification} from "./core/interface/uikit/Notification";
import {CLIENT_VERSION, getLatest, shouldUpdate} from "./core/VersionHandler";
import {TRANSLATION_ELEMENT_MAP, TRANSLATION_TABLE, TranslationUtil} from "./core/utils/TranslationUtil"
import {
    addLauncher,
    clearLaunchers,
    deleteLauncher,
    flagModLaunched,
    getIsLaunchedFlag,
    getLauncher,
    getLaunchers,
    LauncherAbstract,
    removeLauncher,
    removeModLaunchedFlag,
    updateModCount
} from "./core/Launchers"
import {openWebview} from "./core/utils/WebviewWindowUtil";
import {
    formatModName,
    formattedHtmlEscape,
    getFormattedDate,
    getTextWidth,
    htmlEscape,
    linkify,
    STRINGS
} from "./core/utils/TextUtil";
import {
    AUTHOR_INPUT_SIZE,
    CLIENT_START,
    CLIENT_THEME_ENUM,
    CLIENT_THEMES,
    CURRENT,
    DDLC_FOLDER_NAME,
    PROGRAM_DISCORD,
    PROGRAM_NAME,
    WARN_GENERIC_DATA_PATHS
} from "./core/Constants";
import OSUtil, {getOSType, getWorkingChildModName, INVALID_MAC_BINARIES, OS} from "./core/utils/OSUtil";
import {pathSeparator, supportedModPackage, terminatePath, validateName} from "./core/utils/FileSystem";
import Logger from "./core/utils/Logger";
import DownloadsManager from "./core/download/DownloadsManager"
import PreventDefaults from "./core/utils/PreventDefaults";
import Hud from "./core/utils/HTMLHelper";
import Units from "./core/utils/Units";
import SeasonsManager from "./core/seasonal/SeasonsManager";
import ProgramDataUtil from "./core/utils/ConfigDataHelper";
import AssetsManager from "./core/manager/AssetsManager";
import DOMBatch from "./core/fragment/DOMBatch";
import {getCurrentWindow} from "@tauri-apps/api/window";
import Optional from "./core/utils/Optional";
import WaitInterval from "./core/utils/WaitInterval";

// ----- EXTERNAL ------- //
import {Base64} from 'js-base64';
import {Fzf} from 'fzf';
import {OptionsPanel} from "./core/interface/uikit/Options";
import TestSuite from "./core/manager/TestSuite";
import SORT_TYPE from "./core/enum/SORT_TYPE";
import {UpdateAlert} from "./core/interface/uikit/UpdateAlert";
import {UpdateInfo} from "./core/interface/uikit/UpdateInfo";
import {Customize, CustomizeListener} from "./core/interface/uikit/Customize";

//// Profile Data

let currentGameDataPath = STRINGS.EMPTY;
let renameProfileTarget = STRINGS.EMPTY;
let selectedProfileName = STRINGS.EMPTY;
let originalProfile = STRINGS.EMPTY;
let currentProfile = STRINGS.EMPTY;
let profilePath = STRINGS.EMPTY;
let selectedProfileButton = null;
let concurrentProfileData = {};
let currentProfileData = {};

//// Tutorial

let isTutorialComplete = false;
let tutorialPointer = null
let tutorialStep = 0;

//// Config Variables

let currentBackgroundMaxOffset = 0;
let currentBackgroundOffset = 0;
let currentSavePath = STRINGS.EMPTY;
let currentUserName = STRINGS.EMPTY;

//// Misc

let currentEntry = STRINGS.EMPTY
let currentBackgroundCover = 0
let mouseCoverAvailable = false;
let alertPath = undefined
let loadingStage2 = false;
let observerAwait = false;
let pinDragging = false;
let lastInputLength = 0
let totalPlayTime = 0;
let pinDragStart = 0;
let previous_app = null
let ddlcSelected = false
let activeSortingMethod = SORT_TYPE.Alphabetical
let selectedPath;
let localPath;
let observer;
let coverModifiesBackground = false
let currentBackgroundId = -1;

function resetModOrder() {
    for (const index in getLaunchers()) {
	const element = getLauncher(index).getFunctions();
	element.item.classList.remove("hide2");
	element.resetOrder()
    }
}

/**
 * Initialize Translations
 *
 * @param {string} lang - Language to load (ex. "en" - english, "fr" - French)
 * @param {boolean} first - First load attempt?
 */

function loadTranslation(lang, first) {
    if (TRANSLATION_TABLE[lang] === undefined) lang = "en";
    if (TranslationUtil.getLanguage() !== lang) {
	Logger.sendEvent('language', {
	    name: lang
	}).then(_ => {
	})
    }

    TranslationUtil.setLanguage(lang);

    if (!isTutorialComplete) {
	Hud.ofId("tutorial-title").textContent = tutorialStep === 0 ? TranslationUtil.of("tutorial-text") : TranslationUtil.sub("tutorial").of(tutorialStep).title;
	Hud.ofId("tutorial-context").textContent = tutorialStep === 0 ? TranslationUtil.of("tutorial-context") : TranslationUtil.sub("tutorial").of(tutorialStep).context;
	if (tutorialPointer == null) {
	    if (tutorialStep === 8) {
		Hud.ofId("tutorial-no").textContent = TranslationUtil.of("end")
	    } else {
		Hud.ofId("tutorial").textContent = TranslationUtil.of("next")
		Hud.ofId("tutorial-no").textContent = TranslationUtil.of("cancel")
	    }
	} else {
	    Hud.ofId("tutorial").textContent = TranslationUtil.of("yes")
	    Hud.ofId("tutorial-no").textContent = TranslationUtil.of("no")
	}
    }

    for (let i = 0; i < TRANSLATION_ELEMENT_MAP.length; i++) {
	const element = Hud.ofId(TRANSLATION_ELEMENT_MAP[i].id);
	if (element) {
	    element[TRANSLATION_ELEMENT_MAP[i]["type"]] = TranslationUtil.of(TRANSLATION_ELEMENT_MAP[i].key);
	}
    }

    getImage("Flags/" + TranslationUtil.sub("metadata").of("flag")).then(url => {
	Hud.ofId("language-flag").src = url
    });
    Hud.ofId("language-text").textContent = TranslationUtil.sub("metadata").of("name");

    if (STRINGS.isEmpty(currentEntry)) {
	if (!first) {
	    gotoHomePage()
	}
    } else {
	getLauncher(currentEntry).getFunctions().leftClick().then(_ => {
	});
    }
}

/**
 * Syncs covers with images stored.
 * @returns {Promise<void>}
 */

async function syncCovers() {
    const imageLocation = terminatePath("\\store\\images")

    covers.reset().add(
	"DefaultCovers/house.webp",
	"DefaultCovers/wallpapers.png",
	"DefaultCovers/natsuki.jpg",
	"DefaultCovers/yuri.jpg",
	"DefaultCovers/sayori.jpg",
	"DefaultCovers/monika.png"
    )

    preloadCovers.reset()
    let imagesToPrepare = []
    const pathPrefix = localPath + imageLocation;
    const pathOptional = await Optional.readDir(pathPrefix)

    for (const cover of covers.asList()) {
	imagesToPrepare.push(
	    new Promise(async (resolve) => {
		const coverInd = covers.indexOf(cover)
		coverIdToShortMap.set(coverInd, cover)
		shortToCoverIdMap.set(cover, coverInd)
		const img = await preloadImageObject(cover)
		preloadCovers.set(cover, img, cover)
		resolve()
	    })
	)

    }

    if (pathOptional.isSome()) {
	for (const image of await pathOptional.getResult()) {
	    imagesToPrepare.push(
		new Promise(async (resolve) => {
		    if (regexImageName(image.name)) {
			const path = localPath + imageLocation + pathSeparator + image.name;
			covers.add(path)
			const ind = covers.indexOf(path)
			coverIdToShortMap.set(ind, image.name)
			shortToCoverIdMap.set(image.name, ind)
			const img = await preloadImageObject(path)
			preloadCovers.set(path, img, image.name)
		    }
		    resolve()
		})
	    )
	}
    }

    await Promise.all(imagesToPrepare);
}

function onWindowFocusChanged(focus) {
    if (ProgramDataUtil.getOr("performant", false)) {
	focus = false
    }

    if (focus) {
	for (const child of document.querySelectorAll(".play, .favorite")) {
	    child.classList.remove("pause-for-unfocused")
	}
	document.getElementById("play").classList.remove("pause-for-unfocused")
    } else {
	for (const child of document.querySelectorAll(".play, .favorite")) {
	    child.classList.add("pause-for-unfocused")
	}
	document.getElementById("play").classList.add("pause-for-unfocused")
    }
}

/**
 * Loads local config which includes background cover id
 * and the total amount of time you have played mods
 * @param path Path To Config File
 */

async function loadConfig(path) {
    const configPath = path + pathSeparator + "client-config.json";
    const hasConfig = await isExist(configPath)
    const hostname = await invoke("get_host_name", {})
    let configData = ProgramDataUtil
	.set("user_name", hostname)
	.withPath(configPath)

    Logger.log("Local Path: " + path)

    localPath = path;

    // Detects Config

    if (!hasConfig) {
	await create(configPath)
	const contents = configData.getJSON()
	await writeTextFile(configPath, contents);
    } else {
	try {
	    configData.setJSON(await readTextFile(configPath))
	} catch (e) {
	    console.error("Failed to parse config file: " + e);

	    let notification = new UpdateInfo("Critical Error | Cannot Load Config",
		formattedHtmlEscape("File: " + configPath + "\n\n" + e + "\n\nData:\n" + (await readTextFile(configPath)).split("\n").map((line, index) => index + "|  " + line).join("\n"))
	    );

	    let response = await new Promise(resolve => notification.listen(r => resolve(r)));

	    if (response) {
		await invoke("open_path", {
		    path: configPath
		})
	    }

	    exitProgram();
	    await new Promise(resolve => setTimeout(resolve, 1000));
	}
    }

    configData
	.default("theme", "NATSUKI")
	.default("coverId", "DefaultCovers/house.webp")
	.default("totalTime", 0)
	.default("tutorial", false)
	.default("version", "0.0.0-release")
	.default("language", STRINGS.EMPTY)
	.default("bg_offset", 0)
	.default("user_name", hostname)
	.default("sound", true)
	.default("seasons", false)
	.default("performant", false)
	.default("extendedFolderCache", [])
	.post()

    Logger.log("Cover Id: " + configData.get("coverId"))

    totalPlayTime = configData.get("totalTime");
    currentBackgroundCover = configData.get("coverId");
    isTutorialComplete = configData.get("tutorial");
    currentBackgroundOffset = configData.get("bg_offset");
    currentUserName = configData.get("user_name");
    ProgramDataUtil.extendedFolderCache = new Set(configData.get("extendedFolderCache"))

    await SeasonsManager.init(
	ProgramDataUtil.getOr("seasons", false) ? CURRENT.SEASON : SeasonsManager.SEASON.NONE
    )

    onWindowFocusChanged(true)

    TranslationUtil.setLanguage(configData.get("language"));

    if (isTutorialComplete) {
	Hud.ofId("warn").remove()
    }
}

/**
 * Removes all cover images, then creates all new cover images with
 * their respective aspect ratio.
 *
 * @param {boolean} isLoading Scroll To The Left
 * @returns {Promise<void>}
 */

async function updateCoverImages(isLoading = false) {
    if (!isLoading) await syncCovers()
    const images = Hud.ofId("images")

    if (!isLoading) {
	for (const child of document.querySelectorAll(".image-picker-cover")) {
	    child.remove()
	}
    }

    DOMBatch.batchRender("image-picker-bg", (frag) => {
	for (const cover in preloadCovers.asList()) {
	    let coverImage = preloadCovers.get(cover)
	    let x = 1;
	    let y = 1;
	    let aspect = coverImage.naturalWidth / coverImage.naturalHeight;

	    const div = document.createElement("div");
	    const img = coverImage.cloneNode(true);

	    div.classList.add("image-picker-cover");
	    img.alt = covers.indexOf(cover) + " | " + cover
	    img.loading = "lazy";
	    img.decoding = "async";

	    if (aspect > 1.6) {
		x = 2;
		img.classList.add("image-picker-cover-img");
	    } else if (aspect > 1.2) {
		x = 2;
		y = 2;
		img.classList.add("image-picker-cover-img-vertical");
	    } else if (aspect < 0.9) {
		y = 2;
		img.classList.add("image-picker-cover-img-vertical");
	    } else {
		if (aspect > 1) {
		    img.classList.add("image-picker-cover-img-vertical");
		} else {
		    img.classList.add("image-picker-cover-img");
		}
	    }

	    img.addEventListener("mouseup", async (e) => {
		if (currentEntry !== STRINGS.EMPTY && e.button === 0) {
		    await getLauncher(currentEntry).getFunctions().setCover(covers.indexOf(cover));
		} else if (e.button === 0) {
		    currentBackgroundCover = preloadCovers.convertToShort(cover);
		    await setBackgroundCoverCombo(currentBackgroundCover)
			await saveConfig()
		}
			coverModifiesBackground = false
		AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
		Hud.hide("profile-blur")
		Hud.ofId("image-picker-bg").classList.remove("image-picker-visible");
	    })

	    div.classList.add("image-" + x + "x" + y);
	    div.appendChild(img);
	    frag.appendChild(div);
	}
    })

    if (!isLoading) {
	for (const cover of document.querySelectorAll(".covers-cover")) {
	    cover.remove()
	}
    }

    DOMBatch.batchRender(images, (image_fragment) => {
	for (let i = covers.length() - 1; i >= 0; i--) {
	    const coverBackground = document.createElement("div");
	    const coverImage = preloadCovers.ofCover(i).cloneNode(true);

	    coverImage.classList.add("covers-image");

	    coverBackground.classList.add("covers-cover");

	    coverImage.addEventListener("mouseup", async () => {
		currentBackgroundCover = coverIdToShortMap.get(i);
			await setBackgroundCoverCombo(currentBackgroundCover)
			await saveConfig()
	    })

	    if (i > 5) {
		const coverText = document.createElement("button");
		coverText.classList.add("covers-text");
		coverText.innerHTML = "&#60450;"

		coverText.addEventListener("mouseup", async() => {
		    await remove(covers.get(i));
		    covers.splice(i, 1);
		    setTimeout(async () => {
			let scroll = images.scrollLeft;
			await updateCoverImages()
			await setBackgroundCoverCombo(currentBackgroundCover);
				await saveConfig()
				images.scrollTo({
					left: scroll,
					top: 0,
					behavior: "instant"
				})
		    }, 100)
		})
		coverBackground.appendChild(coverText);
	    }

	    coverBackground.appendChild(coverImage);
	    image_fragment.appendChild(coverBackground);
	}
    })

    if (isLoading) {
	setTimeout(() => {
	    images.scrollTo({
		left: -images.scrollWidth,
		top: 0,
		behavior: "instant"
	    })
	}, 0)
    }
}

/**
 * Saves Current Config (./client-config.json)
 * @returns {Promise<void>}
 */

async function saveConfig() {
    await ProgramDataUtil.map({
	coverId: currentBackgroundCover,
	totalTime: totalPlayTime,
	version: CLIENT_VERSION,
	tutorial: isTutorialComplete,
	language: TranslationUtil.getLanguage(),
	bg_offset: currentBackgroundOffset,
	user_name: currentUserName,
	extendedFolderCache: [...ProgramDataUtil.extendedFolderCache]
    }).save()
}

/**
 * Imports A Mod Async
 * @param {String} [path] Location Of The Mod
 * @returns {Promise<void>}
 */

async function importMod(path) {
    let selectedPath = path
    if (selectedPath === undefined) {
	selectedPath = await open({
	    directory: false,
	    multiple: false,
	    filters: [{
		name: 'Zip',
		extensions: ['zip', 'rar']
	    }],
	    title: 'Select Your Mod\'s Zip File'
	});
	if (selectedPath == null) {
	    Logger.warn("No path was selected when trying to import mod")
	    return
	}
	await Logger.sendEvent("manual_download", {
	    name: selectedPath.split(pathSeparator).pop()
	})
	DownloadsManager.startDownload(selectedPath, selectedPath)
	Hud.show("downloads-list")
    }
    if (selectedPath != null) {
	if (supportedModPackage(selectedPath)) {
	    try {
		await invoke("import_mod", {
		    path: selectedPath
		})
	    } catch (e) {
		await sendAlertAsync("Failed to import mod!\nDeleting Temp Data\n\nReason:\n" + e)
		DownloadsManager.complete(selectedPath)
	    }
	} else {
	    Hud.hide("loader")
	    Hud.show("main")
	    alertPath = undefined;
	    showContainers(true)
	    Hud.hide("alert")

	    await sendAlertAsync("Unsupported Format! {Supported: .zip, .rar, .rpa}")
	}
    }
}

/**
 * Sets The Current Cover/Background
 * @param {number | string} id Force background change
 * @returns {Promise<void>}
 */

async function setBackgroundCoverCombo(id) {
	if (!isNaN(id)) {
		if (id > covers.length() - 1) {
			id = 0;
		} else if (id < 0) {
			id = 0;
		}
	}

	let image = isNaN(id) ? preloadCovers.getOfShort(id).src : preloadCovers.ofCover(id).src
	if (image === undefined) {
		image = await getImage(id)
	}

	Hud.ofId("cove").style.backgroundImage = 'url("' + image + '")';

	if (id === currentBackgroundId) return

	currentBackgroundId = id
	const fadeBG = Hud.ofId("bg").cloneNode(false)
	Hud.ofId("bg").style.backgroundImage = 'url("' + image + '")';
	const img = new Image();
	fadeBG.classList.add("smooth-hide")
	Hud.ofId("bg").appendChild(fadeBG)

	img.src = image;

	img.onload = () => {
		setTimeout(() => {
			fadeBG.classList.add("hide")
			setTimeout(() => {
				fadeBG.remove()
			}, 500)
		}, 50)
		currentBackgroundMaxOffset = img.naturalHeight * (1200 / img.naturalWidth);
		Hud.ofId("bg").style.height = (currentBackgroundMaxOffset) + "px";
		Hud.ofId("bg").style.backgroundPositionY = ((600 - currentBackgroundMaxOffset) * (currentBackgroundOffset / 100)) + "px";
		img.remove()
	};
}

/**
 * Sets The Current Cover/Background
 * @param {number | string} backgroundId Force background change
 * @returns {Promise<void>}
 */

async function setBackground(backgroundId) {
	if (backgroundId === currentBackgroundId) return
	if (STRINGS.isEmpty(currentEntry) || !Hud.isVoid(backgroundId)) {
		const fadeBG = Hud.ofId("bg").cloneNode(false)
		backgroundId = Hud.isVoid(backgroundId) ? currentBackgroundCover : backgroundId
		currentBackgroundId = backgroundId
		let bgImage = isNaN(backgroundId) ? preloadCovers.getOfShort(backgroundId).src : preloadCovers.ofCover(backgroundId).src
		if (bgImage === undefined) {
			bgImage = await getImage(backgroundId)
		}
		Hud.ofId("bg").style.backgroundImage = 'url("' + bgImage + '")';
		const img = new Image();
		fadeBG.classList.add("smooth-hide")
		Hud.ofId("bg").appendChild(fadeBG)
		img.src = bgImage;

		img.onload = () => {
			setTimeout(() => {
				fadeBG.classList.add("hide")
				setTimeout(() => {
					fadeBG.remove()
				}, 500)
			}, 50)
			currentBackgroundMaxOffset = img.naturalHeight * (1200 / img.naturalWidth);
			Hud.ofId("bg").style.height = (currentBackgroundMaxOffset) + "px";
			Hud.ofId("bg").style.backgroundPositionY = ((600 - currentBackgroundMaxOffset) * (currentBackgroundOffset / 100)) + "px";
			img.remove()
		};
	}
}

/**
 * Sets The Current Cover/Background
 * @param {number | string} id Integer - Index of the cover
 * @returns {Promise<void>}
 */

async function setCover(id) {
	if (!isNaN(id)) {
		if (id > covers.length() - 1) {
			id = 0;
		} else if (id < 0) {
			id = 0;
		}
	}

	let image = isNaN(id) ? preloadCovers.getOfShort(id).src : preloadCovers.ofCover(id).src
	if (image === undefined) {
		image = await getImage(id)
	}

	Hud.ofId("cove").style.backgroundImage = 'url("' + image + '")';
}

/**
 * Sets current theme
 * @param {string} name ENUM for current theme
 * @param {boolean} first First Time Setting Theme?
 * @returns {Promise<void>}
 */

async function setTheme(name, first) {
    if (!(name in CLIENT_THEMES)) {
	name = "NATSUKI";
    }

    const chibiImage = await getImage(CLIENT_THEMES[name].image);
    Hud.ofId("chibi").src = chibiImage;
    Hud.ofId("loading-chibi").style.backgroundImage = "url(" + chibiImage + ")";
    document.body.style.setProperty("--primary-color", CLIENT_THEMES[name].primary_color)
    document.body.style.setProperty("--primary-color-saturated", CLIENT_THEMES[name].primary_color_saturated)

    ProgramDataUtil.set("theme", name)
    if (!first) {
	await saveConfig()
    }
}

/**
 * Exits and Closes the mod manager
 */

function exitProgram() {
    Hud.show("loader")
    Hud.hide("main")
    Hud.ofId("loadinghead").textContent = "Closing..."
    Hud.setLoadingSubtitle("Saving Data...")
    Hud.setLoadingBar(0, false)
    Hud.setLoadingBar(100, true)

    setTimeout(async () => {
	await invoke("close");
    }, 1000)
}

/**
 * Creates A Screenshot Div With
 * Lazy Image Loading and
 * Viewable
 *
 * @param {string} src Image Source/URL
 * @param {string} entryName Launcher Name
 * @param {string} dir Directory Of Image
 * @param {string} image Image Name
 * @param {string} entry Launcher Name 2
 * @param {boolean} preload Is This A Preload Image?
 * @returns {HTMLDivElement} Created Div
 */

function createScreenshotDiv(src, entryName, dir, image, entry, preload) {
    const newScreenshot = document.createElement("img")
    const cover_text = document.createElement("button");
    const path_text = document.createElement("button");
    const cover_bg = document.createElement("div");
    const fragment = DOMBatch.inline(cover_bg)

    newScreenshot.decoding = "async"

    if (!preload) {
	newScreenshot.loading = "lazy"
    } else {
	newScreenshot.onload = () => {
	    lazyDeref(src)
	}
    }

    newScreenshot.classList.add("screenshots-image")
    newScreenshot.src = src;

    newScreenshot.addEventListener("mouseup", async () => {
	Hud.ofId("view-image").src = await getImage(dir + pathSeparator + image);
	Hud.ofId("view-image").classList.add("zoom")
	Hud.show("view-background")
    })

    cover_text.addEventListener("click", async () => {
	await remove(dir + pathSeparator + image);
	await getLauncher(entryName).getFunctions().leftClick();

	if (getLauncher(entry).getFunctions().preload[image]) {
	    await getLauncher(entry).getFunctions().preloadImages()
	}
    })

    path_text.addEventListener("click", async () => {
	await getLauncher(entryName).getFunctions().path();
    })

    path_text.innerHTML = "&#60792;"
    cover_text.innerHTML = "&#60450;"
    path_text.classList.add("screenshots-path");
    cover_text.classList.add("screenshots-text");

    fragment
	.append(path_text)
	.append(cover_text)
	.append(newScreenshot)
	.finalize()

    cover_bg.classList.add("screenshots-cover");
    return cover_bg
}

/**
 * Set Install Location Directory
 * OR Loads Mods
 *
 * @param {string} directoryPath Location Of Mods To Load
 * @returns {Promise<void>}
 */

async function requestDirectory(directoryPath = undefined) {
    let chosenPath = undefined;

    if (directoryPath === undefined || !await isExist(directoryPath)) {
	while (Hud.isVoid(chosenPath) || !await isDir(chosenPath)) {
	    chosenPath = await open({
		directory: true,
		multiple: false,
		title: 'Select Your DDLC Directory'
	    });

	    /*

	    If the user accidentally clicked "Set Install Location"
	    on the home page, only ask once

	    If the location of where the directory is does not exist,
	    then ask persistently

	     */

	    if (!Hud.isVoid(selectedPath) && Hud.isVoid(chosenPath)) {
		return
	    }
	}
	selectedPath = chosenPath;
	await invoke("path_select", {
	    path: selectedPath
	})
    } else {
	selectedPath = directoryPath;
    }

    if (chosenPath !== undefined || selectedPath !== undefined) {
	if (chosenPath !== undefined) {
	    selectedPath = chosenPath;
	}

	for (const element in getLaunchers()) {
	    getLauncher(element).getFunctions().item.remove();
	}

	clearLaunchers()
	const directoryChildren = await ((await Optional.readDir(selectedPath)).getResult())

	Hud.ofId("search").value = STRINGS.EMPTY
	Hud.show("loader")
	Hud.hide("main")

	// Update Mods List

	const mods_to_complete = directoryChildren.length;
	const startTime = Date.now()
	const docFrag = DOMBatch.inline("modlist")
	let finished_mods = 0;
	let finished = []
	let promiseEntry = []
	let working_mods_count = 0
	let creationDates = undefined;
	let findingCreationDates = false
	let isDirty = false

	const getCreationDates = async () => {
	    if (creationDates === undefined && !findingCreationDates) {
		findingCreationDates = true
		creationDates = await TestSuite.timeFunction("get_creation_dates", async () => await invoke("get_creation_date", {
		    pathStr: selectedPath
		}));
		findingCreationDates = false
		return creationDates;
	    } else {
		if (findingCreationDates) {
		    await WaitInterval.waitForPromise(async (resolve2) => {
			if (!findingCreationDates) {
			    resolve2()
			}
		    }, 100)
		}
		Logger.info(creationDates, "Creation Date Cache Hit")

		return creationDates;
	    }
	}

	if (!ProgramDataUtil.getOr("cached_install_dates", false)) {
	    await ProgramDataUtil.set("cached_install_dates", true).save()
	    await getCreationDates()
	}

	for (const entry of directoryChildren) {
	    if (!entry.isDirectory) continue
	    const dirName = entry.name
	    const wasDirty = ProgramDataUtil.extendedFolderCache.has(dirName)
	    promiseEntry.push(
		addMod(wasDirty, dirName, getCreationDates, false, (val) => {
		    finished_mods++;
		    if (val === undefined) return
		    finished.push(dirName)
		    if (!wasDirty && ProgramDataUtil.extendedFolderCache.has(dirName)) {
			isDirty = true
		    }
		})
	    )
	}

	return new Promise(async (resolve) => {
	    let isComplete = false
	    WaitInterval.waitFor(async (resolve2) => {
		if (isComplete) {
		    resolve2()
		} else {
		    Hud.setLoadingBar((finished_mods / mods_to_complete) * 100)
		    Hud.setLoadingSubtitle("Loaded " + finished_mods + "/" + mods_to_complete + " Mods -> " + finished.join(" | "))
		    finished = []
		}
	    }, 100)

	    let data = await Promise.all(promiseEntry)
	    isComplete = true

	    let count = 0
	    for (const val of data) {
		if (val === undefined) continue
		count++
		docFrag.append(val)
	    }

	    docFrag.finalize()
	    if (isDirty) {
		Logger.info("Updated Cache!")
		await saveConfig()
	    }

	    Hud.setLoadingBar(100)
	    Hud.ofId("nummods").textContent = count.toString();
	    Hud.setLoadingSubtitle("Loaded Mods | Loading GUI")
	    Logger.log("Finished Loading DDMM - Enjoy!")
	    Logger.log("Time Taken: " + (Date.now() - startTime) + "ms")

	    setTimeout(() => {
		AssetsManager.Sound.play(AssetsManager.Sound.CLICK_SOUND)
		Hud.hide("loader")
		Hud.show("main")
	    }, mods_to_complete * 1.5)

	    resolve()
	})

    }

}

function formatTimeSince(time) {
    const msSinceLastPlayed = Date.now() - time;
    let date = new Date(time).toLocaleString();
    if (msSinceLastPlayed < Units.MillisMap.MINUTE) {
	return TranslationUtil.of("just-now");
    } else if (msSinceLastPlayed < Units.MillisMap.DAY) {
	const is_prefix = TranslationUtil.getLanguage() === "es" || TranslationUtil.getLanguage() === "fr";
	return (is_prefix ? TranslationUtil.of("ago") + STRINGS.SPACE : STRINGS.EMPTY) + (msSinceLastPlayed >= Units.MillisMap.HOUR ? Math.floor(msSinceLastPlayed / Units.MillisMap.HOUR) + TranslationUtil.sub("timeUnits").of("h") + STRINGS.SPACE : STRINGS.EMPTY) + (Math.floor(msSinceLastPlayed / Units.MillisMap.MINUTE) % 60) + TranslationUtil.sub("timeUnits").of("m") + STRINGS.SPACE + (!is_prefix ? TranslationUtil.of("ago") : STRINGS.EMPTY);
    } else if (msSinceLastPlayed < Units.MillisMap.DAY * 2) {
	return TranslationUtil.of("yesterday");
    } else if (msSinceLastPlayed) {
	return date
    }
}

/**
 * Add Mods to List
 * @param {boolean} extendedCached
 * @param {string} name Name Of Mod To Add
 * @param {() => Promise<{}>} getCreationDates
 * @param {boolean} install
 * @param onCompleted
 * @returns {Promise<HTMLElement | undefined>}
 */

async function addMod(extendedCached, name, getCreationDates = undefined, install = false, onCompleted = (v) => {}) {
    const standardFolderPath = selectedPath + pathSeparator + name
    const expandedFolderPath = standardFolderPath + pathSeparator + DDLC_FOLDER_NAME
    let modDirectory = extendedCached ? expandedFolderPath : standardFolderPath
    let isValidMod = await isDir(modDirectory + pathSeparator + getWorkingChildModName());

    if (!isValidMod) {
	modDirectory = extendedCached ? standardFolderPath : expandedFolderPath
	isValidMod = await isDir(modDirectory + pathSeparator + getWorkingChildModName());

	if (!isValidMod) {
	    Logger.warn("DDLC.exe / Ren'Py folder not found in " + name + " (" + standardFolderPath + " / " + expandedFolderPath + ")")
	    return undefined
	} else if (extendedCached) {
	    ProgramDataUtil.extendedFolderCache.delete(name)
	} else {
	    ProgramDataUtil.extendedFolderCache.add(name)
	}

	Logger.warn("Missed cache for mod " + name)
    }

    // Create SideButton And Load Config

    const configPath = standardFolderPath + pathSeparator + ".ddmm.config.json";
    let configData = {
	author: TranslationUtil.of("unknown"),
	time: 0,
	size: 0,
	favorite: false,
	coverId: 0,
		backgroundId: -1,
	renpy: undefined,
	executable: undefined,
	credits: undefined,
	pinned: false,
	last_played: -1,
	install_date: install ? Date.now() : -1,
    }

    let gameExePath;
    let modCredits;
    let escapedModCredits;
    let saveModData = async () => {
	const copyConfigData = structuredClone(configData);
	if (coverIdToShortMap.has(configData.coverId)) {
	    copyConfigData.coverId = coverIdToShortMap.get(configData.coverId);
	}

	const contents = JSON.stringify(copyConfigData, null, "\t");
	await writeTextFile(configPath, contents);
    };

    let searchGame = async () => {
	Logger.info("Calling search game for mod " + name)
	gameExePath = undefined;
	const osType = getOSType()
	for (const localEntry of await readDir(modDirectory)) {
	    if (osType === OS.TYPE.WINDOWS) {
		if (localEntry.name.endsWith(".exe") && !localEntry.name.endsWith("-32.exe") && localEntry.name !== OS.EXECUTABLE.WINDOWS && gameExePath === undefined) {
		    gameExePath = localEntry.name;
		    break
		}
	    } else if (osType === OS.TYPE.LINUX) {
		if (localEntry.name.endsWith(".sh") && !localEntry.name.endsWith("-32.sh") && localEntry.name !== OS.EXECUTABLE.LINUX && localEntry.name !== OS.EXECUTABLE.LINUX_OTHER && gameExePath === undefined) {
		    gameExePath = localEntry.name;
		    break
		}
	    } else if (osType === OS.TYPE.MAC) {
		if (localEntry.name.trim().endsWith(".app")) {
		    Logger.log(localEntry.name + " Entrypoint Into " + name)
		    const contentsFolder = pathSeparator + localEntry.name + pathSeparator + terminatePath("Contents/MacOS")
		    const folderOptional = await Optional.readDir(modDirectory + contentsFolder)

		    if (folderOptional.isNone()) {
			Logger.warn("Invalid APP Found")
			continue
		    }

		    for (const contentEntry of await folderOptional.getResult()) {
			Logger.warn("Entrypoint found - " + contentEntry.name)
			if (!INVALID_MAC_BINARIES.includes(contentEntry.name) && contentEntry.isFile) {
			    gameExePath = contentsFolder.substring(1) + pathSeparator + contentEntry.name
			    Logger.warn("Final Entry Point - " + gameExePath)
			    break
			}
		    }
		}
	    }

	    if (localEntry.name.toLowerCase().includes("credit") && modCredits === undefined) {
		modCredits = await readTextFile(modDirectory + pathSeparator + localEntry.name);
	    }
	}

	if (gameExePath === undefined) {
	    if (osType === OS.TYPE.WINDOWS) {
		gameExePath = OS.EXECUTABLE.WINDOWS;
	    } else if (osType === OS.TYPE.LINUX) {
		gameExePath = await isExist(modDirectory + pathSeparator + OS.EXECUTABLE.LINUX_OTHER) ? OS.EXECUTABLE.LINUX_OTHER : OS.EXECUTABLE.LINUX
	    } else if (osType === OS.TYPE.MAC) {
		const contentsFolder = pathSeparator + "DDLC.app" + pathSeparator + terminatePath("Contents/MacOS/DDLC")
		if (!await isExist(modDirectory + contentsFolder)) {
		    Logger.warn("Invalid APP Found")
		} else {
		    gameExePath = contentsFolder.substring(1);
		}
	    }

	    if (gameExePath === undefined || !await isExist(modDirectory + pathSeparator + gameExePath)) {
		Logger.warn("No functional executable found in " + modDirectory)
		throw new Error("No executable found!\nPath: " + modDirectory + "\nExecutable: " + gameExePath + "\nFiles: ")
	    } else {
		Logger.warn("Using DDLC Executable For Mod: " + name + " (" + gameExePath + ")")
	    }
	}

	configData.executable = gameExePath;
	configData.credits = modCredits;

	if (modCredits !== undefined) {
	    escapedModCredits = formattedHtmlEscape(modCredits.trim())
	}
	await saveModData();
    }

    const noConfig = async () => {
	await create(configPath)
	const data = await metadata(selectedPath + pathSeparator + name);
	configData.size = data.size;
	await saveModData();
    }

    try {
	let contents = await readTextFile(configPath);
	let migrateCover = false;

	try {
	    let c = JSON.parse(contents);
	    for (const key in c) {
		const value = c[key];
		if (key === "coverId") {
		    if (!isNaN(parseInt(value))) {
			migrateCover = true;
			configData[key] = value;
			continue;
		    }

		    configData[key] = shortToCoverIdMap.get(value) ?? 0;
		} else {
		    configData[key] = value;
		}
	    }

	    if (configData["executable"] !== undefined) gameExePath = configData["executable"]

	    if (migrateCover && coverIdToShortMap.has(configData.coverId)) {
		Logger.info("Migrated Cover ID: " + configData.coverId + " -> " + coverIdToShortMap.get(configData.coverId))
		configData.coverId = coverIdToShortMap.get(configData.coverId);
		await saveModData();
	    }
	} catch (e) {
	    Logger.warn("Failed To Parse Config File For Mod: " + configPath + " cause: " + e)
	}
    } catch {
	await noConfig()
    }

    if (configData.install_date === -1 && getCreationDates !== undefined) {
	const creation_dates = await getCreationDates();
	if (creation_dates[name] === undefined) {
	    Logger.warn("Failed To Get Creation Date For Mod: " + name)
	} else {
	    Logger.log("Setting install date for " + modDirectory)
	    configData.install_date = creation_dates[name]
	    await saveModData();
	}
    }

    if (Hud.isVoid(configData.coverId)) {
	configData.coverId = 0;
    }

    const shorthand = formatModName(name)
    const elementId = "mod-" + name
    const indexLetter = shorthand.toLowerCase().charCodeAt(0)
    const prefixCharacterIndex = indexLetter <= 122 ? indexLetter : 0
    const sidetext = document.createElement("header");
    const normalText = "<span style=\"font-family: Icon,serif\">&#60810;</span><span style='padding-left: 1vw'></span>" + "<span class='sidebutton-text'>" + shorthand + "</span>";
    const favoriteText = "<span style=\"font-family: Icon,serif\">&#60938;</span><span style='padding-left: 1vw'></span>" + "<span class='sidebutton-text'>" + shorthand + "</span>";
    const pinnedText = "<span style=\"font-family: Icon,serif\">&#61496;</span><span style='padding-left: 1vw'></span>" + "<span class='sidebutton-text'>" + shorthand + "</span>";

    let launch_time = Date.now();

    if (ProgramDataUtil.getOr("performant", false)) {
	sidetext.classList.add("pause-for-unfocused")
    }

    sidetext.classList.add("sidebutton");
    sidetext.id = elementId;

    if (configData.pinned) {
	sidetext.innerHTML = pinnedText
    } else if (configData.favorite) {
	sidetext.innerHTML = favoriteText
    } else {
	sidetext.innerHTML = normalText
    }

    setTimeout(() => observer.observe(sidetext), 0)
    const launcher = new LauncherAbstract({
	item: sidetext,
	location: selectedPath + pathSeparator + name,
	absolute_location: getOSType() === OS.TYPE.MAC ?
	    modDirectory + terminatePath("/DDLC.app/Contents/Resources/autorun") :
	    modDirectory,
	preload: {},
	isFavorite: configData.favorite,
	nameId: name.toLowerCase(),
	getOrder: () => {
	    switch (activeSortingMethod) {
		case SORT_TYPE.Alphabetical:
		    return configData.pinned ? prefixCharacterIndex - 244 : (configData.favorite ? prefixCharacterIndex - 122 : prefixCharacterIndex)
		case SORT_TYPE.Size:
		    return configData.size === 0 ? 2147483647 : 2147483647 - Math.round(configData.size / 1000);
		case SORT_TYPE.Play_Time:
		    return configData.time === 0 ? 2147483647 : 2147483647 - Math.round(configData.time / 1000);
		case SORT_TYPE.Install_Date:
		    return configData.install_date === -1 ? 2147483647 : Math.round((Date.now() - configData.install_date) / 10_000);
		case SORT_TYPE.Last_Played:
		    return configData.last_played === -1 ? 2147483647 : Math.round((Date.now() - configData.last_played) / 10_000);
		case SORT_TYPE.Suprise_Me:
		    return Math.round(Math.random() * 10000)
	    }
	},
	preloadImages: async () => {
	    const list = launcher.getFunctions()
	    let images = 0;
	    list.preload = {}

	    for (const localEntry of await readDir(modDirectory)) {
		if (localEntry.name.includes("screenshot")) {
		    list.preload[localEntry.name] = await createScreenshotDiv(await getImage(modDirectory + pathSeparator + localEntry.name), name, modDirectory, localEntry.name, name, true);
		    list.preload[localEntry.name].classList.add("preload-image")
		    images++

		    if (images >= 2) {
			break
		    }
		}
	    }
	},
	getData: async () => {
	    return configData
	},
	setAuthor: async (author) => {
	    configData.author = author;
	    await saveModData();
	},
	getPath: async () => {
	    return selectedPath
	},
	getExecutable: async () => {
	    if (Hud.isVoid(gameExePath) || (getOSType() === OS.TYPE.LINUX && !gameExePath.endsWith(".sh")) || (getOSType() === OS.TYPE.WINDOWS && !gameExePath.endsWith(".exe"))) {
		await searchGame()
	    }
	    return gameExePath
	},
	getName: () => name,
	resetOrder: () => {
	    sidetext.style.order = launcher.getFunctions().getOrder().toString()
	},
	setPinned: async (pinnedState) => {
	    if (pinnedState === undefined) {
		if (Hud.isVoid(configData.pinned)) {
		    pinnedState = false
		} else {
		    pinnedState = !configData.pinned;
		}
	    }

	    configData.pinned = pinnedState;
	    if (configData.pinned) {
		sidetext.innerHTML = pinnedText
	    } else if (configData.favorite) {
		sidetext.innerHTML = favoriteText
	    } else {
		sidetext.innerHTML = normalText
	    }

	    launcher.getFunctions().resetOrder()
	    Hud.setPinned(configData.pinned)

	    if (configData.pinned) {
		AssetsManager.Sound.play(AssetsManager.Sound.DART_SOUND)
	    }

	    if (configData.pinned) {
		sidetext.classList.add("pinned")
	    } else {
		sidetext.classList.remove("pinned")
	    }

	    await saveModData();
	},
	open: async () => {
	    await Logger.sendEvent("game_launch", {
		mod: name
	    })

	    showContainers(false)
	    await mainTicker()
	    flagModLaunched()

	    Hud.show("pill")
	    Hud.show("pill-files")
	    Hud.show("pill-contains")

	    if (!Hud.isVoid(covers.get(configData.coverId), preloadCovers.ofCover(configData.coverId))) {
		Hud.ofId("pill-profile").style.backgroundImage = 'url("' + preloadCovers.ofCover(configData.coverId).src + '")';
	    } else {
		Hud.ofId("pill-profile").style.backgroundImage = 'url("' + preloadCovers.ofCover(0).src + '")';
	    }

	    setTimeout(async () => {
		AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
		launch_time = Date.now();
		if (Hud.isVoid(configData.renpy)) {
		    configData.renpy = await getRenpy(modDirectory);
		    await saveModData();
		}

		if (Hud.isVoid(gameExePath) || (getOSType() === OS.TYPE.LINUX && !gameExePath.endsWith(".sh")) || (getOSType() === OS.TYPE.WINDOWS && !gameExePath.endsWith(".exe")) || !await isExist(gameExePath)) {
		    await searchGame()
		}

		await invoke("launch", {
		    path: modDirectory + pathSeparator + gameExePath,
		    id: name,
		    renpy: configData.renpy || TranslationUtil.of("unknown")
		})
	    }, 500)
	},
	get_time: async () => {
	    return Date.now() - launch_time;
	},
	path: async () => {
	    await invoke("open_path", {
		path: modDirectory
	    })
	},
	setCover: async (coverId) => {
	    if (coverModifiesBackground) {
			configData.backgroundId = coverId;
			await setBackground(configData.backgroundId);
		} else {
			configData.coverId = coverId;
			await setCover(configData.coverId);
		}
		await saveModData();
	},
	onFavorite: async () => {
	    configData.favorite = !configData.favorite;
	    sidetext.classList.toggle("favorite", configData.favorite)
	    if (configData.pinned) {
		sidetext.innerHTML = pinnedText
	    } else if (configData.favorite) {
		sidetext.innerHTML = favoriteText
	    } else {
		sidetext.innerHTML = normalText
	    }
	    launcher.getFunctions().isFavorite = configData.favorite;
	    launcher.getFunctions().resetOrder()
	    await saveModData();
	    Hud.setHeart(configData.favorite)
	},
	close: async () => {
	    const playTime = Date.now() - launch_time;
	    const data = await metadata(selectedPath + pathSeparator + name);

	    if (alertPath === undefined) {
		showContainers(true)
	    }

	    AssetsManager.Sound.play(AssetsManager.Sound.CLICK_SOUND)

	    await Logger.sendEvent("game_close", {
		mod: name,
		length: Math.floor(playTime / 3600000) + TranslationUtil.sub("timeUnits").of("h") + STRINGS.SPACE + (Math.floor(playTime / 60000) % 60) + TranslationUtil.sub("timeUnits").of("m") + STRINGS.SPACE + (Math.floor(playTime / 1000) % 60) + "s"
	    })

	    totalPlayTime += playTime;
	    configData.time += playTime;
	    configData.size = data.size;
	    configData.last_played = Date.now();

	    Hud.hide("pill")
	    Hud.hide("pill-files")
	    Hud.hide("pill-contains")

	    removeModLaunchedFlag();
	    await saveModData();
	    await saveConfig()
	    await launcher.getFunctions().leftClick();
	},
	leftClick: async () => {
	    let taskPromise;
	    let taskFiles;
	    taskPromise = readDir(modDirectory).then((v) => {
		taskFiles = v
		return v
	    }).finally(() => {
		taskPromise = null;
	    })

	    currentEntry = name;

		if (configData.backgroundId === -1) {
			await setBackground(currentBackgroundCover)
		} else {
			await setBackground(configData.backgroundId)
		}
		await setCover(configData.coverId)
	    Hud.setPinned(configData.pinned);

	    if (Hud.isVoid(gameExePath) || (getOSType() === OS.TYPE.LINUX && !gameExePath.endsWith(".sh")) || (getOSType() === OS.TYPE.WINDOWS && !gameExePath.endsWith(".exe"))) {
		await searchGame()
	    }

	    if (Hud.isVoid(configData.renpy)) {
		configData.renpy = await getRenpy(modDirectory);
		await saveModData();
	    }

	    let modDescription = configData.renpy || (TranslationUtil.of("unknown") + " (Try Reinstalling; If its still broken, please create a git issue on this)");
	    let containsScreenshots = false;
	    let images = []
	    let lastPlayed = TranslationUtil.of("never");

	    const screenshotsChildren = Array.from(Hud.ofId("screenshots").children);
	    const escapedDescription = htmlEscape(modDescription);
	    const playTimeMinutes = Math.floor(configData.time / Units.MillisMap.MINUTE);
	    const pinHolder = Hud.ofId("pin-holder");

	    if (!STRINGS.isEmpty(pinHolder.style.top)) {
		pinHolder.style.removeProperty("left")
		pinHolder.style.removeProperty("top")
	    }

	    for (const child of screenshotsChildren) {
		if (!child.classList.contains("preload-image")) {
		    lazyDeref(child.getElementsByClassName("screenshots-image")[0].src);
		    child.getElementsByClassName("screenshots-image")[0].src = STRINGS.EMPTY
		}
		child.remove()
	    }

	    if (taskPromise !== null) await taskPromise;

	    DOMBatch.batchRender("screenshots", (frag) => {
		for (const localEntry of taskFiles) {
		    if (localEntry.name.startsWith("screenshot")) {
			containsScreenshots = true;

			if (launcher.getFunctions().preload[localEntry.name] !== undefined) {
			    frag.appendChild(launcher.getFunctions().preload[localEntry.name]);
			    continue;
			}
			images.push(
			    localEntry.name
			)
		    }
		}
	    })

	    const noExecutable = gameExePath === undefined || STRINGS.isEmpty(gameExePath);
	    const isWindowsExecutable = gameExePath.toString() === OS.EXECUTABLE.WINDOWS;
	    const isRawExecutable = gameExePath.toString().endsWith("DDLC");
	    const isLinuxExecutable = gameExePath.toString() === OS.EXECUTABLE.LINUX || gameExePath.toString() === OS.EXECUTABLE.LINUX_OTHER;

	    const hasCustomExecutable = !(noExecutable || isRawExecutable || isWindowsExecutable || isLinuxExecutable);
	    const getLastPath = () => {
		let x = gameExePath.split('/');
		return x[x.length - 1]
	    }

	    modDescription =
		"<span style='user-select: text;'>"
		+ (!Hud.isVoid(escapedModCredits) ? escapedModCredits : "No description was provided with this mod.")
		+ "</span>"
		+ "<span style='color: rgb(150,150,150); font-size: 0.75rem'>"
		+ "<br><br>"
		+ "<div style='width: 100%; height: 1px; background-color: rgba(150,150,150, 0.5); border: none'></div>"
		+ "<br>"
		+ "Folder: " + name + " (" + shorthand + ")"
		+ "<br>Ren'Py: "
		+ escapedDescription
		+ "<br>Installed: "
		+ formatTimeSince(configData.install_date)
		+ "<br>Custom Binary: " +
		(hasCustomExecutable ?
		    TranslationUtil.of("yes") + " — " + (getOSType() === OS.TYPE.MAC && gameExePath.includes('/') ? getLastPath() : gameExePath) :
		    TranslationUtil.of("no"));
	    +"</span>";


	    Hud.setHeart(configData.favorite)
	    AssetsManager.Sound.play(AssetsManager.Sound.BOOP_SOUND)

	    if (configData.last_played !== -1) {
		lastPlayed = formatTimeSince(configData.last_played)
	    }

	    if (configData.size === 0) {
		const usedDescription = structuredClone(modDescription)
		updateDisplayInfo(name, configData.author, "Reading...", Math.floor(playTimeMinutes / 60) + TranslationUtil.sub("timeUnits").of("h") + STRINGS.SPACE + Math.floor(playTimeMinutes % 60) + TranslationUtil.sub("timeUnits").of("m"), modDescription, "Never")
		setTimeout(async () => {
		    let data = await metadata(selectedPath + pathSeparator + name);
		    configData.size = data.size;
		    if (currentEntry === name) {
			updateDisplayInfo(name, configData.author, (configData.size / Units.ByteSizeMap.MB) > 1000 ? (Math.floor(configData.size / Units.ByteSizeMap.GB) + " GB") : (Math.floor(configData.size / Units.ByteSizeMap.MB) + " MB"), Math.floor(playTimeMinutes / 60) + TranslationUtil.sub("timeUnits").of("h") + STRINGS.SPACE + Math.floor(playTimeMinutes % 60) + TranslationUtil.sub("timeUnits").of("m"), usedDescription, lastPlayed)
		    }
		    data = null
		}, 0)
	    } else {
		updateDisplayInfo(name, configData.author, (configData.size / Units.ByteSizeMap.MB) > 1000 ? (Math.round(configData.size / Units.ByteSizeMap.GB) + " GB") : (Math.floor(configData.size / Units.ByteSizeMap.MB) + " MB"), Math.floor(playTimeMinutes / 60) + TranslationUtil.sub("timeUnits").of("h") + STRINGS.SPACE + Math.floor(playTimeMinutes % 60) + TranslationUtil.sub("timeUnits").of("m"), modDescription, lastPlayed)
	    }

	    if (!containsScreenshots) {
		Hud.hide("screenshots-header")
		Hud.hide("screenshots-parent")
		Hud.ofId("info").classList.add("expanded")
		Hud.ofId("setinfo-header").style.left = "16rem";
	    } else {
		Hud.ofId("screenshots").scrollLeft = 0;
		Hud.ofId("screenshots").onscroll = () => {
		    Hud.ofId("screenshots").onscroll = null

		    DOMBatch.batchRender("screenshots", async (frag) => {
			for (const image_url of images) {
			    let imageS = createScreenshotDiv(await getImage(modDirectory + pathSeparator + image_url, true), name, modDirectory, image_url, name, false)
			    frag.appendChild(
				imageS
			    );
			    const clazz_children = imageS.getElementsByClassName("screenshots-image")
			    if (clazz_children.length === 0) continue;
			    clazz_children[0].decode().then(() => {
				lazyDeref(clazz_children[0].src);
				caches.delete(clazz_children[0].src);
			    }).catch(err => {
				Logger.warn("Failed To Unload Image: " + modDirectory + pathSeparator + image_url + " Error: " + err)
			    })
			}
		    })
		}

		Hud.show("screenshots-header")
		Hud.show("screenshots-parent")
		Hud.ofId("info").classList.remove("expanded")
		Hud.ofId("setinfo-header").style.left = "30rem";
	    }

	    modDescription = null
	}
    })

    sidetext.style.order = launcher.getFunctions().getOrder().toString()
    configData.favorite ? sidetext.classList.add("favorite") : sidetext.classList.remove("favorite")
    configData.pinned ? sidetext.classList.add("pinned") : sidetext.classList.remove("pinned")

    addLauncher(name, launcher)
    launcher.getFunctions().preloadImages().then(() => {
    });

    setTimeout(onCompleted, 0, sidetext)
    return sidetext
}

/**
 * Gets Ren'Py Version
 *
 * Different Cases
 *
 * \_\_init__.py -> version_tuple = VersionTuple(x, y, z)
 *
 * \_\_init__.py -> version_tuple = (x, y, z, vc_version)
 *
 * vc_version.py -> version_tuple = u'x.y.z'
 *
 * @example ```javascript
 * let renpy_version_string = await getRenpy("C:\\Path\\To\\The\\Mod");
 *
 * Logger.log(renpy_version_string) // 8.0.3
 * ```
 *
 * @param {string} dir Directory Of Ren'Py Mod
 * @returns {Promise<string>}
 */

async function getRenpy(dir) {
    let renpy = undefined;
    const tld = dir +
	(getOSType() === OS.TYPE.MAC ?
		terminatePath("/DDLC.app/Contents/Resources/autorun/renpy") :
		terminatePath("/renpy")
	);

    Logger.log("Fetching Ren'Py for " + tld)
    const optional = await Optional.readDir(tld);
    if (optional.isNone()) return undefined
    const dirFiles = await optional.getResult();
    const entries = dirFiles.map(v => v.name)

    if (entries.includes("__init__.py")) {
	const code = await readTextFile(tld + pathSeparator + "__init__.py");
	const lines = code.split("\n");
	for (const line of lines) {
	    if (line.startsWith("version_tuple = ") && !line.includes("*")) {
		renpy = line.replace("version_tuple = (", STRINGS.EMPTY).replace(", vc_version)", STRINGS.EMPTY).replaceAll(", ", ".");
		break;
	    } else if (line.trim().startsWith("version_tuple = ") && line.trim().includes("(8") && !line.includes("*")) {
		renpy = line.trim().replace("version_tuple = ", STRINGS.EMPTY).replace("VersionTuple", STRINGS.EMPTY).replace("(", STRINGS.EMPTY).replace(", vc_version)", STRINGS.EMPTY).replaceAll(", ", ".");
		break;
	    } else if (line.trim().startsWith("version_tuple = ") && line.includes("*")) {
		break
	    }
	}
    }
    if (Hud.isVoid(renpy) && entries.includes("vc_version.py")) {
	const code = await readTextFile(tld + pathSeparator + "vc_version.py");
	const lines = code.split("\n");
	for (const line of lines) {
	    if (line.startsWith("version = ")) {
		renpy = line.replace("version = ", STRINGS.EMPTY).replaceAll("'", STRINGS.EMPTY).replace("u", STRINGS.EMPTY);
		break;
	    }
	}
    }

    Logger.log("Ren'Py Version: " + renpy);

    return renpy
}

/**
 * Hide/Show Container (Main UI)
 * @param {boolean} show Should Show Containers
 */

function showContainers(show) {
    Hud.hide("downloads-list")
    if (show) {
	if (tutorialPointer != null) {
	    Hud.show("warn")
	    Hud.show("tutorial_pointer")
	    Hud.ofId("tutorial").dispatchEvent(new MouseEvent("mouseup", {}))
	}
	Hud.show("modlist")
	Hud.show("container-boarder")
	Hud.show("container-shadow")
	Hud.show("search")
	Hud.show("container")
    } else {
	if (tutorialPointer != null) {
	    Hud.hide("warn")
	    Hud.hideElement(tutorialPointer)
	}
	if (!Hud.isHidden("pill")) {
	    Hud.hide("pill")
	    Hud.hide("pill-files")
	    Hud.hide("pill-contains")
	}
	Hud.hide("modlist")
	Hud.hide("container-boarder")
	Hud.hide("container-shadow")
	Hud.hide("search")
	Hud.hide("container")
    }
}

/**
 * Updates Current UI Displayed Info
 * @example ```javascript
 * let mod_name = "Hello World";
 * let author = "BKunzite";
 * let storage_size = "100 MB";
 * let time_played = "0h 100m";
 * let description = mod_name + "<br>Ren'Py 8.1";
 *
 * updateDisplayInfo(mod_name, author, storage_size, time_played, description);
 * ```
 * @param {string} mod Mod Name
 * @param {string} author Author Name
 * @param {string} space Storage Space Taken
 * @param {string} time Time Played
 * @param {string} renpy Ren'PY Version/Description
 * @param {string} lastTime Last Time Played
 * @returns {void}
 */

function updateDisplayInfo(mod, author, space, time, renpy, lastTime) {
    Hud.show("pin-holder")
    Hud.ofId("modtitle").value = formatModName(mod)
    Hud.show("modtitle");
    Hud.show("modinfo");
    Hud.ofId("language-list").classList.add("language-list-hide");
    Hud.hide("downloads-list")

    if (author.length > 0) {
	currentEntry = mod;
	Hud.hide("covers");
	Hud.show("setinfo-header");
	Hud.show("info");
	if (renpy !== undefined) {
	    Hud.ofId("info").innerHTML = renpy;
	} else {
	    Hud.ofId("info").textContent = "No Information Found!";
	}
	Hud.show("delete");
	Hud.show("reset-save");
	Hud.show("path");
	Hud.show("extract");
	Hud.show("delete-save");
	Hud.show("play");
	Hud.hide("optionsmenu");
	Hud.hide("cover-up");
	Hud.hide("cover-down");
	Hud.ofId("modinfo").innerHTML = "<span style=\"font-family: Icon,serif;\">&#62038;</span><input class='author-header' autocomplete='off' spellcheck='false' id='authinput' placeholder='" + author + "'><span style=\"font-family: Icon; padding-left: 20px;\">&#60755;</span> " + space + " <span style=\"font-family: Icon; padding-left: 20px;\">&#61966;</span> " + time + " <span style=\"font-family: Icon; padding-left: 20px;\">&#61974;</span> " + lastTime;
	Hud.ofId("authinput").style.width = Math.min(getTextWidth(author, "normal " + AUTHOR_INPUT_SIZE + "rem Aller"), 150) + "px"
	if (space !== "Reading...") {
	    Hud.ofId("authinput").addEventListener("input", async (e) => {
		Hud.ofId("authinput").style.width = Math.min(getTextWidth(e.target.value, "normal " + AUTHOR_INPUT_SIZE + "rem Aller"), 150) + "px"
	    })
	    Hud.ofId("authinput").addEventListener("focusout", async () => {
		await setAuthor();
	    })
	    Hud.ofId("authinput").addEventListener("keydown", async (e) => {
		if (e.key === "Enter") {
		    Hud.ofId("authinput").blur();
		}
	    })
	} else {
	    Hud.ofId("authinput").readOnly = true;
	}
    } else {
	currentEntry = STRINGS.EMPTY
		setBackgroundCoverCombo(currentBackgroundCover).then(() => {})
	let min = Math.floor(totalPlayTime / 60000);
	Hud.hide("screenshots-header");
	Hud.hide("screenshots-parent");
	Hud.show("covers");
	Hud.hide("setinfo-header");
	Hud.hide("info");
	Hud.hide("delete");
	Hud.hide("reset-save");
	Hud.hide("path");
	Hud.hide("extract");
	Hud.hide("delete-save");
	Hud.hide("play");
	Hud.show("cover-up");
	Hud.show("cover-down");
	Hud.show("optionsmenu");
	Hud.ofId("modinfo").innerHTML = "<span style=\"font-family: Icon,serif;\">&#62038;</span> Kunzite <span style=\"font-family: Icon,serif; padding-left: 20px;\">&#61966;</span> " + Math.floor(min / 60) + TranslationUtil.sub("timeUnits").of("h") + STRINGS.SPACE + (min % 60) + TranslationUtil.sub("timeUnits").of("m");
    }
}

/**
 * Returns To Home Screen
 * @returns {void}
 */

function gotoHomePage() {
    Hud.ofId("covertext").innerHTML = STRINGS.EMPTY
    Hud.setPinned(false)
    Hud.hide("pin-holder")
    updateDisplayInfo(TranslationUtil.of("greet") + STRINGS.SPACE + currentUserName + "!", STRINGS.EMPTY, STRINGS.EMPTY, STRINGS.EMPTY, STRINGS.EMPTY, STRINGS.EMPTY)
}

/**
 * Sets Current Author From Input (id: authinput)
 * @returns {Promise<void>}
 */

async function setAuthor() {
    if (STRINGS.isBlank(currentEntry)) return;
    let value = Hud.ofId("authinput").value.trimEnd();
    Hud.ofId("authinput").blur()

    if (STRINGS.isBlank(value)) {
	const author = (await getLauncher(currentEntry).getFunctions().getData()).author;
	Hud.ofId("authinput").value = author;
	Hud.ofId("authinput").placeholder = author;
	Hud.ofId("authinput").style.width = Math.min(getTextWidth(author, "normal " + AUTHOR_INPUT_SIZE + "rem Aller"), 225) + "px"
    } else {
	await getLauncher(currentEntry).getFunctions().setAuthor(value);
	await getLauncher(currentEntry).getFunctions().leftClick();
    }
}

/**
 * Sends Keep Alive
 * @returns {Promise<void>}
 */

async function sendKeepAlive() {
    await Logger.sendEvent("keep_alive", {
	name: currentEntry
    })
}

async function syncTestSuite() {
    if (TestSuite.isActive()) {
	TestSuite.setActive(false)
	setTimeout(async () => {
		await sendAlertAsync("Test Suite Requires You To Manually Grab The Download Links Of Mods And Put Them Into ./assets/TestSuite/ModDownloadList.json! The Current Links There Are Broken!", "Wait!")
	    let startTime = Date.now()
	    let downloads = TestSuite.getModDownloadList()
	    let folder = localPath + pathSeparator + "store" + pathSeparator + "testSuite"
	    let downloadsFolder = localPath + pathSeparator + "store" + pathSeparator + "testSuiteDownloads"
	    let oldDirectory = selectedPath

	    if (await isDir(folder)) {
		await delDir(folder)
	    }

	    await mkdir(folder)

	    if (!await isDir(downloadsFolder)) {
		await mkdir(downloadsFolder)
	    }

	    await invoke("path_select", {
		path: folder
	    })

	    requestDirectory(folder).then(() => {
		gotoHomePage()
		Hud.toggle("downloads-list")
		Hud.ofId("language-list").classList.add("language-list-hide");

		setTimeout(async () => {
		    let promises = []

		    for (const mod in downloads) {
			promises.push(new Promise(async (resolve) => {
			    let parts = downloads[mod].split(".")
			    let path = downloadsFolder + pathSeparator + "mod_" + mod + "." + parts[parts.length - 1]
			    if (!await isExist(path)) {
				await invoke("run_download", {
				    url: downloads[mod],
				    path: path
				})
			    } else {
				let download = DownloadsManager.startDownload(path, path)
				download.setPercent(100)
				download.setUpdateString("Finished Downloading")
				await importMod(path)
			    }

			    Logger.warn("Finished with " + path)
			    resolve()
			}))
		    }

		    await Promise.all(promises)
		    Logger.warn("Finished all downloads")
		    await WaitInterval.wait(10, Units.MillisMap.SECOND)
		    Logger.warn("Launching all mods")

		    let passed = []
		    let failed = []

		    for (const launcher in getLaunchers()) {
			await getLauncher(launcher).getFunctions().leftClick();
			await WaitInterval.wait(1, Units.MillisMap.SECOND)
			await getLauncher(launcher).getFunctions().open();
			await WaitInterval.wait(40, Units.MillisMap.SECOND)
			const exec = await getLauncher(launcher).getFunctions().getExecutable()
			if (getIsLaunchedFlag()) {
			    await invoke("send_kill", {
				modName: exec
			    })
			    passed.push(launcher)
			} else {
			    Logger.log(">:( Test Suite Failed For " + launcher)
			    failed.push(launcher)
			}

			await WaitInterval.wait(10, Units.MillisMap.SECOND)
		    }

		    await invoke("path_select", {
			path: oldDirectory
		    })

		    requestDirectory(oldDirectory).then(() => {
			gotoHomePage()
			Logger.warn("Test Suite Finished! Took " + (Date.now() - startTime) + "ms")
			Logger.info("Passed (" + passed.length + "): \n\t" + passed.join(",\n\t"))
			Logger.info("Failed (" + failed.length + "): \n\t" + failed.join(",\n\t"))
		    })

		}, 5000)
	    })
	}, 100)
    }
}

/**
 * Interval: Runs main tick - once every second
 * @returns {Promise<void>}
 */

async function mainTicker() {
    Hud.tick()
    DownloadsManager.tick()
    Logger.tick()
    await syncTestSuite()
    await updateConcurrentGameInfo()
}

/**
 * Update Concurrent Game Info
 * @returns {Promise<void>}
 */

async function updateConcurrentGameInfo() {
    if (!Hud.isHidden("loader")) return;
    if (!Hud.isHidden("modlist") || alertPath !== undefined) {
	if (!Hud.isHidden("pill")) {
	    Hud.hide("pill")
	    Hud.hide("pill-files")
	    Hud.hide("pill-contains")
	}
	return
    }

    const playTime = await getLauncher(currentEntry).getFunctions().get_time();
    const second = Math.floor(playTime / 1000) % 60;
    const min = Math.floor(playTime / 60000);
    const name = getLauncher(currentEntry).getFunctions().getName() + STRINGS.SPACE;
    const author = (await getLauncher(currentEntry).getFunctions().getData()).author;
    const time = Math.floor(min / 60) + TranslationUtil.sub("timeUnits").of("h") + " " + (min % 60) + TranslationUtil.sub("timeUnits").of("m") + " " + second + TranslationUtil.sub("timeUnits").of("s");

    Hud.ofId("pill-game").textContent = name
    Hud.ofId("pill-author").textContent = author
    Hud.ofId("pill-time").textContent = time
}

/**
 * Rename Mod
 * @returns {Promise<void>}
 */

async function renameMod() {
    if (STRINGS.isEmpty(currentEntry)) return;
    const value = Hud.ofId("modtitle").value.trim();
    const name = getLauncher(currentEntry).getFunctions().getName();
    const invalidate = async (msg) => {
	if (msg !== undefined) {
	    await sendAlertAsync(msg)
	}
	Hud.ofId("modtitle").value = formatModName(currentEntry);
    }

    if (value === name || value.length === 0) {
	await invalidate();
	return;
    }

    const oldName = (await getLauncher(currentEntry).getFunctions().getPath()) + pathSeparator + name;
    const newName = (await getLauncher(currentEntry).getFunctions().getPath()) + pathSeparator + value;


    if (!validateName(value)) {
	await invalidate("The name '" + value + "' is invalid!");
	return;
    }

    if (await isExist(await getLauncher(currentEntry).getFunctions().getPath() + pathSeparator + newName)) {
	await invalidate("Another mod with the name '" + value + "' already exists!");
	return;
    }

    try {
	Hud.show("loader")
	Hud.hide("main")
	Hud.setLoadingSubtitle("Renaming Mod")
	Hud.setLoadingBar(0, false)
	Hud.setLoadingBar(100, true)
	await invoke("rename_dir", {
	    path: oldName,
	    newName: newName,
	    id: name
	})
    } catch (e) {
	await sendAlertAsync("Cannot Rename The File Due To Error:\n\n" + e)
	Hud.hide("loader")
	Hud.show("main")
    }
}

/**
 * Update Profiles
 * @param {string} path Path of profiles
 * @returns {Promise<void>}
 */

async function updateProfiles(path) {
    const profiles_path = path + "--profiles";
    const current_info_path = profiles_path + pathSeparator + ".info.json";

    if (Hud.ofId("profiles").children !== null) {
	Hud.ofId("profiles").replaceChildren();
    }

    profilePath = profiles_path;

    if (!await isDir(profiles_path)) {
	await mkdir(profiles_path);
    }

    if (!await isExist(current_info_path)) {
	await writeTextFile(current_info_path, "{}");
    }

    let profiles_data = JSON.parse(await readTextFile(current_info_path));

    currentGameDataPath = path;
    selectedProfileName = profiles_data.selected == null ? "profile-Default" : profiles_data.selected;
    currentProfile = profiles_data.current == null ? "Default" : profiles_data.current;
    originalProfile = currentProfile;
    currentProfileData = profiles_data.profiles == null ? {"0": "Default"} : profiles_data.profiles;
    concurrentProfileData = {}

    if (!await isExist(getProfilePath(currentProfile))) {
	await writeTextFile(getProfilePath(currentProfile), "{}");
    }

    const profile_files = await readDir(profiles_path);
    for (const profile of profile_files) {
	if (profile.name.includes(".ddmm.profile.json")) {
	    const name = profile.name.replace(".ddmm.profile.json", STRINGS.EMPTY);
	    Logger.log(name)
	    Logger.log(currentProfileData)
	    let profile_spot = undefined;
	    for (const key in currentProfileData) {
		if (currentProfileData[key] === "profile-" + name) {
		    profile_spot = key;
		    break
		}
	    }
	    Logger.log(profile_spot)
	    createProfile(name, profile_spot);
	}
    }
    Hud.show("profile-bg")
}

function getProfilePath(name) {
    if (name === null) {
	return profilePath + pathSeparator + "null"
    }
    return profilePath + pathSeparator + (name === undefined ? currentEntry : name).replace("profile-", STRINGS.EMPTY) + ".ddmm.profile.json"
}

async function saveProfileData() {
    for (const key in currentProfileData) {
	const profile_path = getProfilePath(currentProfileData[key]);
	Logger.log(profile_path)
	if (!await isExist(profile_path)) {
	    currentProfileData[key] = undefined;
	}
    }

    const sorted = Object.entries(currentProfileData)
	.sort((a, b) => parseInt(a[0]) - parseInt(b[0]))
	.reduce((acc, [key, value], index, array) => {
	    const currentKey = parseInt(key);
	    const prevKey = index > 0 ? parseInt(array[index - 1][0]) : -1;
	    for (let i = prevKey + 1; i < currentKey; i++) {
		acc[i] = undefined;
	    }
	    acc[currentKey] = value;
	    return acc;
	}, {});

    const profiles_data = {
	"selected": selectedProfileName,
	"current": currentProfile.replace("profile-", STRINGS.EMPTY),
	"profiles": sorted
    }

    Logger.log("profile data | sorted", profiles_data, sorted)

    writeTextFile(profilePath + pathSeparator + ".info.json", JSON.stringify(profiles_data, null, "\t")).then(_ => {
    });
}

async function saveCurrentProfileData() {
    let active_profile_path = getProfilePath(originalProfile);
    if (!await isExist(active_profile_path)) {
	return;
    }
    await writeTextFile(active_profile_path, JSON.stringify(await saveCurrentGamePath(), null, "\t"));
}

async function saveCurrentGamePath(path = undefined, recursive = false) {
    if (path === undefined) path = currentGameDataPath;
    let data = {}
    for (const file of await readDir(path)) {
	if (file.isDirectory) {
	    data[file.name] = await saveCurrentGamePath(path + pathSeparator + file.name, true)
	} else {
	    data[file.name] = Base64.fromUint8Array(await readFile(path + pathSeparator + file.name));
	}
    }

    if (getLauncher(currentEntry) !== undefined && !recursive) {
	const data_path = getLauncher(currentEntry).getFunctions().absolute_location + pathSeparator + "game" + pathSeparator + "saves"
	if (await isExist(data_path)) {
	    const data_path_contents = await readDir(data_path)
	    for (const file of data_path_contents) {
		const data_file_path = data_path + pathSeparator + file.name
		if (!file.isDirectory) {
		    data["mod_saves_folder:" + file.name] = Base64.fromUint8Array(await readFile(data_file_path));
		}
	    }
	}
    }

    return data;
}

async function loadCurrentProfileData(reload, reset_data) {
    if (reset_data !== true) {
	let profiles_data = JSON.parse(await readTextFile(profilePath + pathSeparator + ".info.json"));
	selectedProfileName = profiles_data.selected == null ? "profile-Default" : "profile-" + profiles_data.selected;
	currentProfile = profiles_data.current ?? "Default";
	originalProfile = currentProfile;
	currentProfileData = profiles_data.profiles ?? {"0": "Default"};
	currentProfileData = Object.fromEntries(Object.entries(currentProfileData).sort((a, b) => parseInt(a[0]) - parseInt(b[0])));
	concurrentProfileData = {}
    }

    Logger.log("Should reload profile?: " + reload + "; File: " + currentProfile)

    if (reload) {
	await delDir(currentGameDataPath);
	await delDir(getLauncher(currentEntry).getFunctions().absolute_location + pathSeparator + "game" + pathSeparator + "saves");

	let data = await readTextFile(getProfilePath(currentProfile));
	const self_data = JSON.parse(data);

	await loadProfileData(self_data, currentGameDataPath)
    }
}

async function loadProfileData(self_data, upstream) {
    Logger.info("LoadProfileData!")
    await mkdir(upstream, {recursive: true});
    for (const f in self_data) {
	const file = self_data[f]
	Logger.info(upstream + pathSeparator + f)
	Logger.info(file)
	if (typeof file === "object") {
	    await mkdir(upstream + pathSeparator + f, {recursive: true});
	    await loadProfileData(file, upstream + pathSeparator + f)
	    continue;
	}
	let n = f.replaceAll(pathSeparator, "/");

	if (f.startsWith("mod_saves_folder:")) {
	    let global_path = getLauncher(currentEntry).getFunctions().absolute_location + pathSeparator + "game" + pathSeparator + "saves"
	    let path = f.replace(/mod_saves_folder:/, STRINGS.EMPTY)
	    n = path.replaceAll(pathSeparator, "/")
	    await mkdir(global_path, {recursive: true});
	    if (await isExist(global_path)) {
		if (n.includes("/")) {
		    for (const dir of n.split("/")) {
			if (dir === n.split("/").pop()) continue;
			await mkdir(global_path + pathSeparator + dir, {recursive: true});
		    }
		}

		try {
		    await writeFile(global_path + pathSeparator + path,
			Base64.toUint8Array(file));
		} catch (e) {
		    Logger.log(f + " is not encoded in base64! e=" + e)
		}
	    }
	} else {
	    if (n.includes("/")) {
		for (const dir of n.split("/")) {
		    if (dir === n.split("/").pop()) continue;
		    await mkdir(upstream + pathSeparator + dir, {recursive: true});
		}
	    }
	    try {
		await writeFile(upstream + pathSeparator + f,
		    Base64.toUint8Array(file));
	    } catch (e) {
		Logger.log(f + " is not encoded in base64! e=" + e)
	    }
	}
    }
}

async function delDir(path) {
    if (!await isExist(path)) {
	Logger.log("Path does not exist: " + path)
	return;
    }

    await remove(path, {recursive: true});
}

async function saveProfile() {
    const changed_profile = originalProfile !== currentProfile;
    Logger.log(await saveCurrentGamePath())
    await saveProfileData();
    Logger.info("SaveC")
    await saveCurrentProfileData();
    Logger.info("LoadC")
    await loadCurrentProfileData(changed_profile);
}

function createProfile(profile, position) {
    if (position === undefined) {
	position = 0;
	while (currentProfileData[position] !== undefined) {
	    position++;
	}
    }

    const background = document.createElement("div");
    const name = document.createElement("header");
    const buttonDelete = document.createElement("button");
    const buttonSelect = document.createElement("button");
    const buttonDrag = document.createElement("button");
    const onClick = () => {
	for (const elm of document.getElementsByClassName("profile-button")) {
	    if (elm.classList.contains("profile-button-active")) {
		elm.classList.remove("profile-button-active")
	    }
	}
	selectedProfileName = background.id;
	currentProfile = background.id.replace("profile-", STRINGS.EMPTY);
	background.classList.add("profile-button-active")
    }

    background.classList.add("profile-button")
    background.id = "profile-" + profile;
    background.style.order = position;

    name.classList.add("profile-item-name")
    name.textContent = profile;

    buttonDelete.classList.add("profile-item-delete", "profile-item-source")
    buttonSelect.classList.add("profile-item-select", "profile-item-source")
    buttonDrag.classList.add("profile-item-drag", "profile-item-source")

    buttonDelete.innerHTML = "&#60445;";
    buttonSelect.innerHTML = "&#60543;";
    buttonDrag.innerHTML = "&#62782;";

    background.appendChild(name)
    background.appendChild(buttonDelete)
    background.appendChild(buttonSelect)
    background.appendChild(buttonDrag)

    if (selectedProfileName === background.id) {
	background.classList.add("profile-button-active")
    }

    buttonSelect.addEventListener("click", (_) => {
	if (profile === "Default") {
	    sendAlert(TranslationUtil.of("error-profile_setname"))
	    return;
	}
	renameProfileTarget = background.id.replace("profile-", STRINGS.EMPTY);
	Hud.ofId("profile-bg").classList.add("profile-bg-covered")
	Hud.show("input-prompt")
	Hud.ofId("input-prompt-box").value = background.id.replace("profile-", STRINGS.EMPTY);
	Hud.ofId("input-prompt-box").focus();
    })

    background.addEventListener("mousedown", onClick)

    buttonDrag.addEventListener("mousedown", async (_) => {
	if (selectedProfileButton !== null) return;
	selectedProfileName = background.id;
	selectedProfileButton = document.createElement("div");
	const text = document.createElement("header");
	text.classList.add("profile-item-name")
	text.textContent = background.id.replace("profile-", STRINGS.EMPTY);

	selectedProfileButton.classList.add("profile-button-hover")
	selectedProfileButton.style.top = background.getBoundingClientRect().y + "px";
	selectedProfileButton.style.left = background.getBoundingClientRect().x + "px";
	selectedProfileButton.id = background.id

	selectedProfileButton.appendChild(text)
	Hud.ofId("profile-blur").appendChild(selectedProfileButton);
    })

    buttonDelete.addEventListener("mousedown", async (_) => {
	if (profile === "Default") {
	    await sendAlertAsync(TranslationUtil.of("error-profile_delete"))
	    return;
	}
	await remove(profilePath + pathSeparator + background.id.replace("profile-", STRINGS.EMPTY) + ".ddmm.profile.json");

	currentProfile = "Default"
	selectedProfileName = "profile-Default"
	for (const key in currentProfileData) {
	    if (currentProfileData[key].replace("profile-", STRINGS.EMPTY) === background.id.replace("profile-", STRINGS.EMPTY)) {
		delete currentProfileData[key]
	    }
	}

	background.remove()

	for (const elm of document.getElementsByClassName("profile-button")) {
	    if (elm.classList.contains("profile-button-active")) {
		elm.classList.remove("profile-button-active")
	    }
	}

	Hud.ofId("profile-Default").classList.add("profile-button-active")

	await saveProfileData();
	await loadCurrentProfileData(true, true);
    })

    concurrentProfileData[profile] = {
	files: {}
    }

    isExist(getProfilePath(profile)).then(r => {
	Logger.log(profile, r)
	if (!r) {
	    Logger.log("Creating Profile")
	    writeTextFile(getProfilePath(profile), JSON.stringify(concurrentProfileData[profile], null, "\t")).then(_ => {
	    });
	}
    })

    currentProfileData[position] = background.id;
    Hud.ofId("profiles").appendChild(background)
    return onClick;
}

function moveEntries(obj, fromIndex, toIndex) {
    const values = Object.values(obj);

    if (fromIndex < 0 || fromIndex >= values.length ||
	toIndex < 0 || toIndex >= values.length) {
	throw new Error('Invalid index');
    }

    const [movedValue] = values.splice(fromIndex, 1);
    values.splice(toIndex, 0, movedValue);

    const result = {};
    values.forEach((value, index) => {
	result[index] = value;
    });

    return result;
}

function closeProfileRenamePrompt() {
    Hud.ofId("profile-bg").classList.remove("profile-bg-covered")
    Hud.hide("input-prompt")
}

async function saveProfileName() {
    const name = Hud.ofId("input-prompt-box").value;
    if (name.includes("profile-") || name.toLowerCase() === "default") {
	await sendAlertAsync("The Name '" + name + "' is already taken!")
	return;
    }
    Logger.log("[MARKER] -> Rename")
    if (name !== STRINGS.EMPTY) {
	Logger.log(currentProfileData)
	for (const profile in currentProfileData) {
	    Logger.log(currentProfileData[profile])
	    if (currentProfileData[profile] === null || currentProfileData[profile] === undefined) continue;
	    const comparator = (currentProfileData[profile] + STRINGS.EMPTY).toLowerCase().replace("profile-", STRINGS.EMPTY);
	    const comparison = name.toLowerCase().replace("profile-", STRINGS.EMPTY);
	    Logger.log(comparator, comparison, comparator === comparison)
	    if (comparison === comparator || name.toLowerCase().includes("profile-")) {
		await sendAlertAsync("The Name '" + name + "' is already taken!")
		return;
	    }
	}
	if (name.includes("-_at-") || name.includes("/") || name.includes(pathSeparator)) {
	    await sendAlertAsync("The Name '" + name + "' is invalid!")
	    return;
	}
	for (const key in currentProfileData) {
	    if (currentProfileData[key] === "profile-" + renameProfileTarget) {
		Logger.log(concurrentProfileData[renameProfileTarget], currentProfileData[key])
		Hud.ofId("profile-" + renameProfileTarget).querySelector("header").textContent = name;
		Hud.ofId("profile-" + renameProfileTarget).id = "profile-" + name;
		currentProfileData[key] = "profile-" + name;
		concurrentProfileData[name] = concurrentProfileData[renameProfileTarget];
		delete concurrentProfileData[renameProfileTarget];

		if (selectedProfileName === "profile-" + renameProfileTarget) {
		    selectedProfileName = "profile-" + name;
		    currentProfile = name;
		}

		Logger.log(renameProfileTarget)

		await writeTextFile(getProfilePath(name), await readTextFile(getProfilePath(renameProfileTarget)));
		await remove(getProfilePath(renameProfileTarget));

		break
	    }
	}
    }
    await saveProfileData();
    closeProfileRenamePrompt()

}

async function updateClient() {
    if (await shouldUpdate()) {
	await Logger.sendEvent("update_launcher", {
	    from: CLIENT_VERSION
	})
	Hud.setLoadingSubtitle(TranslationUtil.of("updating") + " " + PROGRAM_NAME)
	await invoke("update_exe")
    } else {
	Logger.warn("Already Up To Date (" + CLIENT_VERSION + ")")
    }
}

async function launchDesktop() {
    previous_app.unmount();
    previous_app = createApp(Desktop)
    previous_app.mount("#app");
    const logs = Logger.instant()

    for (const log in logs) {
	const data = logs[log];
	const holder = document.createElement("div");
	const text = document.createElement("header");
	const timestamp = document.createElement("header");
	const difference = data.timestamp - CLIENT_START;

	holder.classList.add("console-text-holder")
	text.classList.add("console-text")
	timestamp.classList.add("console-text-right")

	if (data.isWarn) {
	    holder.classList.add("console-warn")
	}

	text.innerHTML = formattedHtmlEscape(data.msg)
	timestamp.textContent = (difference < 1000 ? difference + "ms" : (difference > 60000 ? (difference / 60000).toFixed(2) + "m" : (difference / 1000).toFixed(2) + "s"));

	holder.appendChild(text);
	holder.appendChild(timestamp);

	Hud.ofId("console").appendChild(holder);
    }

    Hud.ofId("console").scrollTo(0, Hud.ofId("console").scrollHeight)
    Hud.ofId("desktop-version").textContent = PROGRAM_NAME + " " + CLIENT_VERSION
    Hud.ofId("desktop-launch").addEventListener("mouseup", () => {
	window.location.reload()
    })

    Hud.ofId("desktop-close2").addEventListener("mouseup", () => {
	invoke("close");
    })

    Hud.ofId("desktop-close").addEventListener("mouseup", () => {
	invoke("close");
    })

    Hud.ofId("desktop-update").addEventListener("mouseup", () => {
	if (shouldUpdate()) {
	    previous_app.unmount()
	    createApp(App).mount("#app")
	    updateClient()
	}
    })
}

async function resetModData(renpySaveDataLocation) {
    let absoluteLocation = getLauncher(currentEntry).getFunctions().absolute_location;
    let scriptsPath = absoluteLocation + pathSeparator + terminatePath("game\\scripts.rpa");
    if (!await isExist(scriptsPath)) {
	scriptsPath = absoluteLocation + pathSeparator + terminatePath("game\\options.rpyc");
	if (!await isExist(scriptsPath)) {
	    Logger.warn("No save found!")
	    await sendAlertAsync("No save found!")
	    return;
	}
    }

    const modName = await invoke("rpa_data", {
	path: scriptsPath,
	out: absoluteLocation,
	option: "config.name"
    })

    const localDataLocation = absoluteLocation + pathSeparator + "game" + pathSeparator + "saves"
    const backupDataLocation = localPath + pathSeparator + terminatePath("store\\save_data_secondary")
    let backupDataName = STRINGS.isBlank(modName) ? backupDataLocation + pathSeparator + currentEntry : modName + "_DDMM_data"
    let canUseBackupLocation = false

    Logger.log(localDataLocation, backupDataLocation, renpySaveDataLocation, modName)

    if (STRINGS.isBlank(renpySaveDataLocation)) {
	let secondary_name = backupDataName.split(pathSeparator).pop()
	if (secondary_name.match(/[<>:"/\\|?*\u0000-\u001F]|[. ]$/g) || secondary_name.match(/^(con|prn|aux|nul|com\d|lpt\d)$/i)) {
	    secondary_name = secondary_name.replace(/[<>:"/\\|?*\u0000-\u001F]|[. ]$/gi, STRINGS.EMPTY)
	    secondary_name = secondary_name.replace(/^(con|prn|aux|nul|com\d|lpt\d)$/gi, STRINGS.EMPTY)
	    let comps = backupDataName.split(pathSeparator)
	    comps.pop()
	    backupDataName = comps.join(pathSeparator) + pathSeparator + secondary_name
	}

	Logger.warn(backupDataName)
	canUseBackupLocation = await isExist(backupDataName)

	if (!await isExist(backupDataLocation)) {
	    await mkdir(backupDataLocation)
	}

	if (await isExist(localDataLocation)) {
	    canUseBackupLocation = canUseBackupLocation || (await readDir(localDataLocation)).length !== 0
	}
    } else {
	for (const e of WARN_GENERIC_DATA_PATHS) {
	    if (renpySaveDataLocation.endsWith(e)) {
		await sendAlertAsync("This mod uses a generic save folder name '" + e + "'. Mod data will be shared across mods with the same generic config folder. Consider making a profile with that name and loading it every time you play.")
	    }
	}
    }

    Logger.log(renpySaveDataLocation, canUseBackupLocation)

    if (!STRINGS.isBlank(renpySaveDataLocation) || canUseBackupLocation) {
	const finalSaveDataLocation = STRINGS.isBlank(renpySaveDataLocation) ? backupDataName : renpySaveDataLocation

	if (!await isExist(finalSaveDataLocation)) {
	    await mkdir(finalSaveDataLocation)
	}

	Hud.show("profile-blur")
	await updateProfiles(finalSaveDataLocation)
    } else {
	Hud.hide("profile-blur")
	await sendAlertAsync("Unknown Save Data Location!")
    }
}

function showCoversScreen(modifyBackground) {
	coverModifiesBackground = modifyBackground
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	Hud.ofId("image-picker-cancel").textContent = TranslationUtil.of("cancel");
	Hud.show("profile-blur")
	Hud.ofId("image-picker-bg").classList.add("image-picker-visible")
}

/**
 * Called During Loading Stage;
 * Loads all connections between front-end and rust
 * @param {number} onLoadStartTime
 * @returns {Promise<void>}
 */
async function setupIPCListeners(onLoadStartTime) {
    await listen("import_done", async (event) => {
	setTimeout(async () => {
	    if (alertPath !== undefined) {
		if (await isExist(alertPath) && alertPath.toLowerCase().includes("downloads")) {
		    await remove(alertPath)
		}
		alertPath = undefined;
	    }
	})

	let goal = event.payload.text;
	let url = event.payload.text2;
	if (!Hud.isVoid(url)) {
	    const download = DownloadsManager.getDownload(url)
	    if (!Hud.isVoid(download)) {
		DownloadsManager.complete(url)
	    }
	}

	Logger.log("Imported: " + alertPath + " AT: " + goal + " with URL: " + url)

	Hud.ofId("modlist").appendChild(await addMod(false, goal, undefined, true))

	Hud.hide("loader")
	Hud.show("main")

	// A Mod Is Currently Launched - Don't Change Current Screen
	if (getIsLaunchedFlag()) {
	    return
	}

	if (getLauncher(goal)) {
	    updateModCount()
	    await getLauncher(goal).getFunctions().leftClick();
	} else {
	    Logger.warn(goal + " Not Found!")
	}

	showContainers(true)
    })

    await listen("download_start", async (e) => {
	const [url, path] = e.payload.text.split(" | ");

	Logger.log(e.payload.text)

	Hud.show("downloads-list")
	Hud.ofId("language-list").classList.add("language-list-hide");

	DownloadsManager.startDownload(url, path)
	sendConfirmationAsync("Close Other Windows?").then(async (e) => {
	    if (e) {
		await invoke("goto_main")
	    }
	})
    })

    await listen("download_percent", async (e) => {
	const [url, downloadString, downloadPercent] = e.payload.text.split(" | ");
	const downloadingObject = DownloadsManager.getDownload(url)

	if (!Hud.isVoid(downloadingObject)) {
	    downloadingObject.setUpdateString(downloadString)
	    downloadingObject.setPercent(parseFloat(downloadPercent))
	}
    })

    await listen("download_end", async (e) => {
	let components = e.payload.text.split(" | ");
	let url = components[0]
	let path = components[1]
	let download = DownloadsManager.getDownload(url)

	download.setPercent(0)
	download.setUpdateString("Importing")

	Logger.info(url, path)

	DownloadsManager.swap(url, path)

	await importMod(path)
    })

    // Listener for Loading Bar Percent

    await listen("set_bar", (event) => {
	let goal = event.payload.number_goal;
	let number = event.payload["number"];
	Logger.log(event.payload)

	if (event.payload.path !== undefined) {
	    const url = event.payload.path.replaceAll("\\\\", "\\")
	    const downloadingObject = DownloadsManager.getDownload(url)
	    if (!Hud.isVoid(downloadingObject)) {
		downloadingObject.setPercent(number)
		downloadingObject.setPercentFrames(parseFloat(goal))
		return
	    }
	}

	Hud.setLoadingBar(event.payload.number, false)
	if (goal > 0) {
	    Hud.setLoadingBar(goal, true)
	}
    })

    Logger.log("Finished Loading Defaults (" + (Date.now() - onLoadStartTime) + "ms).")
    Logger.log("Loading Listeners")

    // This is what is received when you import a mod
    // This is also the first handshake handler that tells the frontend (this) to listen to the downloads folder

    await listen("pathRespond", async (event) => {
	if (!loadingStage2) {
	    const payloadPath = event.payload.path;
	    const releaseNotes = await getLatest();
	    const newestReleaseVersion = releaseNotes.split("\n")[0]
	    let forcedEnglishTranslation = false;

	    loadingStage2 = true;
	    Hud.setLoadingSubtitle("Starting Second Stage")
	    Logger.log("Start Loading Pt. 2 (" + (Date.now() - onLoadStartTime) + "ms).")

	    await loadConfig(event.payload.local_path)
	    Logger.log("Theme (" + (Date.now() - onLoadStartTime) + "ms).")
	    Hud.setLoadingSubtitle("Loading com.ddmm.THEME")
	    await setTheme(ProgramDataUtil.get("theme"), true)

	    Logger.log("Version Check (" + (Date.now() - onLoadStartTime) + "ms).")

	    if (newestReleaseVersion !== CLIENT_VERSION) {
		Logger.warn("NOT UP TO DATE: LATEST_ONLINE_VERSION=" + newestReleaseVersion + " > " + CLIENT_VERSION + "=CLIENT_VERSION")
		Hud.ofId("version").innerHTML = `(${CLIENT_VERSION}) <u>Update!</u>`
		if (navigator.onLine) {
		    if (STRINGS.isBlank(TranslationUtil.getLanguage())) {
			forcedEnglishTranslation = true;
		    }

		    loadTranslation(TranslationUtil.getLanguage(), true)

		    let notification = new UpdateAlert("New Update! | " + newestReleaseVersion, linkify(htmlEscape(releaseNotes.split("\n").slice(1).join("\n"))).replace(/\r?\n/g, "<br>"));
		    let result = await new Promise(resolve => notification.listen(r => resolve(r)))

		    if (result) {
			await updateClient()
			return;
		    }
		} else {
		    Logger.warn("You are currently offline. Update will not be requested.")
		}
	    } else {
		Logger.log("Installed Version?: " + CLIENT_VERSION, "Latest Online Version?: " + ProgramDataUtil.get("version"))
		Hud.ofId("version").textContent = `(${CLIENT_VERSION})`
		if (ProgramDataUtil.get("version") !== CLIENT_VERSION) {
		    if (STRINGS.isBlank(TranslationUtil.getLanguage())) {
			forcedEnglishTranslation = true;
		    }
		    loadTranslation(TranslationUtil.getLanguage(), true)
		    await saveConfig()

		    let notification = new UpdateInfo("Update Complete! | " + newestReleaseVersion,
			linkify(htmlEscape(releaseNotes.split("\n").slice(1).join("\n"))).replace(/\r?\n/g, "<br>")
		    );

		    await new Promise(resolve => notification.listen(r => resolve(r)))
		}
	    }

	    Logger.log("Language (" + (Date.now() - onLoadStartTime) + "ms). Current=" + TranslationUtil.getLanguage() + " | Escaped=" + forcedEnglishTranslation)

	    if (STRINGS.isEmpty(TranslationUtil.getLanguage()) || forcedEnglishTranslation) {
		TranslationUtil.setLanguage(STRINGS.EMPTY)
		Hud.ofId("language-list").classList.remove("language-list-hide")
		Hud.ofId("language-list").classList.add("language-list-force")
		Hud.ofId("loader").appendChild(Hud.ofId("language-list"))

		let interval;
		await new Promise(resolve => interval = setInterval(() => {
		    if (TranslationUtil.getLanguage() !== STRINGS.EMPTY) {
			clearInterval(interval)
			interval = null;
			resolve()
		    }
		}, 100))

		Hud.ofId("main").appendChild(Hud.ofId("language-list"))
		Hud.ofId("language-list").classList.add("language-list-hide")
		Hud.ofId("language-list").classList.remove("language-list-force")
	    } else {
		loadTranslation(TranslationUtil.getLanguage(), true)
	    }

	    Logger.log("DDLC Check (" + (Date.now() - onLoadStartTime) + "ms).")

	    if (!await isDir(localPath + pathSeparator + "store" + pathSeparator + "ddlc")) {
		Hud.unsafe_setLoadingSubtitle(linkify(TranslationUtil.of("select_zip")))
		Hud.show("select-zip")

		let listener = async (e) => {
		    e.preventDefault();
		    if (getOSType() === OS.TYPE.MAC) {
			await sendAlertAsync("Make sure you have 'Open safe files after downloading' off if you are using Safari!")
		    }
		    await openUrl("https://ddlc.moe")
		};

		Hud.ofId("loadingsub").addEventListener("click", listener)

		while (!ddlcSelected) {
		    await new Promise(resolve => setTimeout(resolve, 1000))
		}

		Hud.ofId("loadingsub").removeEventListener("click", listener)
	    }

	    Hud.ofId("select-zip").remove();
	    Logger.log("Sync Covers (" + (Date.now() - onLoadStartTime) + "ms).")
	    Hud.setLoadingSubtitle("Loading com.ddmm.SYNC_COVERS")
	    await syncCovers()
	    Logger.log("Load Covers (" + (Date.now() - onLoadStartTime) + "ms).")
	    Hud.setLoadingSubtitle("Loading com.ddmm.LOAD_COVERS")
	    await updateCoverImages(true)
	    Logger.log("Main (" + (Date.now() - onLoadStartTime) + "ms).")
	    Hud.setLoadingSubtitle("Loading com.ddmm.MAIN")
	    gotoHomePage()
	    Logger.log("Watcher (" + (Date.now() - onLoadStartTime) + "ms).")
	    Hud.setLoadingSubtitle("Loading com.ddmm.WATCHER")
	    watch(
		event.payload.path,
		async (event) => {
		    for (const index in event.paths) {
			const path = event.paths[index];
			setTimeout(async () => {
			    if (!supportedModPackage(path) || !(await isExist(path))) return;

			    const data = await metadata(path);
			    const split = terminatePath(path).split(pathSeparator)

			    if (data.size === 0) {
				return;
			    }

			    let download = DownloadsManager.getDownload(path)
			    if (Hud.isVoid(download)) {
				download = DownloadsManager.startDownload(path, path)
			    }

			    download.setPercent(100)
			    download.setUpdateString("Finished Downloading")

			    Hud.show("alert")

			    showContainers(false)
			    alertPath = path

			    Hud.ofId("alert-size").innerText = Math.floor(data.size / 1048600).toString() + "mb";
			    Hud.ofId("alert-pth").innerText = payloadPath;
			    Hud.ofId("alert-name").textContent = split[split.length - 1].split(".")[0];
			}, 1000)
		    }
		}, {
		    delayMs: 500
		}
	    ).then(() => {
		Logger.log("Watcher Initialized")
	    })

	    Hud.setLoadingSubtitle("Finished Loading Core!")
	    Logger.log("Finished Loading Core (" + (Date.now() - onLoadStartTime) + "ms).")
	}
	try {
	    requestDirectory(event.payload.final_data).then(() => {
		gotoHomePage()
	    })
	} catch (e) {
	    Logger.log(e)
	}
    })

    await listen('closed', async (event) => {
	if (event.payload.id !== STRINGS.EMPTY) {

	    await getLauncher(event.payload.id).getFunctions().close();
	}
    });

    await listen('popup', async (event) => {
	await sendAlertAsync(event.payload.text);
    });

    await listen('substring', async (event) => {
	if (event.payload.text.includes("|ppathIdentifier|")) {
	    const url = event.payload.text.split("|ppathIdentifier|").pop().replaceAll("\\\\", "\\");
	    const downloadingObject = DownloadsManager.getDownload(url)
	    if (!Hud.isVoid(downloadingObject)) {
		downloadingObject.setUpdateString(event.payload.text.split("|ppathIdentifier|")[0])
		return
	    }
	}
	if (event.payload.text.startsWith("Extracting")) {
	    Hud.setLoadingSubtitle(event.payload.text.replace("Extracting", TranslationUtil.of("extracting")))
	} else {
	    Hud.setLoadingSubtitle(event.payload.text)
	}
    });

    // Listens For Rename Finishing

    await listen("rename_done", async (event) => {
	const oldName = event.payload.text;
	const newName = event.payload.text2;

	Logger.log(oldName + " renamed to " + newName)

	removeLauncher(oldName)
	await addMod(false, newName)
	    .then(async (e) => {
		if (e === undefined) return
		Hud.ofId("modlist").appendChild(e)
	    })
	    .catch(err => {
		Logger.warn("Failed To Add Mod: " + newName + "\n" + err)
	    })

	Hud.hide("loader")
	Hud.show("main")

	if (getLauncher(newName)) {
	    await getLauncher(newName).getFunctions().leftClick();
	}
    })

    Logger.log("Loading Drag/Drop")

    // Drag Drop Handling
    // This is for dragging and dropping images and mods

    await listen('tauri://drag-drop', async (event) => {
	let paths = event.payload.paths;
	for (const path of paths) {
	    if (supportedModPackage(path)) {
		await Logger.sendEvent("manual_download")
		DownloadsManager.startDownload(path, path)
		Hud.show("downloads-list")
		await importMod(path)
	    } else if (regexImageName(path)) {
		let dir = await readDir(localPath + pathSeparator + terminatePath("store\\images") + pathSeparator)
		await writeFile(localPath + pathSeparator + terminatePath("store\\images\\z_image-") + (dir.length + 1) + dir.length + "." + path.split(pathSeparator).pop().split(".").pop(), await readFile(path))
	    } else {
		await sendAlertAsync("Unsupported Format '" + (path.includes("\.") ? path.split("\.").pop() : "None") + "' (Supported Formats: zip, rar, rpa)")
	    }
	}
	setTimeout(async () => {
	    await updateCoverImages()
	}, 1000)
    });
}

/**
 * Called During Loading Stage;
 * Loads all connections between interactions and js
 * @param {number} onLoadStartTime
 * @returns {Promise<void>}
 */
async function setupHTMListeners(onLoadStartTime) {
    Hud.onClick("save-profile", async () => {
	Hud.hide("profile-bg")
	await saveProfile();
	Hud.hide("profile-blur")
	Hud.hide("profile-bg")
    });

    Hud.onClick("create-profile", async () => {
	let newProfile = "Default 0";

	while (Hud.exists("profile-" + newProfile)) {
	    newProfile = "Default " + (parseInt(newProfile.split(STRINGS.SPACE)[1]) + 1);
	}

	createProfile(newProfile)()
	Hud.ofId("profiles").scroll({
	    top: Hud.ofId("profiles").scrollHeight,
	    behavior: "smooth"
	})
    })

    Hud.onClick("sortlist-drop", () => {
	Hud.toggle("sortlist-menu")
    })

    DOMBatch.batchRender("sortlist-menu", (frag) => {
	for (const item in SORT_TYPE) {
	    const elem = document.createElement("header")
	    elem.classList.add("sortlist-menu-item")
	    elem.textContent = item.replaceAll("_", " ")
	    elem.addEventListener("mouseup", async () => {
		Hud.ofId("sortlist-type").textContent = elem.textContent
		activeSortingMethod = SORT_TYPE[item]
		AssetsManager.Sound.play(AssetsManager.Sound.BOOP_SOUND)
		if (Hud.ofId("search").value === STRINGS.EMPTY) resetModOrder()
	    })
	    frag.appendChild(elem)
	}
    })


    Hud.onClick("backup-profile", async () => {
	Hud.hide("profile-bg")
	Hud.hide("profile-bg")
	await saveProfile();

	Hud.hide("profile-blur")
	if (!await isDir(localPath + pathSeparator + terminatePath("store\\backup"))) {
	    await mkdir(localPath + pathSeparator + terminatePath("store\\backup"));
	}

	await writeTextFile(localPath + pathSeparator + terminatePath("store\\backup") + pathSeparator + profilePath.replaceAll("\\\\", STRINGS.EMPTY).replaceAll(pathSeparator, "/").replaceAll(pathSeparator, "/").split("/").pop() + "-_at-" + getFormattedDate() + ".ddmm.backup.json", JSON.stringify(await saveCurrentGamePath(profilePath), null, "\t"));
	await invoke("open_path", {
	    path: localPath + pathSeparator + terminatePath("store\\backup")
	})
    })

    Hud.onClick("backup-load-profile", async () => {
	// if (getOSType() === OS.TYPE.MAC) {
	//     await sendAlertAsync("Profiles are not supported in the current OS! OS.TYPE-" + getOSType().toUpperCase())
	//     return
	// }
	// create backup first -> failsafe
	let backupSelector = await open({
	    directory: false,
	    multiple: false,
	    filters: [{
		name: 'DDMM Backup Json',
		extensions: ['json']
	    }],
	    title: 'Select Backup File',
	    defaultPath: localPath + pathSeparator + terminatePath("store\\backup") + pathSeparator
	});

	Hud.hide("profile-bg")
	await saveProfile();
	if (backupSelector !== null && backupSelector !== undefined) {
	    if (!await isDir(localPath + pathSeparator + terminatePath("store\\backup"))) {
		await mkdir(localPath + pathSeparator + terminatePath("store\\backup"));
	    }
	    if (!await isDir(localPath + pathSeparator + terminatePath("store\\backup\\autosave"))) {
		await mkdir(localPath + pathSeparator + terminatePath("store\\backup\\autosave"));
	    }
	    await writeTextFile(localPath + pathSeparator + terminatePath("store\\backup\\autosave") + pathSeparator + profilePath.replaceAll("\\\\", "\\").replaceAll(pathSeparator, "/").replaceAll(pathSeparator, "/").split("/").pop() + "-_at-" + getFormattedDate() + ".ddmm.backup.json", JSON.stringify(await saveCurrentGamePath(profilePath), null, "\t"));
	    await delDir(profilePath);
	    await loadProfileData(JSON.parse(await readTextFile(backupSelector)), profilePath);
	    Logger.log(currentGameDataPath)
	    await updateProfiles(currentGameDataPath);
	    await loadCurrentProfileData(true);
	}

	Hud.hide("profile-blur")
    })

    /**
     * De-ref image viewer to prevent mem leak
     */

    Hud.ofId("view-image").onload = () => {
	deref(Hud.ofId("view-image").src);
    }

    Hud.onClick("cover-up", () => {
	if (currentEntry !== STRINGS.EMPTY) return;
	if ((currentBackgroundOffset += 5) > 100) currentBackgroundOffset = 0;
	Hud.ofId("bg").style.backgroundPositionY = ((600 - currentBackgroundMaxOffset) * (currentBackgroundOffset / 100)) + "px";
	saveConfig();
    })

    Hud.onClick("cover-down", () => {
	if (currentEntry !== STRINGS.EMPTY) return;
	if ((currentBackgroundOffset -= 5) < 0) currentBackgroundOffset = 100;
	Hud.ofId("bg").style.backgroundPositionY = ((600 - currentBackgroundMaxOffset) * (currentBackgroundOffset / 100)) + "px";
	saveConfig();
    })

    Hud.ofId("cove").addEventListener("wheel", (e) => {
	if (currentEntry !== STRINGS.EMPTY) return;
	currentBackgroundOffset += e.deltaY / 20;
	if (currentBackgroundOffset < 0) currentBackgroundOffset = 0;
	if (currentBackgroundOffset > 100) currentBackgroundOffset = 100;

	Hud.ofId("bg").style.backgroundPositionY = ((600 - currentBackgroundMaxOffset) * (currentBackgroundOffset / 100)) + "px";
	saveConfig();
    })

    Hud.onClick("load-profile", async () => {
	await loadCurrentProfileData(true)
	Hud.hide("profile-blur")
	Hud.hide("profile-bg")
    })

    Hud.ofId("input-prompt-box").addEventListener("keydown", (e) => {
	if (e.key === "Enter") {
	    saveProfileName();
	}
    })

    Hud.ofId("profile-blur").addEventListener("mouseup", (e) => {
	if (Hud.ofId("image-picker-bg").classList.contains("image-picker-visible")) {
	    Hud.ofId("image-picker-bg").classList.remove("image-picker-visible");
	    Hud.hide("profile-blur")
	}
	if (selectedProfileButton !== null) {
	    let isHovering = null;
	    for (const elm of document.getElementsByClassName("profile-button")) {
		if (elm.contains(e.target)) {
		    isHovering = elm;
		    break;
		}
	    }
	    if (isHovering !== null) {
		let moveNext = 0;
		let oldIndex = 0;
		for (const index in currentProfileData) {
		    const data = currentProfileData[index];
		    if (isHovering.id === data) {
			moveNext = parseInt(index);
		    } else if (data === selectedProfileButton.id) {
			oldIndex = parseInt(index);
		    }
		}

		Logger.log(currentProfileData)

		Logger.log("moving " + oldIndex + " to " + moveNext)
		currentProfileData = moveEntries(currentProfileData, oldIndex, moveNext);
		Logger.log(currentProfileData)
		for (const index in currentProfileData) {
		    const data = currentProfileData[index];
		    if (data === undefined || data === null || Hud.ofId(data) == null) continue;
		    Logger.log(data, index)
		    Hud.ofId(data).style.order = index;
		}
		selectedProfileButton.style.top = isHovering.getBoundingClientRect().y + "px";
		selectedProfileButton.style.left = isHovering.getBoundingClientRect().x + "px";
	    }
	    setTimeout(() => {
		const button = selectedProfileButton;
		selectedProfileButton = null;
		button.classList.add("bounce-out");
		button.classList.add("shrink")
		button.addEventListener("transitionend", () => {
		    button.remove();
		})
	    }, 0)
	}
    })

    Hud.ofId("profile-blur").addEventListener("mousemove", (e) => {
	if (selectedProfileButton !== null) {
	    let isHovering = null;
	    for (const elm of document.getElementsByClassName("profile-button")) {
		if (elm.contains(e.target)) {
		    isHovering = elm;
		    break;
		}
	    }
	    if (isHovering === null) {
		selectedProfileButton.style.top = e.pageY + "px";
		selectedProfileButton.style.left = e.pageX + "px";
	    } else {
		selectedProfileButton.style.top = isHovering.getBoundingClientRect().y + "px";
		selectedProfileButton.style.left = isHovering.getBoundingClientRect().x + "px";
	    }
	}
    })

    // Handles Horizontal Scrolling

    Hud.ofId("images").addEventListener("wheel", event => {
	if (event.deltaX === 0) {
	    event.preventDefault();
	    Hud.ofId("images").scrollBy({
		left: event.deltaY * 2,
		behavior: 'smooth'
	    });
	}
    })

    Hud.ofId("screenshots").addEventListener("wheel", event => {
	if (event.deltaX === 0) {
	    event.preventDefault();
	    Hud.ofId("screenshots").scrollBy({
		left: event.deltaY * 2,
		behavior: 'smooth'
	    });
	}
    })

    Hud.ofId("input-prompt-agree").addEventListener("mouseup", saveProfileName)
    Hud.ofId("input-prompt-cancel").addEventListener("mouseup", closeProfileRenamePrompt)

    // Opens Up A Spreadsheet Full Of DDLC Mods

    Hud.ofId("spreadsheet").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	openWebview("Doki Doki Mods Spreadsheet", "https://docs.google.com/spreadsheets/d/1lgQD8o7qhdWmrwdJjbRv3u_bwdrXmpOzaixWFzLR8r4/htmlembed?widget=false&headers=false#")
    })

    // Opens Up DDLCMods Subreddit

    Hud.ofId("reddit").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	openWebview("Doki Doki Mods Subreddit", "https://www.reddit.com/r/DDLCMods/")
    })

    Hud.ofId("select-zip").addEventListener("mouseup", async () => {
	let p = await open({
	    directory: false,
	    multiple: false,
	    filters: [{
		name: 'Zip',
		extensions: ['zip', 'rar']
	    }],
	    title: 'Select DDLC Zip File'
	});
	try {
	    Hud.setLoadingSubtitle(TranslationUtil.of("importing_zip"))
	    Hud.hide("select-zip")
	    Hud.setLoadingBar(100, true)
	    await invoke("set_ddlc_zip", {
		path: p
	    })
	    ddlcSelected = true
	    Hud.setLoadingSubtitle("Done!")
	} catch (Exception) {
	    Hud.setLoadingBar(0, false)
	    Hud.show("select-zip")
	    Hud.setLoadingSubtitle(TranslationUtil.of("select_zip"))
	}
    })

    // Opens up DokiMods

    Hud.ofId("dokimods").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	openWebview("DokiMods", "https://dokimods.me/")
    })

    // Cancels Mod Install

    Hud.ofId("cancel").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	showContainers(true)
	const download = DownloadsManager.getDownload(alertPath)
	if (!Hud.isVoid(download)) {
	    DownloadsManager.complete(alertPath)
	}
	alertPath = undefined;
	Hud.hide("alert")
    })

    // Opens Up Path Of The Mod That Is Installing

    Hud.ofId("sub3").addEventListener("mouseup", async () => {
	await invoke("open_path", {
	    path: alertPath
	})
    })

    // Accept Mod Download

    Hud.ofId("download").addEventListener("mouseup", async () => {
	if (alertPath !== undefined) {
	    AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	    Hud.hide("alert")
	    showContainers(true)
	    await Logger.sendEvent("auto_download", {
		name: alertPath.split(pathSeparator).pop()
	    })
	    Hud.show("downloads-list")
	    await importMod(alertPath)
	}
    })

    Logger.log("Loading Loading Screen")

    Hud.show("loader")
    Hud.hide("main")
    Hud.setLoadingSubtitle("Installing DDLC-Vanilla (If nothing happens after 20s, please restart the program)")

    Hud.ofId("update").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	await launchDesktop()
    })

    Hud.ofId("play").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY) {
	    await getLauncher(currentEntry).getFunctions().open();
	}
    })

    Hud.ofId("version").addEventListener("mouseup", async _ => {
	await launchDesktop()
    })

    Hud.ofId("cover-last").addEventListener("mouseenter", () => {
	mouseCoverAvailable = true
    })

    Hud.ofId("cover-last").addEventListener("mouseleave", () => {
	mouseCoverAvailable = false
    })

    Hud.ofId("image-picker-cancel").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BOOP_SOUND)
		coverModifiesBackground = false
	Hud.hide("profile-blur")
	Hud.ofId("image-picker-bg").classList.remove("image-picker-visible");
    })

    Hud.ofId("cove").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY && !mouseCoverAvailable) {
	    await getLauncher(currentEntry).getFunctions().onFavorite()
	}
    })

    Hud.ofId("delete").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY) {
	    let confirmed = await sendConfirmationAsync("Are you sure you want to delete '" + getLauncher(currentEntry).getFunctions().location + "' and its data?")
	    if (confirmed) {
		showContainers(false)
		await invoke("delete_path", {
		    path: getLauncher(currentEntry).getFunctions().location
		});
		getLauncher(currentEntry).getFunctions().item.remove();
		deleteLauncher(currentEntry);
		showContainers(true)
		gotoHomePage()
	    }
	}
    })

    Hud.ofId("path").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY) {
	    await getLauncher(currentEntry).getFunctions().path();
	}
    })

    Hud.ofId("pill-files").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY) {
	    await getLauncher(currentEntry).getFunctions().path();
	}
    })

    Hud.ofId("reset-save").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY) {
	    let final = getLauncher(currentEntry).getFunctions().absolute_location;
	    let path = final + pathSeparator + terminatePath(terminatePath("game\\scripts.rpa"));
	    if (!await isExist(path)) {
		path = final + pathSeparator + terminatePath(terminatePath("game\\options.rpyc"));
		if (!await isExist(path)) {
		    Logger.warn("No save found!")
		    await sendAlertAsync("No save found!")
		    return;
		}
	    }
	    let loc = await invoke("rpa_data", {
		path: path,
		out: final,
		option: "save_directory"
	    })
	    let loc2 = final + pathSeparator + "game" + pathSeparator + "saves"
	    let data = false
	    if (await isExist(loc2)) {
		data = (await readDir(loc2)).length !== 0
	    }
	    if (loc !== STRINGS.EMPTY || data) {
		let confirmation = await sendConfirmationAsync("Are you sure you want to delete your save (" + loc + (data ? " & " + loc2 : STRINGS.EMPTY) + ")? This will delete all your progress and will not restore it.")
		if (confirmation) {
		    await resetModData(loc)
		}
		currentSavePath = loc + "|" + (data ? loc2 : STRINGS.EMPTY);
	    } else {
		await sendAlertAsync("Unknown Save Data Location!")
	    }

	}

    })

    Hud.ofId("delete-save").addEventListener("mouseup", async () => {
	if (currentEntry !== STRINGS.EMPTY) {
	    Hud.show("profile-blur")

	    let absoluteLocation = getLauncher(currentEntry).getFunctions().absolute_location;
	    let scriptsPath = absoluteLocation + pathSeparator + terminatePath("game\\scripts.rpa");
	    if (!await isExist(scriptsPath)) {
		scriptsPath = absoluteLocation + pathSeparator + terminatePath("game\\options.rpyc");
		if (!await isExist(scriptsPath)) {
		    Logger.warn("No save found!")
		    await sendAlertAsync("No save found!")
		    return;
		}
	    }

	    /**
	     * @type {string}
	     */
	    const renpySaveDataLocation = await invoke("rpa_data", {
		path: scriptsPath,
		out: absoluteLocation,
		option: "save_directory"
	    })

	    const modName = await invoke("rpa_data", {
		path: scriptsPath,
		out: absoluteLocation,
		option: "config.name"
	    })

	    const localDataLocation = absoluteLocation + pathSeparator + "game" + pathSeparator + "saves"
	    const backupDataLocation = localPath + pathSeparator + terminatePath("store\\save_data_secondary")
	    let backupDataName = STRINGS.isBlank(modName) ? backupDataLocation + pathSeparator + currentEntry : modName + "_DDMM_data"
	    let canUseBackupLocation = false

	    Logger.log(localDataLocation, backupDataLocation, renpySaveDataLocation, modName)

	    if (STRINGS.isBlank(renpySaveDataLocation)) {
		let secondary_name = backupDataName.split(pathSeparator).pop()
		if (secondary_name.match(/[<>:"/\\|?*\u0000-\u001F]|[. ]$/g) || secondary_name.match(/^(con|prn|aux|nul|com\d|lpt\d)$/i)) {
		    secondary_name = secondary_name.replace(/[<>:"/\\|?*\u0000-\u001F]|[. ]$/gi, STRINGS.EMPTY)
		    secondary_name = secondary_name.replace(/^(con|prn|aux|nul|com\d|lpt\d)$/gi, STRINGS.EMPTY)
		    let comps = backupDataName.split(pathSeparator)
		    comps.pop()
		    backupDataName = comps.join(pathSeparator) + pathSeparator + secondary_name
		}

		Logger.warn(backupDataName)
		canUseBackupLocation = await isExist(backupDataName)

		if (!await isExist(backupDataLocation)) {
		    await mkdir(backupDataLocation)
		}

		if (await isExist(localDataLocation)) {
		    canUseBackupLocation = canUseBackupLocation || (await readDir(localDataLocation)).length !== 0
		}
	    } else {
		for (const e of WARN_GENERIC_DATA_PATHS) {
		    if (renpySaveDataLocation.endsWith(e)) {
			await sendAlertAsync("This mod uses a generic save folder name '" + e + "'. Mod data will be shared across mods with the same generic config folder. Consider making a profile with that name and loading it every time you play.")
		    }
		}
	    }

	    Logger.log(renpySaveDataLocation, canUseBackupLocation)

	    if (!STRINGS.isBlank(renpySaveDataLocation) || canUseBackupLocation) {
		const finalSaveDataLocation = STRINGS.isBlank(renpySaveDataLocation) ? backupDataName : renpySaveDataLocation

		if (!await isExist(finalSaveDataLocation)) {
		    await mkdir(finalSaveDataLocation)
		}

		Hud.show("profile-blur")
		await updateProfiles(finalSaveDataLocation)
	    } else {
		Hud.hide("profile-blur")
		await sendAlertAsync("Unknown Save Data Location!")
	    }

	}
    })

    Hud.ofId("modlist").addEventListener("click", async (e) => {
	let target = e.target;
	if (target.nodeName === "SPAN") {
	    target = target.parentElement;
	}
	if (!Hud.isVoid(target)) {
	    const id = target.id;
	    if (!id.startsWith("mod-")) return;

	    const realId = id.substring(4)
	    if (realId === currentEntry) return;

	    const launcher = getLauncher(realId)
	    if (Hud.isVoid(launcher)) return;

	    await launcher.getFunctions().leftClick();
	}
    })

    Hud.ofId("extract").addEventListener("mouseup", async () => {
	// if (getOSType() === OS.TYPE.MAC) {
	//     await sendAlertAsync("Profiles are not supported in the current OS! OS.TYPE-" + getOSType().toUpperCase())
	//     return
	// }
	if (currentEntry !== STRINGS.EMPTY) {
	    let final = getLauncher(currentEntry).getFunctions().absolute_location + pathSeparator + terminatePath("game\\scripts.rpa");
	    Logger.log(final)
	    Hud.setLoadingSubtitle("Extracting (This will take 20-40s)")
	    Hud.show("loader")
	    Hud.hide("main")
	    if (await isExist(final)) {
		await invoke("extract_game_script", {
		    path: final,
		    out: getLauncher(currentEntry).getFunctions().absolute_location + pathSeparator + "deobf"
		})
		await invoke("open_path", {
		    path: getLauncher(currentEntry).getFunctions().absolute_location + pathSeparator + "deobf"
		})
	    } else {
		await sendAlertAsync("No game script found!")
	    }

	    await getLauncher(currentEntry).getFunctions().leftClick()
	    Hud.hide("loader")
	    Hud.show("main")
	}
    })

    Hud.ofId("modtitle").addEventListener("focusin", async () => {
	if (STRINGS.isBlank(currentEntry)) {
	    Hud.ofId("modtitle").value = currentUserName
	} else {
	    Hud.ofId("modtitle").value = getLauncher(currentEntry).getFunctions().getName();
	}
    })

    Hud.ofId("modtitle").addEventListener("keydown", async (event) => {
	if (event.key === "Enter") {
	    Hud.ofId("modtitle").blur()
	    Hud.ofId("modtitle").scrollTo({
		left: 0,
		behavior: "smooth"
	    })
	}
    })

    Hud.ofId("modtitle").addEventListener("blur", async () => {
	Hud.ofId("modtitle").scrollTo({
	    left: 0
	});
	if (currentEntry !== STRINGS.EMPTY) {
	    await renameMod()
	} else {
	    const name = Hud.ofId("modtitle").value;
	    if (name.includes(TranslationUtil.of("greet")) || STRINGS.isBlank(name)) {
		gotoHomePage()
		return;
	    }
	    currentUserName = name
	    await Logger.sendEvent("set_user_name", {
		name: currentUserName
	    })
	    await saveConfig()
	    gotoHomePage()
	}
    })

    Hud.ofId("options").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	gotoHomePage()
    })

    Hud.ofId("cover-last").addEventListener("mouseup", async () => {
		if (Hud.isVoid(currentEntry)) {
			showCoversScreen(true)
		} else {
			const listener = new CustomizeListener()
			let customize;
			listener.onCover = () => showCoversScreen(false)
			listener.onBackground = () => showCoversScreen(true)
			listener.onResetBackground = () => {
				coverModifiesBackground = true
				getLauncher(currentEntry).getFunctions().setCover(-1)
				coverModifiesBackground = false
				customize.close()
			}
			customize = new Customize(getLauncher(currentEntry).getFunctions().getName(), listener)
		}
    })

    Hud.ofId("discord-show").addEventListener("mouseup", async () => {
	await openUrl(PROGRAM_DISCORD)
    })

    Hud.ofId("settings-show").addEventListener("mouseup", async () => {
	new OptionsPanel()
    })

    Hud.ofId("close").addEventListener("mouseup", async () => {
	exitProgram()
    })

    Hud.ofId("view-background").addEventListener("mouseup", async () => {
	Hud.ofId("view-image").classList.remove("zoom")
	Hud.hide("view-background")
    })

    Hud.ofId("min").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	await invoke("minimize");
    })

    Hud.ofId("downloads-show").addEventListener("mouseup", async () => {
	Hud.toggle("downloads-list")
	Hud.ofId("language-list").classList.add("language-list-hide");
    })

    Hud.ofId("source").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	await requestDirectory();
    })

    /**
     * Search Feature
     */

    Hud.ofId("search").addEventListener("input", async (event) => {
	if (STRINGS.isBlank(event.target.value) && lastInputLength > 0) {
	    resetModOrder()
	    lastInputLength = 0;
	    return;
	} else if (STRINGS.isEmpty(event.target.value)) {
	    return
	}

	const lowercaseInput = event.target.value.toLowerCase();
	const inputLength = lowercaseInput.length;
	const ignoreHidden = inputLength > lastInputLength;
	let names = []

	for (const index in getLaunchers()) {
	    const element = getLauncher(index).getFunctions();

	    if (ignoreHidden && element.item.classList.contains("hide2")) {
		continue;
	    }

	    element.item.classList.add("hide2")
	    names.push(index)
	}

	const fzf_list = new Fzf(names)
	const entries = fzf_list.find(lowercaseInput)

	entries.forEach(e => getLauncher(e.item).getFunctions().item.classList.remove("hide2"))

	lastInputLength = inputLength;
    })

    for (const language in TRANSLATION_TABLE) {
	const translation = TRANSLATION_TABLE[language]
	const button = document.createElement("button")
	const flag = document.createElement("img")
	const name = document.createElement("span")

	button.classList.add("language-button-list")
	flag.classList.add("language-flag-list")
	name.classList.add("language-text-list")

	flag.src = await getImage("Flags/" + translation.metadata.flag)
	name.textContent = translation.metadata.name

	button.appendChild(flag)
	button.appendChild(name)

	button.addEventListener("mouseup", async () => {
	    let old = TranslationUtil.getLanguage();
	    loadTranslation(language, STRINGS.isEmpty(old))
	    if (!STRINGS.isEmpty(old)) {
		saveConfig().then(_ => {
		})
	    }
	})

	Hud.ofId("language-list").appendChild(button)
    }

    Hud.ofId("language").addEventListener("mouseup", async () => {
	Hud.ofId("language-list").classList.toggle("language-list-hide")
	Hud.hide("downloads-list")
    })

    Hud.ofId("tutorial-no").addEventListener("mouseup", async () => {
	if (tutorialPointer != null) {
	    tutorialPointer.remove()
	    tutorialPointer = null;
	}
	isTutorialComplete = true
	Hud.ofId("warn").remove()
	await saveConfig()
    })

    Hud.ofId("tutorial").addEventListener("mouseup", async () => {
	Hud.ofId("warn").classList.add("tutorial-active")
	Hud.ofId("tutorial").textContent = TranslationUtil.of("next")
	Hud.ofId("tutorial-no").textContent = TranslationUtil.of("cancel")
	if (tutorialStep >= 4 && STRINGS.isEmpty(currentEntry)) {
	    if (tutorialPointer == null) {
		tutorialPointer = document.createElement("div")
		tutorialPointer.classList.add("tutorial-pointer")
		Hud.ofId("main").appendChild(tutorialPointer)
	    }
	    tutorialPointer.style.width = Hud.getBoundingBoxOf("modlist").width + "px";
	    tutorialPointer.style.height = Hud.getBoundingBoxOf("modlist").height + "px";
	    tutorialPointer.style.borderRadius = "10px"
	    tutorialPointer.style.top = (Hud.getBoundingBoxOf("modlist").y + (Hud.getBoundingBoxOf("modlist").height / 2)) + "px"
	    tutorialPointer.style.left = (Hud.getBoundingBoxOf("modlist").x + (Hud.getBoundingBoxOf("modlist").width / 2)) + "px"
	    Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(4).of("title");
	    Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(4).of("context");
	    await sendAlertAsync(TranslationUtil.sub("tutorial").of("select"))
	    return
	}
	tutorialStep++;
	switch (tutorialStep) {
	    case 1:
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(1).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(1).of("context");
		break;
	    case 2:
		if (tutorialPointer == null) {
		    tutorialPointer = document.createElement("div")
		    tutorialPointer.classList.add("tutorial-pointer")
		    tutorialPointer.style.top = (Hud.getBoundingBoxOf("themeselect").y + (Hud.getBoundingBoxOf("themeselect").height / 2)) + "px"
		    tutorialPointer.style.left = (Hud.getBoundingBoxOf("themeselect").x + (Hud.getBoundingBoxOf("themeselect").width / 2)) + "px"

		    Hud.ofId("main").appendChild(tutorialPointer)
		}
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(2).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(2).of("context");
		break;
	    case 3:
		if (tutorialPointer == null) {
		    tutorialPointer = document.createElement("div")
		    tutorialPointer.classList.add("tutorial-pointer")
		    Hud.ofId("main").appendChild(tutorialPointer)
		}
		tutorialPointer.style.width = Hud.getBoundingBoxOf("covers").width + "px";
		tutorialPointer.style.height = Hud.getBoundingBoxOf("covers").height + "px";
		tutorialPointer.style.borderRadius = "10px"
		tutorialPointer.style.top = (Hud.getBoundingBoxOf("covers").y + (Hud.getBoundingBoxOf("covers").height / 2)) + "px"
		tutorialPointer.style.left = (Hud.getBoundingBoxOf("covers").x + (Hud.getBoundingBoxOf("covers").width / 2)) + "px"
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(3).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(3).of("context");
		break;
	    case 4:
		if (tutorialPointer == null) {
		    tutorialPointer = document.createElement("div")
		    tutorialPointer.classList.add("tutorial-pointer")
		    Hud.ofId("main").appendChild(tutorialPointer)
		}
		tutorialPointer.style.width = Hud.getBoundingBoxOf("reddit").width + "px";
		tutorialPointer.style.height = Hud.getBoundingBoxOf("reddit").height + "px";
		tutorialPointer.style.borderRadius = "10px"
		tutorialPointer.style.top = (Hud.getBoundingBoxOf("reddit").y + (Hud.getBoundingBoxOf("reddit").height / 2)) + "px"
		tutorialPointer.style.left = (Hud.getBoundingBoxOf("reddit").x + (Hud.getBoundingBoxOf("reddit").width / 2)) + "px"
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(4).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(4).of("context");
		break;
	    case 5:
		if (tutorialPointer == null) {
		    tutorialPointer = document.createElement("div")
		    tutorialPointer.classList.add("tutorial-pointer")
		    Hud.ofId("main").appendChild(tutorialPointer)
		}
		tutorialPointer.style.width = Hud.getBoundingBoxOf("cove").width + "px";
		tutorialPointer.style.height = Hud.getBoundingBoxOf("cove").height + "px";
		tutorialPointer.style.borderRadius = "10px"
		tutorialPointer.style.top = (Hud.getBoundingBoxOf("cove").y + (Hud.getBoundingBoxOf("cove").height / 2)) + "px"
		tutorialPointer.style.left = (Hud.getBoundingBoxOf("cove").x + (Hud.getBoundingBoxOf("cove").width / 2)) + "px"
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(5).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(5).of("context");
		break;
	    case 6:
		if (tutorialPointer == null) {
		    tutorialPointer = document.createElement("div")
		    tutorialPointer.classList.add("tutorial-pointer")
		    Hud.ofId("main").appendChild(tutorialPointer)
		}
		tutorialPointer.style.width = Hud.getBoundingBoxOf("modtitle").width + "px";
		tutorialPointer.style.height = Hud.getBoundingBoxOf("modtitle").height + "px";
		tutorialPointer.style.borderRadius = "10px"
		tutorialPointer.style.top = (Hud.getBoundingBoxOf("modtitle").y + (Hud.getBoundingBoxOf("modtitle").height / 2)) + "px"
		tutorialPointer.style.left = (Hud.getBoundingBoxOf("modtitle").x + (Hud.getBoundingBoxOf("modtitle").width / 2)) + "px"
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(6).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(6).of("context");
		break;
	    case 7:
		if (tutorialPointer == null) {
		    tutorialPointer = document.createElement("div")
		    tutorialPointer.classList.add("tutorial-pointer")
		    Hud.ofId("main").appendChild(tutorialPointer)
		}
		tutorialPointer.style.width = Hud.getBoundingBoxOf("modinfo").width + "px";
		tutorialPointer.style.height = Hud.getBoundingBoxOf("modinfo").height + "px";
		tutorialPointer.style.borderRadius = "10px"
		tutorialPointer.style.top = (Hud.getBoundingBoxOf("modinfo").y + (Hud.getBoundingBoxOf("modinfo").height / 2)) + "px"
		tutorialPointer.style.left = (Hud.getBoundingBoxOf("modinfo").x + (Hud.getBoundingBoxOf("modinfo").width / 2)) + "px"
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(7).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(7).of("context");
		break;
	    default:
		if (tutorialPointer != null) {
		    tutorialPointer.remove()
		    tutorialPointer = null;
		}
		Hud.ofId("tutorial").remove()
		Hud.ofId("tutorial-no").style.width = "85%"
		Hud.ofId("tutorial-no").textContent = TranslationUtil.of("end")
		Hud.ofId("tutorial-title").textContent = TranslationUtil.sub("tutorial").sub(8).of("title");
		Hud.ofId("tutorial-context").textContent = TranslationUtil.sub("tutorial").sub(8).of("context");
		break;
	}
    })

    Hud.ofId("themeselect").addEventListener("mouseup", async (e) => {
	let next = CLIENT_THEME_ENUM.indexOf(ProgramDataUtil.get("theme")) + (e.button === 0 ? 1 : -1);
	if (next > CLIENT_THEME_ENUM.length - 1) {
	    next = 0;
	}
	if (next < 0) {
	    next = CLIENT_THEME_ENUM.length - 1;
	}
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	await setTheme(CLIENT_THEME_ENUM[next], false);
    })

    Hud.ofId("importimage").addEventListener("mouseup", async () => {
	await invoke("open_path", {
	    path: localPath + pathSeparator + terminatePath("store\\images")
	})
    })

    Hud.ofId("import").addEventListener("mouseup", async () => {
	AssetsManager.Sound.play(AssetsManager.Sound.BEEP_SOUND)
	await importMod();
    })

    Logger.log("Finished Loading Listeners (" + (Date.now() - onLoadStartTime) + "ms).")
    Logger.log("Loading Intervals.")

    setInterval(mainTicker, Units.MillisMap.SECOND)
    setInterval(sendKeepAlive, Units.MillisMap.MINUTE * 5)

    Hud.ofId("pin-holder").addEventListener("mousedown", async () => {
	if (getLauncher(currentEntry)) {
	    pinDragging = true;
	    pinDragStart = Date.now();
	}
    })

    Hud.ofId("pin-holder").addEventListener("mousemove", async (x) => {
	if (currentEntry !== STRINGS.EMPTY && pinDragging) {
	    const absx = Hud.getBoundingBoxOf("container").x;
	    const absy = Hud.getBoundingBoxOf("container").y;
	    Hud.ofId("pin-holder").style.left = x.clientX - absx + "px";
	    Hud.ofId("pin-holder").style.top = x.clientY - absy + "px";
	    Hud.ofId("pin-holder").classList.add("pin-holder-drag")
	    Hud.hide("pin-pinned")
	    Hud.ofId("pin-unpinned").classList.add("pin-unpinned-heart")
	    Hud.show("pin-unpinned")
	}
    })

    Hud.ofId("pin-holder").addEventListener("mouseup", async (mouse) => {
	pinDragging = false;
	Hud.ofId("pin-holder").classList.remove("pin-holder-drag")

	if (getLauncher(currentEntry)) {
	    if (Date.now() - pinDragStart < 150) {
		Hud.ofId("pin-holder").style.removeProperty("left")
		Hud.ofId("pin-holder").style.removeProperty("top")
		await getLauncher(currentEntry).getFunctions().setPinned()
	    } else {
		const minX = Hud.getBoundingBoxOf("cove").x;
		const minY = Hud.getBoundingBoxOf("cove").y;
		const maxX = minX + Hud.getBoundingBoxOf("cove").width;
		const maxY = minY + Hud.getBoundingBoxOf("cove").height;

		if (mouse.clientX >= minX && mouse.clientX <= maxX && mouse.clientY >= minY && mouse.clientY <= maxY) {
		    await getLauncher(currentEntry).getFunctions().setPinned(true)
		} else {
		    Hud.ofId("pin-holder").style.removeProperty("left")
		    Hud.ofId("pin-holder").style.removeProperty("top")
		    await getLauncher(currentEntry).getFunctions().setPinned(false)
		}
	    }
	}
    })

    /**
     * Shortcut to get the current logs
     */

    document.addEventListener("keydown", async (input) => {
	if (input.key === "L" && input.shiftKey && input.ctrlKey) {
	    const logsPath = localPath + pathSeparator + "store" + pathSeparator + "logs"
	    const logs = await Optional.readDir(logsPath)
	    if (logs.isSome()) {
		const files = await logs.getResult()
		const file = files[files.length - 1]
		Logger.log("Latest log file: " + file.name)
		await invoke("open_path", {
		    path: logsPath + pathSeparator + file.name
		})
	    } else {
		Logger.warn("No logs found.")
	    }
	}
    })
}

/**
 * Called During Loading Stage;
 * Sets up the observer
 * @param {number} onLoadStartTime
 * @returns {Promise<void>}
 */

async function setupObserver(onLoadStartTime) {
    // Used for sidebar animations

    observer = new IntersectionObserver((entries) => {
	if (observerAwait) return
	let toRemove = []
	let toAdd = []
	entries.forEach(entry => {
	    if (entry.isIntersecting) {
		toAdd.push(entry.target)
	    } else {
		toRemove.push(entry.target)
	    }
	});
	observerAwait = true;
	requestAnimationFrame(() => {
	    for (const entry of toAdd) {
		entry.classList.add("sidevisible")
	    }
	    for (const entry of toRemove) {
		entry.classList.remove("sidevisible")
	    }
	    observerAwait = false;
	})
    })

    // Initiates Sidebar Animations

    document.querySelectorAll(".sidebutton2").forEach(element => observer.observe(element));
    Logger.log("Finished Loading Observers. Took " + (Date.now() - onLoadStartTime) + "ms.")
}

/**
 * If you're staying on latest, this is where messages are handled
 * @param {string} alertText
 * @param {string} header
 */

function sendAlert(alertText, header = "Hey!") {
    new Notification(header, alertText);
}

function sendAlertAsync(alertText, header = "Hey!") {
    let notification = new Notification(header, alertText);
    return new Promise((resolve) => {
	notification.listen((v) => resolve(v))
    })
}

function sendConfirmationAsync(alertText, header = "Hey!") {
    let notification = new Notification(header, alertText, true);
    return new Promise((resolve) => {
	notification.listen((v) => resolve(v))
    })
}


/**
 * Called Upon DOM On-Load
 * @example ```javascript
 * document.addEventListener('DOMContentLoaded', onLoad);
 * ```
 * @returns {Promise<void>}
 */

async function onLoad() {
    const onLoadStartTime = Date.now();

    Logger.log("Initializing Launcher.");

    PreventDefaults.init()
    OSUtil.init()
    ProgramDataUtil.init()
    await TestSuite.runUponInit()

    Logger.log("Initializing Listeners. (" + (Date.now() - onLoadStartTime) + "ms).");

    await setupIPCListeners(onLoadStartTime)
    await setupHTMListeners(onLoadStartTime)
    await setupObserver(onLoadStartTime)

    await getCurrentWindow().onFocusChanged(async (
	{payload: isFocused}
    ) => {
	onWindowFocusChanged(isFocused)
	if (isFocused) {
	    SeasonsManager.focus(CURRENT.SEASON)
	} else {
	    SeasonsManager.unfocus(CURRENT.SEASON)
	}
    });

    Logger.log("Finished Loading PT. 1 (" + (Date.now() - onLoadStartTime) + "ms).")
    Hud.setLoadingSubtitle("Waiting For Backend Response")
    await invoke("request_path")

    WaitInterval.waitFor(async (resolve) => {
	if (!loadingStage2) {
	    await invoke("request_path")
	} else {
	    Logger.log("Loading Part 2 Started.")
	    resolve()
	}
    }, 2000)

}

previous_app = createApp(App)
previous_app.mount("#app");

document.addEventListener('DOMContentLoaded', onLoad);
