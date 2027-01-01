import { loadEditor, update } from "..";
import { block, unblock } from "../component/backdrop";
import { PROJECT, updateName } from "../projects";
import { Schema, MSchema } from "./editor";
import { updatePanels, findSchema, load } from "./load";
import { OMap, set, get, del, has, simplify, keys } from "./wrapper";
import { setShown } from "./truncate";
import { omitDefaults } from "./defaults";
import { planWrap } from "./wrap";

import "./api";

export function traceItem(target: HTMLElement, id: string): [string, string][] {
    // Locate data path by backtracking through the html tree
    const path = [];

    // Start by tracing a path to the root
    let t = target;
    let tid;
    do {
        while (!t.hasAttribute("jtype")) t = t.parentElement;

        const type = t.getAttribute("jtype");
        tid = t.getAttribute("jid");
        path.push([type, tid ?? id]);

        t = t.parentElement;
    } while (tid);
    path[path.length-1][1] = PROJECT.active;

    return path;
}

export const JSONED = {
    nosave: false as boolean,

    htmls: {} as {[key: string]: string},
    schemas: {} as {[id: string]: Schema},

    mschemas: {} as {[id: number]: MSchema},

    updateName: updateName,
    updateNamespace(target: HTMLInputElement) {
        if (!target.value.trim()) target.value = "my_pack";
    },

    refresh() {
        loadEditor(PROJECT.type, null);
    },

    findData(target: HTMLElement, id: string): [any, string] {
        const path = traceItem(target, id);

        // Go through that path to find the data we need
        let d = PROJECT.parent;

        for (let i = path.length - 1; i >= 1; i--) {
            const [type, k] = path[i];
            if (type == "or") {
                // Or types simply pass on their index to the next guy, so long as this "or" is not the last item in the path.
                path[i-1][1] = k;
                continue;
            } else if (type == "more") {
                // More types are simply ignored
                continue;
            }

            if (!Array.isArray(d) && !has(d, k)) {
                // We are trying to find a value that doesn't exist yet, so we need to make it
                switch (type) {
                    case "list":
                    case "tuple":
                        set(d, k, []);
                        update();
                        break;
                    case "object":
                        set(d, k, {});
                        update();
                        break;
                }
            }

            d = get(d, k);
        }

        return [d, path[0][1]];
    },
    setData(target: HTMLElement, val: any, id: string, y: any = false) {
        const [d, k] = JSONED.findData(target, PROJECT.aid);

        let tval = val;
        if (target.tagName == "SELECT") {
            const i = val.indexOf("-");
            const type = val.substring(0, i);
            const v = val.substring(i+1);

            switch (type) {
                case "number": tval = parseFloat(v); break;
                case "string": tval = v; break;
                case "boolean": tval = v === "true"; break;
                case "object": tval = v === "null" ? null : undefined; break;
                case "undefined": tval = undefined; break;
                default: throw Error(`Tried to set invalid value of enum "${val}"`);
            }
        } else {
            // Because empty strings are barely ever useful to us, if a field is empty we actually delete it instead of storing it
            if (tval === "" || y === false && tval === false) tval = undefined;
        }
        const dd = target.getAttribute("data-d");
        if (dd !== null && tval !== undefined && omitDefaults(id) && !Array.isArray(d) && !target.closest(".nlist") && !target.closest(".field")?.hasAttribute("data-req")) {
            if (target.tagName == "SELECT" ? val === dd : typeof tval == "number" ? tval === Number(dd) : String(tval) === dd) tval = undefined;
        }

        if (Array.isArray(d) && tval === undefined) tval = "";
        const wrap = target.tagName == "SELECT" && y !== false && d && typeof d == "object" && !Array.isArray(d) ? planWrap(d, k, tval, (JSONED as any).mores?.[y], id) : null;
        set(d, k, tval);
        wrap?.();

        if (target.tagName == "SELECT") {
            if (y !== false) {
                // If y is defined, then this is an enum with "more" fields
                let sparent = target.parentElement.parentElement.parentElement;
                while (!sparent.hasAttribute("jtype") || sparent.getAttribute("jtype") == "more") sparent = sparent.parentElement;
                let jmore = target.parentElement.nextElementSibling;
                while (jmore.tagName == "HR") jmore = jmore.nextElementSibling;
                jmore.innerHTML = JSONED.htmls[`more-${y}-${val}`];

                // Load parent object (to delete now unused fields)
                const [ip, ik] = JSONED.findData(sparent, PROJECT.aid); // TODO: some simpler way of putting this in place

                // Do the load
                load(id, ip, ik, sparent, undefined, true); // Rekeying is always necessary since fields changed
                updatePanels();
            }
        }

        update();
    },
    toggleObject(target: HTMLElement, id: string) {
        const [d, k] = JSONED.findData(target, PROJECT.aid);
        const parent = target.parentElement;

        if (target.querySelector("p.bi")?.classList.contains("bi-dash") ?? has(d, k)) {
            // The object is on, so turn it off

            // remove the object from it's parent
            del(d, k);
            // Reset inner html
            parent.innerHTML = JSONED.htmls[target.getAttribute("hkey")];
        } else {
            // The object is off, so turn it on

            // Add new data
            if (target.getAttribute("type") == "list") {
                // Set list object as it is not set currently
                set(d, k, []);
            } else {
                set(d, k, {});
            }
            // Reset inner html
            parent.innerHTML = JSONED.htmls[target.getAttribute("key")];

            load(PROJECT.aid, d, k, parent.parentElement); // Loads only what is necessary
            updatePanels();
        }

        update();
    },
    showMore(btn: HTMLElement) {
        const [d, k] = JSONED.findData(btn, PROJECT.aid);
        setShown(get(d, k), Number(btn.parentElement.getAttribute("data-next")));
        JSONED.refresh();
    },
    showAll(btn: HTMLElement) {
        const [d, k] = JSONED.findData(btn, PROJECT.aid);
        setShown(get(d, k), Infinity);
        JSONED.refresh();
    },
    addListItem(target: HTMLElement, type: string, id: string, named: boolean = false, noload: boolean = false) {
        // Find list
        const [d, k] = JSONED.findData(target, PROJECT.aid);
        const v = get(d, k);
        const x = type == "object" ? {} : type == "list" ? [] : "";
        const truncated = !!target.parentElement.querySelector(":scope > .jtrunc");

        // Generate list key
        let key: string = String(!named && Array.isArray(v) ? v.length : target.parentElement.querySelectorAll(":scope > [jtype]").length);
        if (named) {
            // Named lists use strings rather than numbers
            const illegal = new Set(JSON.parse(target.parentElement.getAttribute("i")));

            // Regenerate keys until we find one that is not already in the data and is not illegal
            key = "key" + key;
            while (illegal.has(key) || has(v, key)) key += "_";
        }

        const htmlid = target.getAttribute("key");

        target.insertAdjacentHTML("beforebegin",
            `<div class="panel"${named ? " named" : ""} jtype="${escape(type)}" jid=${key}>${JSONED.htmls[htmlid]}</div>`
        );

        set(v, key, x);
        if (!noload) load(PROJECT.aid, v, key, target.parentElement.querySelector(`:scope > [jid="${key}"]`)); // Loads only what is necessary
        updatePanels();
        update();

        if (truncated) {
            setShown(v, Infinity);
            JSONED.refresh();
        }
    },
    delListItem(target: HTMLElement, id: string, named: boolean = false) {
        const [list, ji] = JSONED.findData(target, PROJECT.aid);

        // Remove target element
        const parent = target.parentElement;
        const truncated = !!parent.querySelector(":scope > .jtrunc");
        target.remove();

        if (named) {
            // Simply remove out of data (also removing key)
            del(list, ji, true);
        } else {
            const jid = parseInt(ji);

            // Shift ids of existing elements
            const items = parent.querySelectorAll(":scope > [jtype]");
            for (let i = jid; i < items.length; i++) {
                items[i].setAttribute("jid", String(i));
            }

            // splice item out of data
            list.splice(jid, 1);
        }

        update();
        if (truncated) JSONED.refresh();
    },
    moveListItem(target: HTMLElement, id: string, up: boolean = false, named: boolean = false) {
        const [list, ji] = JSONED.findData(target, PROJECT.aid);

        if (!up && target.nextElementSibling?.classList.contains("jtrunc")) {
            if (named) {
                if (list instanceof OMap) list.shift(target.getAttribute("jid"), 1, true);
            } else {
                const i = parseInt(ji);
                if (i < list.length-1) [list[i], list[i+1]] = [list[i+1], list[i]];
            }
            setShown(list, Infinity);
            update();
            JSONED.refresh();
            return;
        }

        if (named) {
            // This is all pointless if this is not an OMap.
            if (list instanceof OMap) {
                const all = target.parentElement.querySelectorAll(":scope > [jtype]");
                const i: number = Array.prototype.indexOf.call(all, target);
                const key = target.getAttribute("jid");

                if (up) {
                    if (i > 0) {
                        // Move data up
                        list.shift(key, -1, true);
                        update();
                        // Move html up
                        target.parentElement.insertBefore(target, target.previousElementSibling);
                    }
                } else {
                    if (i < all.length-1) {
                        // Move data down
                        list.shift(key, 1, true);
                        update();
                        // Move html down (if null it gets inserted at the end! That's so cool :D)
                        target.parentElement.insertBefore(target, target.nextElementSibling.nextElementSibling);
                    }
                }
            }
        } else {
            const i = parseInt(ji);
            if (up) {
                if (i > 0) {
                    // Move data up
                    [list[i-1], list[i]] = [list[i], list[i-1]];
                    update();
                    // Move html up
                    target.previousElementSibling.setAttribute("jid", ji);
                    target.setAttribute("jid", String(i-1));
                    target.parentElement.insertBefore(target, target.previousElementSibling);
                }
            } else {
                if (i < list.length-1) {
                    // Move data down
                    [list[i], list[i+1]] = [list[i+1], list[i]];
                    update();
                    // Move html down
                    target.nextElementSibling.setAttribute("jid", ji);
                    target.setAttribute("jid", String(i+1));
                    target.parentElement.insertBefore(target, target.nextElementSibling.nextElementSibling);
                }
            }
        }
    },
    cloneListItem(target: HTMLElement, id: string, named: boolean = false) {
        const [list, ji] = JSONED.findData(target, PROJECT.aid);
        const truncated = !!target.parentElement.querySelector(":scope > .jtrunc");
        let key;
        let elem;

        if (named) {
            const omap = list as OMap;

            // Find new key
            const illegal = new Set(JSON.parse(target.parentElement.getAttribute("i")));

            // Regenerate keys until we find one that is not already in the data and is not illegal
            key = ji + "_";
            while (illegal.has(key) || has(omap, key)) key += "_";

            // Copy value in omap
            const n = omap.index(ji, true);
            omap.k.splice(n+1, 0, key);
            omap.v[key] = JSON.parse(JSON.stringify(omap.v[ji]));

            // Clone html
            elem = target.cloneNode(true) as HTMLElement;
            elem.classList.remove("panel-sel");
            target.insertAdjacentElement("afterend", elem);
            (elem.firstElementChild.lastElementChild as HTMLInputElement).value = key;
            elem.setAttribute("jid", key);
        } else {
            const n = parseInt(ji);
            key = n+1;
            // Copy value in list
            list.splice(n, 0, JSON.parse(JSON.stringify(list[ji])));

            // Clone html
            elem = target.cloneNode(true) as HTMLElement;
            elem.classList.remove("panel-sel");
            target.insertAdjacentElement("afterend", elem);
            // Increment all indices
            let i = 0;
            const jids = target.parentElement.querySelectorAll(":scope > [jid]");
            for (const e of jids) {
                e.setAttribute("jid", i++ as any);
            }
        }

        update();

        // These... shouldn't be necessary, but they are for some reason
        load(id, list, key, elem);
        updatePanels();
        if (truncated) JSONED.refresh();
    },
    clearListItems(target: HTMLElement, id: string, named: boolean = false) {
        const [d, k] = JSONED.findData(target, PROJECT.aid);

        // Remove all data
        if (named) {
            const v = get(d, k);

            if (target.querySelector(":scope > .jtrunc")) {
                setShown(v, Infinity);
                JSONED.refresh();
                return;
            }

            // Named lists... require deleting specific keys one at a time.
            for (const item of target.querySelectorAll(":scope > [jtype]").values()) {
                // Remove data
                del(v, item.getAttribute("jid"), true);
                update();
                // Remove html
                item.remove();
            }
        } else {
            // Normal lists are easy
            set(d, k, []);
            update();
            if (target.querySelector(":scope > .jtrunc")) JSONED.refresh();

            // Remove all html
            for (const item of target.querySelectorAll(":scope > [jtype]").values()) {
                item.remove();
            }
        }
    },
    changeListKey(target: HTMLElement, value: string, id: string) {
        // Find list
        const [d, k] = JSONED.findData(target.parentElement, PROJECT.aid);
        const v = get(d, k);
        const illegal = new Set(JSON.parse(target.parentElement.getAttribute("i")));

        // Get old key
        const key = target.getAttribute("jid");
        if (key == value) return;

        // Get new key
        let nkey = value.trim() || "_";
        while (illegal.has(nkey) || has(v, nkey)) nkey += "_";
        (target.firstElementChild.firstElementChild as any).value = nkey;

        // Update data
        if (v instanceof OMap) {
            v.rename(key, nkey);
        } else {
            const p = v[key];
            delete v[key];
            v[nkey] = p;
        }
        update();

        // Update html
        target.setAttribute("jid", nkey);
    },
    toggleOr(target: HTMLElement, id: string, {defload, force, save}: {defload?: string, force?: boolean, save?: boolean}) {
        const [d, k] = JSONED.findData(target, PROJECT.aid);
        const parent = target.parentElement;

        const defload_c = defload ?? "0";

        if (force ?? (target.querySelector("p.bi")?.classList.contains("bi-dash") ?? has(d, k))) {
            // The object is on, so turn it off

            // remove the object from it's parent
            del(d, k);
            // Reset inner html
            parent.innerHTML = JSONED.htmls[target.getAttribute("hkey")];
        } else {
            // The object is off, so turn it on

            // Reset inner html
            parent.innerHTML = JSONED.htmls[target.getAttribute("key")];

            JSONED.switchData(parent.querySelector("select"), defload_c, id, {save: save});
            if (save ?? true) updatePanels();
        }

        update(save ?? true);
    },
    switchData(target: HTMLElement, value: string, id: string, {noload, save}: {noload?: boolean, save?: boolean}) {
        // Just in case, set target value
        if (target) (target as any).value = value;

        // Delete any lingering html
        const e = target?.parentElement?.parentElement?.querySelector(":scope > [jtype]");
        if (e) e.remove();

        // Locate data and handle undefined
        const [d, k] = JSONED.findData(target, PROJECT.aid);

        if (value === "-1") { // undefined
            del(d, k);
            update(save ?? true);
        } else {
            // If this select element needs to preserve multiple <-> single data, let it do so before anything else
            if (target.hasAttribute("preserver")) {
                const ignored = ["name", "description", "badges", "hidden", "type", "loading_priority"];
                const src = get(d, k);
                let preserved = keys(src).filter(v => !ignored.includes(v));
                if (preserved.length > 0) {
                    if (value == "1") {
                        if (get(src, "type") != "origins:multiple") {
                            // Swapping to multiple
                            const out = {};
                            for (const key of preserved) {
                                out[key] = get(src, key);
                                del(src, key);
                            }
                            out["type"] = get(src, "type");
                            set(src, "key0", out);
                        }
                    } else {
                        if (get(src, "type") == "origins:multiple") {
                            // Swapping to either simple or custom, from multiple.
                            const out = get(src, preserved[0]);
                            for (const key of preserved) {
                                del(src, key);
                            }
                            for (const key of keys(out)) {
                                set(src, key, get(out, key));
                            }
                        }
                    }
                }
            }

            // Get option data
            const option = target.querySelector(`option[value="${value}"]`);

            const type = option.getAttribute("type");
            const key = option.getAttribute("key");
            const desc = option.getAttribute("desc");
            const href = option.getAttribute("href");

            let rekey = false;
            const v = get(d, k);
            if (type == "object") {
                if (typeof v != "object" || Array.isArray(v)) set(d, k, {});
                else if (v instanceof OMap) rekey = true;
            } else if (type == "list") {
                if (!Array.isArray(v)) set(d, k, []);
            } else if (typeof v == "object") {
                set(d, k, "");
            }

            // TODO: desc and href
            target.parentElement.insertAdjacentHTML("afterend", JSONED.htmls[key]);

            // When switching types, sometimes keys transfer over, so we just let the load function handle it
            if (!noload) {
                const s = findSchema(target, PROJECT.aid); // We do, however, give the load function the correct schema
                if (s.type !== "or") throw Error("'or' found a schema that isn't from itself");
                const i = Array.prototype.indexOf.call(option.parentElement.children, option);

                load(id, d, k, target.parentElement.nextElementSibling as HTMLElement, s.or[i], rekey);
                update(save ?? true);
            }

            if (save ?? true) updatePanels();
        }
    },

    setImage(img: HTMLImageElement, ipt: HTMLInputElement, width: number, height: number, id: string) {
        const [d, k] = JSONED.findData(img, PROJECT.aid);
        if (ipt.files.length > 0) {
            block();
            const reader = new FileReader();
            reader.onload = (e) => {
                const image = new Image();
                image.onload = () => {
                    const canvas = document.createElement("canvas");
                    canvas.width = width;
                    canvas.height = height;

                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(image, 0, 0, width, height);
                    const src = canvas.toDataURL("image/jpeg", 1);
                    img.src = src;

                    set(d, k, src);
                    update();

                    unblock();
                };
                image.src = e.target.result as any;
            };
            reader.readAsDataURL(ipt.files.item(0));
        }
    },
    clearImage(img: HTMLImageElement, ipt: HTMLInputElement, id: string) {
        img.removeAttribute("src");
        ipt.value = null;

        const [d, k] = JSONED.findData(img, PROJECT.aid);
        del(d, k);
        update();
    },
    fixTypeFromCondition(typeElem: HTMLSelectElement, enabled: boolean) {
        if (!typeElem) return;

        if (enabled) {
            if (typeElem.value == "string-origins:attribute" || typeElem.value == "string-origins:restrict_armor") {
                typeElem.value = "string-origins:conditioned_" + typeElem.value.substring(typeElem.value.indexOf(":")+1);
                typeElem.dispatchEvent(new Event("change"));
            }
        } else {
            if (typeElem.value == "string-origins:conditioned_attribute" || typeElem.value == "string-origins:conditioned_restrict_armor") {
                typeElem.value = "string-origins:" + typeElem.value.substring(typeElem.value.indexOf("_")+1);
                typeElem.dispatchEvent(new Event("change"));
            }
        }
    },
    fixConditionFromType(typeElem: HTMLSelectElement) {
        if (!typeElem) return;

        if (typeElem.value == "string-origins:attribute" || typeElem.value == "string-origins:restrict_armor") {
            const orElem: HTMLButtonElement = typeElem.parentElement?.previousElementSibling?.previousElementSibling?.lastElementChild?.firstElementChild as HTMLButtonElement;
            if (!orElem) return;


            if (orElem.firstElementChild.classList.contains("bi-dash")) {
                orElem.dispatchEvent(new Event("click"));
            }
        } else if (typeElem.value == "string-origins:conditioned_attribute" || typeElem.value == "string-origins:conditioned_restrict_armor") {
            const orElem: HTMLButtonElement = typeElem.parentElement?.previousElementSibling?.previousElementSibling?.lastElementChild?.firstElementChild as HTMLButtonElement;
            if (!orElem) return;

            if (orElem.firstElementChild.classList.contains("bi-plus")) {
                orElem.dispatchEvent(new Event("click"));
            }
        }
    },
    setFieldValue(field: HTMLElement, value: any): boolean {
        const [d, k] = JSONED.findData(field, PROJECT.aid);
        set(d, k, value);
        update();
        JSONED.refresh();
        return true;
    },
    wrapValues(field: HTMLElement, values: string[], wrapper: string, listKey: string): boolean {
        const prop = field.getAttribute("jid");
        let owner = field.parentElement?.closest("[jtype]") as HTMLElement | null;
        while (owner && owner.getAttribute("jtype") == "more") owner = owner.parentElement?.closest("[jtype]") as HTMLElement | null;
        if (!prop || !owner || owner.getAttribute("jtype") != "object" || values.length < 2) return false;

        const [d, k] = JSONED.findData(owner, PROJECT.aid);
        const node = simplify(get(d, k));
        if (!node || typeof node != "object" || !node.type) return false;

        const inverted = node.inverted;
        if (listKey == "conditions") delete node.inverted;

        const combined: any = { type: wrapper, [listKey]: values.map(v => ({ ...node, [prop]: v })) };
        if (inverted !== undefined && listKey == "conditions") combined.inverted = inverted;

        set(d, k, combined);
        update();
        JSONED.refresh();
        return true;
    },
    changeToMultiple(typeElem: HTMLSelectElement) {
        const pt: HTMLSelectElement = typeElem.parentElement.parentElement.parentElement.parentElement.firstElementChild.firstElementChild as HTMLSelectElement;
        pt.value = '1';
        pt.dispatchEvent(new Event("change"));
    }
};
(window as any).JSONED = JSONED;