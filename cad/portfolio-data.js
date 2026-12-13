// The viewer, its project cards and their animation cues need the same text.
// Revalidate once per document, even when a card opens much later.
let request;
export function portfolioData() {
    return request ??= fetch(new URL('../portfolio-data.json', import.meta.url), {cache: 'no-cache'}).then(response => {
        if (!response.ok) throw new Error('Portfolio data unavailable');
        return response.json();
    });
}
