function total(cards) {
    let sum = 0;
    for (const card of cards) {
        const rank = card.slice(0, -1);
        sum += rank === 'A' ? 1 : Number(rank) || 0;
    }
    return sum % 10;
}

function status(cards) {
    if (cards.length === 3) return 'Drew';
    const value = total(cards);
    if (value >= 8) return 'Natural';
    return value >= 6 ? 'Stand' : '';
}

function showdown(hands, pot) {
    for (const hand of hands) hand.score = total(hand.cards);
    const best = Math.max(...hands.map(hand => hand.score));
    for (const hand of hands) {
        hand.winner = hand.score === best;
        hand.result = hand.winner ? 'Win' : 'Loss';
        if (status(hand.cards) === 'Natural') hand.result += ' · Natural';
    }
    pot.update(hands, true);
    return hands.filter(hand => hand.winner);
}

module.exports = { id: 'baccarat', name: 'Baccarat', drawEndsTurn: true, total, status, showdown };
