export const historyModes = ["WMR"] as const;
export type HistoryMode = typeof historyModes[number];

export function parseHistoryLabels(search: string): string[] {
    const value = new URLSearchParams(search).get("labels") ?? "";
    return value
        .split(",")
        .map(label => label.trim())
        .filter(label => label.length > 0);
}

export function parseHistoryMode(search: string): HistoryMode | undefined {
    const value = new URLSearchParams(search).get("mode");
    return historyModes.find(mode => mode === value);
}
