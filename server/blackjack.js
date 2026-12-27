function total(cards) {
    let sum = 0;
    let ace = false;
    for (const card of cards) {
        const rank = card.slice(0, -1);
        if (rank === 'A') ace = true;
        sum += rank === 'A' ? 1 : Number(rank) || 10;
    }
    return ace && sum <= 11 ? sum + 10 : sum;
}

const natural = cards => cards.length === 2 && total(cards) === 21;

function showdown(hands, pot) {
    for (const hand of hands) {
        const value = total(hand.cards);
        // Rank a natural above every other 21 without changing the displayed total.
        hand.score = value > 21 ? 0 : natural(hand.cards) ? 22 : value;
    }
    const best = Math.max(...hands.map(hand => hand.score));
    const winners = hands.filter(hand => best > 0 && hand.score === best);
    for (const hand of hands) {
        hand.winner = winners.includes(hand);
        hand.result = !hand.score ? 'Bust' : natural(hand.cards) ? 'Blackjack'
            : hand.winner ? 'Win' : 'Loss';
    }
    if (winners.length) pot.update(hands, true);
    else pot.refund();
    return winners;
}

function status(cards) {
    if (natural(cards)) return 'Blackjack';
    const value = total(cards);
    return value >= 21 ? (value === 21 ? '21' : 'Bust') : '';
}

module.exports = { id: 'blackjack', name: 'Blackjack', total, natural, showdown, status };
