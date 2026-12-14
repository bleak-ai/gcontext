// A fetch chunk may split a UTF-8 character, a line, or the CRLF line ending.
export async function readEvents(body, receive) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let partial = '', event = '', skipLF = false;
    let data = [];
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done)
                return;
            const decoded = decoder.decode(value, { stream: true });
            if (!decoded)
                continue;
            const chunk = skipLF && decoded.startsWith('\n') ? decoded.slice(1) : decoded;
            skipLF = chunk.endsWith('\r');
            const lines = (partial + chunk).split(/\r\n|\r|\n/);
            partial = lines.pop();
            for (const line of lines) {
                if (!line) {
                    if (data.length)
                        receive(event, data.join('\n'));
                    data = [];
                    event = '';
                    continue;
                }
                const colon = line.indexOf(':');
                const field = colon < 0 ? line : line.slice(0, colon);
                const content = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
                if (field === 'event')
                    event = content;
                if (field === 'data')
                    data.push(content);
            }
        }
    }
    finally {
        await reader.cancel().catch(() => { });
        reader.releaseLock();
    }
}
