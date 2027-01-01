import { PACK_VERSIONS, FALLBACK_FORMAT, isPackFormat } from "../pack-versions";
import { MACROS, macroNumber } from "../macros";
import { loadSettings, saveSettings, exportSettings, parseSettings, mergeSettings, CREATORS, isCreator, Creator, ID_PATTERN, FREE_TEXT_HELPERS, CustomSection, Settings } from "../settings-store";

let settings: Settings = loadSettings();
const root = document.getElementById("settings");

const HELPERS: [string, string][] = [
    ["attributes", "Attributes"],
    ["effects", "Status effects"],
    ["damage_types", "Damage types"],
    ["damage_tags", "Damage tags"],
    ["items", "Items"],
    ["commands", "Commands"],
];

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
}

function heading(text: string) {
    root.appendChild(make("h2", "sheading", text));
}

function row(label: string, desc: string, control: HTMLElement) {
    const el = make("div", "setting");
    const info = make("div", "info");
    info.append(make("b", "", label), make("small", "", desc));
    el.append(info, control);
    root.appendChild(el);
    return info;
}

function dropdown(options: [string, string][], selected: string, onchange: (value: string) => void) {
    const select = make("select", "sinput");
    for (const [value, text] of options) {
        const o = make("option", "", text);
        o.value = value;
        select.appendChild(o);
    }
    select.value = options.some(o => o[0] == selected) ? selected : options[0][0];
    select.onchange = () => onchange(select.value);
    return select;
}

heading("Appearance");

function applyAccent(v?: string) {
    if (v == "blue") document.documentElement.setAttribute("accent", "blue");
    else document.documentElement.removeAttribute("accent");
}

const accentSelect = dropdown([["purple", "Purple"], ["blue", "Blue (classic)"]], settings.accent, (v) => {
    settings.accent = v;
    saveSettings(settings);
    applyAccent(v);
});

row("Site colours", "Switch site theme between the purple theme and blue.", accentSelect);

heading("Creator");

const creatorSelect = dropdown(
    (Object.keys(CREATORS) as Creator[]).map(k => [k, CREATORS[k].label] as [string, string]),
    isCreator(settings.creator) ? settings.creator : "origins",
    (v) => {
        if (isCreator(v)) settings.creator = v;
        saveSettings(settings);
    }
);

row("Schema", "Which schema the creator loads when the link doesn't name one. Applies the next time the creator loads.", creatorSelect);

heading("New datapack");

const formatSelect = dropdown(
    PACK_VERSIONS.map(([v, name]) => [String(v), `${v} (${name})`] as [string, string]),
    String(isPackFormat(settings.defaultFormat) ? settings.defaultFormat : FALLBACK_FORMAT),
    (v) => {
        settings.defaultFormat = Number(v);
        saveSettings(settings);
    }
);

row("Default pack version", "The pack format New Datapack and Reset Pack start with.", formatSelect);

heading("Macros");

root.appendChild(make("p", "sintro", "Set a Keybind for micros or disable them."));

const macroSelects = new Map<string, HTMLSelectElement>();
const macroMessage = make("div", "smessage");
const keepLabels = new Map<string, HTMLInputElement>();

for (const macro of MACROS) {
    const options: [string, string][] = [["0", "Disabled"]];
    for (let n = 1; n <= 9; n++) options.push([String(n), `Ctrl + ${n}`]);

    const select = dropdown(options, String(macroNumber(settings.macros, macro.id)), (v) => {
        const n = Number(v);
        const macros = (settings.macros ??= {});
        macros[macro.id] = n;
        macroMessage.textContent = "";
        if (n) {
            for (const other of MACROS) {
                if (other.id != macro.id && macroNumber(macros, other.id) == n) {
                    macros[other.id] = 0;
                    macroSelects.get(other.id).value = "0";
                    macroMessage.textContent = `Ctrl + ${n} was used by "${other.label}", which is now disabled.`;
                }
            }
        }
        saveSettings(settings);
    });
    macroSelects.set(macro.id, select);
    const info = row(macro.label, macro.desc, select);
    const keepLabel = make("label", "skeep");
    const keep = make("input") as HTMLInputElement;
    keep.type = "checkbox";
    keep.checked = !!settings.keep?.[macro.id];
    keep.onchange = () => {
        (settings.keep ??= {})[macro.id] = keep.checked;
        if (!keep.checked && settings.macroOn) delete settings.macroOn[macro.id];
        saveSettings(settings);
    };
    keepLabel.append(keep, " Stay on after reload");
    keepLabels.set(macro.id, keep);
    info.appendChild(keepLabel);
}

