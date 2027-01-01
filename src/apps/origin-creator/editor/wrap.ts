import { resolve } from "./build";
import { set, get, del, has } from "./wrapper";

export const wrapState = { on: false };

function kindTypes(s: any, id: string, out: Set<string>, depth = 0) {
    if (!s || typeof s != "object" || depth > 6) return out;
    let r: any;
    try {
        r = resolve(s, id);
    } catch {
        return out;
    }
    if (Array.isArray(r.or)) for (const o of r.or) kindTypes(o, id, out, depth + 1);
    if (r.type == "list" && r.vals) kindTypes(r.vals, id, out, depth + 1);
    const t = r.props?.type;
    if (t) {
        const rt = resolve(t, id) as any;
        if (Array.isArray(rt.enum)) for (const e of rt.enum) if (typeof e == "string" && e[0] != "$") out.add(e);
    }
    return out;
}

export function planWrap(d: any, k: string, next: string, more: { [key: string]: { [field: string]: any } }, id: string): (() => void) | null {
    if (!wrapState.on || !more) return null;
    const old = get(d, k);
    if (typeof old != "string" || typeof next != "string" || old == next || old == "origins:nothing") return null;
    const nf = more[`string-${next}`];
    if (!nf) return null;
    for (const [field, fs] of Object.entries(nf)) {
        let r: any;
        try {
            r = resolve(fs, id);
        } catch {
            continue;
        }
        const list = r.type == "list";
        const inner = list ? r.vals : fs;
        if (!kindTypes(inner, id, new Set()).has(old)) continue;
        const oldFields = Object.keys(more[`string-${old}`] || {});
        return () => {
            const moved: any = { [k]: old };
            for (const f of oldFields) {
                if (has(d, f)) moved[f] = get(d, f);
                del(d, f);
            }
            set(d, field, list ? [moved] : moved);
        };
    }
    return null;
}
