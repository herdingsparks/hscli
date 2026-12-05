// Escape control characters visibly, even when a terminal sequence spans SSE events.
// Preserve layout only in the model's text; metadata occupies a single line.
export function display(text: string, multiline = false): string {
    return text.replace(/[\x00-\x1f\x7f-\x9f]/g, c =>
        multiline && (c === "\n" || c === "\t") ? c : "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0"));
}
