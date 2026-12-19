import { writable } from "svelte/store";

// Shared for the lifetime of this tab, including lists opened later.
export const wordSort = writable({ field: "", reverse: false });
