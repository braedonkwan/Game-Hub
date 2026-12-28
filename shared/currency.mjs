// Parse a complete dollar amount without floating-point rounding. Returns null for anything else.
/** @param {unknown} value @returns {number | null} */
export function parseCurrencyCents(value) {
    const text = String(value ?? '').trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
    const [whole, fraction = ''] = text.split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return Number.isSafeInteger(cents) ? cents : null;
}
