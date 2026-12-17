import {isDir} from "tauri-plugin-fs-pro-api";
import {BaseDirectory, readDir} from "@tauri-apps/plugin-fs";
import {pathSeparator} from "./FileSystem";
import ConfigDataHelper from "./ConfigDataHelper";
import {DDLC_FOLDER_NAME} from "../Constants";
import TestSuite from "../manager/TestSuite";

class Option {
    #content = null;
    #result = null;

    /**
     * @param content
     * @param {function} validify
     */

    constructor(content, validify = () => true) {
	if (content === null) {
	    return;
	}

	const validResult = validify.call(this);
	if (validResult !== null && validResult !== undefined) {
	    this.#content = content;
	    this.#result = validResult;
	}
    }

    /**
     * @return {boolean}
     */
    isSome() {
	return this.#content !== null && this.#result !== null;
    }

    getInput() {
	if (this.isNone()) {
	    throw new Error("Cannot get value of None");
	}

	return this.#content
    }

    getResult() {
	if (this.isNone()) {
	    throw new Error("Cannot get value of None");
	}

	return this.#result
    }

    isNone() {
	return !this.isSome();
    }
}

class ReadDirOption extends Option {
    #readDirPromise;

    constructor(content) {
        super(content);
	if (super.isSome()) {
	    this.#readDirPromise = new Promise(async (resolve) => {
		const data = readDir(super.getInput());
		resolve(data);
	    });
	}
    }

    /**
     * @return Promise<DirEntry[]>
     */
    async getResult() {
	if (super.isNone()) {
	    throw new Error("Cannot get value of None");
	}

	return await this.#readDirPromise;
    }
}

export default class Optional {
    /**
     * @param {string} path
     * @returns {Promise<ReadDirOption>}
     */
    static async readDir(path) {
	const isPathValid = await isDir(path);
	if (isPathValid) {
	    return new ReadDirOption(path);
	} else {
	    return new ReadDirOption(null);
	}
    }

    /**
     * @param {string} path
     * @returns {Promise<Object.<string, DirEntry[]>>}
     */
    static async batchReadDir(path) {
	const isPathValid = await isDir(path);
	if (isPathValid) {
	    return new Promise(async resolve => {
		const children = await (await this.readDir(path)).getResult()
		const names = []
		for (const child of children) {
		    if (!child.isDirectory) continue
		    names.push(child.name)
		}
		const results = await Promise.all(names.map(p => readDir(path + pathSeparator + (
		    ConfigDataHelper.extendedFolderCache.has(p) ? p + pathSeparator + DDLC_FOLDER_NAME : p
		))))

		resolve(
		    Object.fromEntries(names.map((d, i) => [d, results[i]]))
		)
	    })
	} else {
	    return new Promise(resolve => {
		resolve({})
	    })
	}
    }

    static of(content) {
	return new Option(content);
    }

    /**
     * WILL NOT WORK WITH ASYNC FUNCTIONS!
     * @param content
     * @param {() => *} isValid
     * @return {Option}
     */

    static validOf(content, isValid = () => true) {
	return new Option(content, isValid);
    }

    /**
     * @param content
     * @param {() => Promise<*>} isValid
     * @return {Option}
     */

    static async asyncValidOf(content, isValid = async () => true) {
	if (content !== null && content !== undefined) {
	    const contentResult = await isValid.call(this)
	    return new Option(content, () => contentResult);
	} else {
	    return new Option(null);
	}
    }

    static none() {
	return new Option(null);
    }
}