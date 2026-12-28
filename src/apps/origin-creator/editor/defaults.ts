import { JSONED } from "./global";

export const defaultsState = { write: false };

export function rules3(id: string): boolean {
    return (JSONED.schemas[id]?.rules ?? 0) >= 3;
}

export function omitDefaults(id: string): boolean {
    return rules3(id) && !defaultsState.write;
}