root.appendChild(macroMessage);

heading("Custom helper menus");

const intro = make("p", "sintro", "Add items to the Helper Menus in Origin Creator");
root.appendChild(intro);

const form = make("div", "setting col");
const helperSelect = dropdown(HELPERS, HELPERS[0][0], () => fitForm());
const labelInput = make("input", "sinput");
labelInput.type = "text";
labelInput.placeholder = "Group Name";
labelInput.maxLength = 60;
const itemsArea = make("textarea", "sinput");
itemsArea.rows = 6;
const ITEM_HINT = "modid:item\nmodid:block";
const COMMAND_HINT = "scoreboard players add @s points 1\ntitle @s actionbar \"Hello\"";
itemsArea.placeholder = ITEM_HINT;
itemsArea.spellcheck = false;
const buttons = make("div", "sbuttons");
const saveBtn = make("button", "sbtn", "Add section");
saveBtn.type = "button";
const cancelBtn = make("button", "sbtn", "Cancel");
cancelBtn.type = "button";
cancelBtn.hidden = true;
const message = make("div", "smessage");
buttons.append(saveBtn, cancelBtn);
form.append(make("b", "", "New section"), helperSelect, labelInput, itemsArea, buttons, message);
root.appendChild(form);

const listBox = make("div", "slist");
root.appendChild(listBox);

let editing: { key: string; label: string } | null = null;

function reset() {
    editing = null;
    labelInput.value = "";
    itemsArea.value = "";
    helperSelect.disabled = false;
    saveBtn.textContent = "Add section";
    cancelBtn.hidden = true;
    form.firstElementChild.textContent = "New section";
    fitForm();
}

function sections(key: string): CustomSection[] {
    return (settings.helpers ??= {})[key] ??= [];
}

function renderList() {
    listBox.textContent = "";
    let any = false;

    for (const [key, title] of HELPERS) {
        const list = settings.helpers?.[key] ?? [];
        if (!list.length) continue;
        any = true;

        listBox.appendChild(make("h3", "", title));
        for (const section of list) {
            const el = make("div", "setting");
            const info = make("div", "info");
            info.append(make("b", "", section.label), make("small", "", `${section.items.length} ${FREE_TEXT_HELPERS.has(key) ? "commands" : "items"}`));

            const actions = make("div", "sbuttons");
            const edit = make("button", "sbtn", "Edit");
            edit.type = "button";
            edit.onclick = () => {
                editing = { key, label: section.label };
                helperSelect.value = key;
                helperSelect.disabled = true;
                labelInput.value = section.label;
                itemsArea.value = section.items.join("\n");
                saveBtn.textContent = "Save changes";
                cancelBtn.hidden = false;
                form.firstElementChild.textContent = "Editing section";
                fitForm();
                message.textContent = "";
                form.scrollIntoView({ block: "nearest" });
            };
            const del = make("button", "sbtn", "Delete");
            del.type = "button";
            del.onclick = () => {
                const arr = sections(key);
                arr.splice(arr.indexOf(section), 1);
                if (!arr.length) delete settings.helpers[key];
                saveSettings(settings);
                if (editing && editing.key == key && editing.label == section.label) reset();
                renderList();
            };
            actions.append(edit, del);

            el.append(info, actions);
            listBox.appendChild(el);
        }
    }

    if (!any) listBox.appendChild(make("p", "sintro", "Nothing here yet."));
}

