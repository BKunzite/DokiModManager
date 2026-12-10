import HTMLHelper from "../utils/HTMLHelper";
import Logger from "../utils/Logger";
import {CURRENT_BRANCH, getLatest} from "../VersionHandler";
import BRANCHES from "../enum/BRANCHES";
import {formatModName, formattedHtmlEscape, htmlEscape} from "../utils/TextUtil";
import {getOSType} from "../utils/OSUtil";

export const MOD_DOWNLOAD_LIST = import.meta.glob('../../assets/TestSuite/*.json', {eager: true})["../../assets/TestSuite/ModDownloadList.json"].default;

let isActive = false

class TestSuite {
    isActive() {
	return isActive
    }

    setActive(active) {
	isActive = active
    }

    async runUponInit() {
	if (CURRENT_BRANCH !== BRANCHES.DEV.PUBLIC) return
	this.assertOutput("htmlEscape.breakLine","<br>", htmlEscape, "&lt;br&gt;")
	this.assertOutput("formattedHtmlEscape.newLine", "\n", formattedHtmlEscape, "<br>")
	this.assertOutput("formatModName.basic", "ddlc-DDMM_TEST-Renpy7Mod", formatModName, "DDMM TEST")
	this.assertNotEq("osutil.getOsType", getOSType(), undefined)
	this.assertEq("latest-version.github", (await getLatest()).includes("\n"), true)
    }

    assertOutput(funcName, input, func, expectedOutput) {
	const realOutput = func.call(this, input)
	if (realOutput === expectedOutput) {
	    Logger.warn("Function Test '" + funcName + "' Passed! {\n\tExpected '" + expectedOutput + "'\n\tWith Input '" + input + "'\n\tGot '" + realOutput + "'\n}")
	} else {
	    Logger.error("Function Test '" + funcName + "' Failed! {\n\tExpected '" + expectedOutput + "'\n\tWith Input '" + input + "'\n\tGot '" + realOutput + "'\n}")
	    throw new Error("Failed test(s).")
	}
    }

    assertEq(funcName, realOutput, expectedOutput) {
	if (realOutput === expectedOutput) {
	    Logger.warn("Value Test '" + funcName + "' Passed! {\n\tExpected '" + expectedOutput + "'\n\tGot '" + realOutput + "'\n}")
	} else {
	    Logger.error("Value Test '" + funcName + "' Failed! {\n\tExpected '" + expectedOutput + "'\n\tGot '" + realOutput + "'\n}")
	    throw new Error("Failed test(s).")
	}
    }

    assertNotEq(funcName, realOutput, unexpectedOutput) {
	if (realOutput !== unexpectedOutput) {
	    Logger.warn("!Value Test '" + funcName + "' Passed! {\n\tExpected Not '" + unexpectedOutput + "'\n\tGot '" + realOutput + "'\n}")
	} else {
	    Logger.error("!Value Test '" + funcName + "' Failed! {\n\tExpected Not '" + unexpectedOutput + "'\n\tGot '" + realOutput + "'\n}")
	    throw new Error("Failed test(s).")
	}
    }

    /**
     *
     * @return {{modname: string}}
     */
    getModDownloadList() {
	return MOD_DOWNLOAD_LIST["links"]
    }

    async timeFunction(tag, func) {
	const start = performance.now()
	let value = await func();
	const end = performance.now()

	Logger.info("Function " + tag + " took " + (end - start) + " ms.")

	return value
    }
}

export default new TestSuite()