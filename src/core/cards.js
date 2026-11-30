// Card encoding shared by the engine, solver and renderer.
//   id = suit * 13 + (rank - 1)        0..51
//   suits: 0 ♠ spades · 1 ♥ hearts · 2 ♣ clubs · 3 ♦ diamonds  (odd = red)
// Foundation slot i always holds suit i, so each slot can show its ghost gem.

export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
export const SUIT_GLYPH = ['♠', '♥', '♣', '♦'];
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const rankOf = (c) => (c % 13) + 1;
export const suitOf = (c) => (c / 13) | 0;
export const isRed = (c) => (suitOf(c) & 1) === 1;
export const cardId = (suit, rank) => suit * 13 + rank - 1;
export const cardName = (c) => RANK_LABEL[rankOf(c)] + SUIT_GLYPH[suitOf(c)];

/** Can `card` sit on `onto` in the tableau (alternate colour, one lower)? */
export const stacksOn = (card, onto) => isRed(card) !== isRed(onto) && rankOf(card) === rankOf(onto) - 1;