function fitForm() {
    const free = FREE_TEXT_HELPERS.has(editing ? editing.key : helperSelect.value);
    itemsArea.placeholder = free ? COMMAND_HINT : ITEM_HINT;
}

saveBtn.onclick = () => {
    const label = labelInput.value.trim();
    const items: string[] = [];
    const bad: string[] = [];
    const key = editing ? editing.key : helperSelect.value;
    const free = FREE_TEXT_HELPERS.has(key);

    for (const raw of itemsArea.value.split("\n")) {
        const line = free ? raw.trim() : raw.trim().toLowerCase();
        if (!line) continue;
        if (!free && !ID_PATTERN.test(line)) bad.push(raw.trim());
        else if (!items.includes(line)) items.push(line);
    }

    if (!label) { message.textContent = "Give the section a name."; return; }
    if (!items.length) { message.textContent = free ? "Add at least one command." : "Add at least one valid ID."; return; }

    const arr = sections(key);

    if (editing) {
        const at = arr.findIndex(s => s.label == editing.label);
        if (at >= 0) arr.splice(at, 1);
    }

    const same = arr.findIndex(s => s.label == label);
    if (same >= 0) arr.splice(same, 1);
    arr.push({ label, items });

    saveSettings(settings);
    renderList();
    reset();
    message.textContent = bad.length ? `Saved. Skipped ${bad.length} invalid line${bad.length == 1 ? "" : "s"}: ${bad.slice(0, 3).join(", ")}${bad.length > 3 ? ", ..." : ""}` : "Saved.";
};

cancelBtn.onclick = () => {
    reset();
    message.textContent = "";
};

renderList();

heading("Backup");

const backup = make("div", "setting col");
const exportBtn = make("button", "sbtn", "Export settings");
exportBtn.type = "button";
const importMode = dropdown([["replace", "Replace settings"], ["merge", "Merge settings"]], "replace", () => {});
const importBtn = make("button", "sbtn", "Import settings");
importBtn.type = "button";
const fileInput = make("input");
fileInput.type = "file";
fileInput.accept = ".json,application/json";
fileInput.hidden = true;
const backupMessage = make("div", "smessage");

const exportRow = make("div", "sbuttons");
exportRow.append(exportBtn);
const importRow = make("div", "sbuttons");
importRow.append(importMode, importBtn, fileInput);
backup.append(
    exportRow,
    importRow,
    backupMessage
);
root.appendChild(backup);

exportBtn.onclick = () => {
    const blob = new Blob([exportSettings(settings)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = make("a");
    a.href = url;
    a.download = "origin-creator-settings.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    backupMessage.textContent = "Exported.";
};

importBtn.onclick = () => fileInput.click();

fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;

    const result = parseSettings(await file.text());
    if ("error" in result) {
        backupMessage.textContent = result.error;
        return;
    }

    const replace = importMode.value == "replace";
    if (replace && Object.keys(settings).length && !confirm("Replace Settings?")) return;

    settings = replace ? result.settings : mergeSettings(settings, result.settings);
    saveSettings(settings);
    accentSelect.value = settings.accent == "blue" ? "blue" : "purple";
    creatorSelect.value = isCreator(settings.creator) ? settings.creator : "origins";
    formatSelect.value = String(isPackFormat(settings.defaultFormat) ? settings.defaultFormat : FALLBACK_FORMAT);
    for (const macro of MACROS) macroSelects.get(macro.id).value = String(macroNumber(settings.macros, macro.id));
    for (const macro of MACROS) keepLabels.get(macro.id).checked = !!settings.keep?.[macro.id];
    applyAccent(settings.accent);
    reset();
    renderList();
    backupMessage.textContent = result.skipped ? `Imported. Skipped ${result.skipped} invalid entr${result.skipped == 1 ? "y" : "ies"}.` : "Imported.";
};
