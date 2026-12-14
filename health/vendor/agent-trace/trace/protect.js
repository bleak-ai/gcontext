const structuralFields = new Set(['type', 'kind', 'id', 'startedAt', 'at', 'status', 'systemMode', 'cli']);
export function protect(value, protection, key) {
    if (typeof value === 'string') {
        if (key !== undefined && structuralFields.has(key))
            return value;
        let result = value;
        for (const pattern of protection.redact)
            result = result.replace(pattern, '[REDACTED]');
        if (result.length > protection.maxField) {
            const removed = result.length - protection.maxField;
            result = `${result.slice(0, protection.maxField)}... [truncated ${removed} chars]`;
        }
        return result;
    }
    if (Array.isArray(value))
        return value.map((item) => protect(item, protection));
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, protect(item, protection, field)]));
    }
    return value;
}
