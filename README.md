# High Stakes UNO

```
high-stakes-uno/
├── .github/workflows/ci.yml
├── package.json              # npm workspaces root
├── shared/                   # types shared by client + server
│   └── src/types.ts
├── client/                   # Next.js (Vercel)
│   ├── src/app/              # routes: / , /lobby, /room/[roomId]
│   ├── src/components/       # Card, Hand, Table, BetControls, PlayerSeat
│   ├── src/hooks/            # useSocket, useRoom
│   ├── src/lib/              # socket client, helpers
│   └── src/store/            # zustand game store
└── server/                   # Express + Socket.io (Render/Railway)
    ├── src/index.ts
    ├── src/config/           # env, CORS
    ├── src/sockets/          # event handlers (room, bet, play)
    ├── src/rooms/            # RoomManager, lobby/public listing
    ├── src/game/             # deck, rules, bust check, pot/betting engine
    ├── src/utils/
    └── tests/                # vitest rule tests
```

## Running it

```
npm install
cp server/.env.example server/.env && cp client/.env.example client/.env.local
npm run dev        # builds shared, then runs server (:4000) and client (:3000)
npm test           # engine + socket tests
```

## Game rules as implemented (server/src/game/gameEngine.ts)

**Turns.** Clockwise or counter-clockwise, 20 s per turn (`TURN_TIME_MS`). Timeout = forced draw, or fold if a call is owed.
Folded and busted players are skipped. Reverse acts as Skip with two players left.

**Playing.** Match the active color or the top card's number/symbol; wilds always play (and need a color).
You may only draw if you have no *safe* play (a play that doesn't push the pile over 21), or when taking an attack.
Drawing takes one card and ends your turn.

**Betting.** Antes go into the pot and set the high bet. On your turn you may raise (min raise = ante), and if you are below
the high bet you must call or fold before playing or drawing. A player who can't afford a call may go all-in short.
There are no side pots: the winner takes the whole pot.

**Casino cards** (house rule "casinoCardsEnabled", on by default)
- **+1 Hit Me**: next player draws 1, or stacks another Hit Me (+1 each) onto the next player.
- **Insurance Wild**: a wild; when played against a +2/+4 it blocks it and refunds half the ante from the pot.
- **Bribe**: pay 10% of the pot (into the pot), pick an opponent, they draw 2.
- **All-In Wild** (house rule "allInWildEnabled"): the player pushes all their chips in; everyone else must match that
  high bet (or all-in short) or fold. Out-of-turn calls/folds are allowed until it settles; stragglers auto-fold on timeout.

**Win / bust**
- Empty your hand: take the full pot.
- Last player not folded or busted: take the pot.
- Pile exactly 21: Blackjack bonus = 25% of the pot (`BLACKJACK_BONUS_RATE`), pile resets.
- Pile over 21 (**Table pile** mode): the player who pushed it over busts: hand cleared, bet stays in the pot. A bust beats
  emptying your hand with the same card. In **Hand** mode the pile just resets and you bust when your hand value passes 21
  after a draw (3 cards are dealt instead of 7).

Chips + pot are conserved by every action; the tests check this.
