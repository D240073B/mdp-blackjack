// Blackjack Game Logic

class Card {
    constructor(suit, rank) {
        this.suit = suit; // hearts, diamonds, clubs, spades
        this.rank = rank; // 1-13 (1=Ace, 11=Jack, 12=Queen, 13=King)
    }

    // Get numerical value for blackjack
    getValue() {
        if (this.rank === 1) return 11; // Ace initially counts as 11
        if (this.rank >= 11) return 10; // Face cards
        return this.rank;
    }

    // Get simplified value for MDP (1-10)
    getMDPValue() {
        if (this.rank === 1) return 1; // Ace
        if (this.rank >= 10) return 10; // 10, J, Q, K
        return this.rank;
    }

    // Get display rank
    getRankDisplay() {
        const ranks = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
        return ranks[this.rank];
    }

    // Get suit symbol
    getSuitSymbol() {
        const suits = {
            'hearts': '♥',
            'diamonds': '♦',
            'clubs': '♣',
            'spades': '♠'
        };
        return suits[this.suit];
    }

    // Get card color
    getColor() {
        return (this.suit === 'hearts' || this.suit === 'diamonds') ? 'red' : 'black';
    }
}

class Deck {
    constructor(numDecks = 1) {
        this.numDecks = numDecks;
        this.cards = [];
        this.reset();
    }

    reset() {
        this.cards = [];
        const suits = ['hearts', 'diamonds', 'clubs', 'spades'];

        for (let d = 0; d < this.numDecks; d++) {
            for (let suit of suits) {
                for (let rank = 1; rank <= 13; rank++) {
                    this.cards.push(new Card(suit, rank));
                }
            }
        }

        this.shuffle();
    }

    shuffle() {
        for (let i = this.cards.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
        }
    }

    deal() {
        if (this.cards.length < 10) {
            this.reset(); // Reshuffle when running low
        }
        return this.cards.pop();
    }

    cardsRemaining() {
        return this.cards.length;
    }
}

class Hand {
    constructor() {
        this.cards = [];
    }

    addCard(card) {
        this.cards.push(card);
    }

    // Calculate hand value
    getValue() {
        let sum = 0;
        let aces = 0;

        for (let card of this.cards) {
            sum += card.getValue();
            if (card.rank === 1) aces++;
        }

        // Convert aces from 11 to 1 if busting
        while (sum > 21 && aces > 0) {
            sum -= 10;
            aces--;
        }

        return sum;
    }

    // Check if hand has a usable ace (counting as 11)
    hasUsableAce() {
        let sum = 0;
        let hasAce = false;

        for (let card of this.cards) {
            sum += card.getValue();
            if (card.rank === 1) hasAce = true;
        }

        // If we have an ace and it's being used as 11
        return hasAce && sum <= 21 && sum >= 12;
    }

    // Get dealer's showing card (first card)
    getDealerShowing() {
        if (this.cards.length > 0) {
            return this.cards[0].getMDPValue();
        }
        return 0;
    }

    // Check for blackjack (21 with first 2 cards)
    isBlackjack() {
        return this.cards.length === 2 && this.getValue() === 21;
    }

    // Check for bust
    isBust() {
        return this.getValue() > 21;
    }

    // Check for pair (can split)
    isPair() {
        return this.cards.length === 2 && this.cards[0].rank === this.cards[1].rank;
    }

    reset() {
        this.cards = [];
    }

    getCards() {
        return this.cards;
    }
}

class BlackjackGame {
    constructor(mdpEngine) {
        this.mdp = mdpEngine;
        this.deck = new Deck(6); // 6-deck shoe
        this.playerHand = new Hand();
        this.dealerHand = new Hand();
        this.gameState = 'betting'; // betting, playing, dealer_turn, game_over
        this.playerBalance = 1000;
        this.currentBet = 0;
        this.lastResult = null;
        this.canDouble = false;
        this.canSplit = false;

        // Split support
        this.playerHands = []; // Array of hands when split
        this.handBets = []; // Bet for each hand when split
        this.currentHandIndex = 0; // Which hand is currently being played
        this.isSplit = false; // Whether the player has split
        this.splitFromAces = false; // Special rule for split aces

        // Statistics
        this.stats = {
            gamesPlayed: 0,
            wins: 0,
            losses: 0,
            ties: 0,
            blackjacks: 0,
            optimalPlays: 0,
            totalPlays: 0
        };
    }

    // Start a new game
    newGame(betAmount) {
        if (betAmount > this.playerBalance) {
            return { error: 'Insufficient balance' };
        }

        this.currentBet = betAmount;
        this.playerBalance -= betAmount;
        this.playerHand.reset();
        this.dealerHand.reset();
        this.lastResult = null;

        // Reset split state
        this.playerHands = [];
        this.handBets = [];
        this.currentHandIndex = 0;
        this.isSplit = false;
        this.splitFromAces = false;

        // Deal initial cards
        this.playerHand.addCard(this.deck.deal());
        this.dealerHand.addCard(this.deck.deal());
        this.playerHand.addCard(this.deck.deal());
        this.dealerHand.addCard(this.deck.deal());

        // Set available actions
        this.canDouble = true;
        this.canSplit = this.playerHand.isPair();

        this.gameState = 'playing';

        // Check for immediate blackjack
        if (this.playerHand.isBlackjack() && this.dealerHand.isBlackjack()) {
            return this.endGame('tie');
        } else if (this.playerHand.isBlackjack()) {
            return this.endGame('blackjack');
        } else if (this.dealerHand.isBlackjack()) {
            return this.endGame('dealer_blackjack');
        }

        return { success: true };
    }

    // Player hits
    hit(trackOptimal = true) {
        if (this.gameState !== 'playing') {
            return { error: 'Cannot hit now' };
        }

        // Track if this was optimal
        if (trackOptimal && !this.isSplit) {
            this.trackDecision('HIT');
        }

        this.canDouble = false;
        this.canSplit = false;

        // Get current hand (split or regular)
        const currentHand = this.isSplit ? this.playerHands[this.currentHandIndex] : this.playerHand;
        currentHand.addCard(this.deck.deal());

        if (currentHand.isBust()) {
            if (this.isSplit && this.currentHandIndex < this.playerHands.length - 1) {
                // Move to next hand if busted on a split hand
                this.currentHandIndex++;
                this.canDouble = this.playerHands[this.currentHandIndex].getCards().length === 2 && !this.splitFromAces;
                return {
                    success: true,
                    nextHand: true,
                    handIndex: this.currentHandIndex
                };
            } else if (this.isSplit) {
                // Last hand busted, play dealer
                this.gameState = 'dealer_turn';
                return this.playDealerHand();
            } else {
                return this.endGame('bust');
            }
        }

        return {
            success: true,
            hand: currentHand.getValue(),
            cards: currentHand.getCards()
        };
    }

    // Player stands
    stand(trackOptimal = true) {
        if (this.gameState !== 'playing') {
            return { error: 'Cannot stand now' };
        }

        // Track if this was optimal
        if (trackOptimal && !this.isSplit) {
            this.trackDecision('STAND');
        }

        // Check if there are more hands to play
        if (this.isSplit && this.currentHandIndex < this.playerHands.length - 1) {
            this.currentHandIndex++;
            this.canDouble = this.playerHands[this.currentHandIndex].getCards().length === 2 && !this.splitFromAces;
            return {
                success: true,
                nextHand: true,
                handIndex: this.currentHandIndex
            };
        }

        this.gameState = 'dealer_turn';
        return this.playDealerHand();
    }

    // Player splits pair
    split() {
        if (this.gameState !== 'playing' || !this.canSplit) {
            return { error: 'Cannot split now' };
        }

        if (!this.playerHand.isPair()) {
            return { error: 'Can only split pairs' };
        }

        if (this.playerBalance < this.currentBet) {
            return { error: 'Insufficient balance to split' };
        }

        // Deduct additional bet
        this.playerBalance -= this.currentBet;

        // Mark as split
        this.isSplit = true;
        this.canSplit = false;
        this.canDouble = false;

        // Check if splitting aces
        const cards = this.playerHand.getCards();
        this.splitFromAces = cards[0].rank === 1;

        // Create two hands from the split
        this.playerHands = [new Hand(), new Hand()];
        this.playerHands[0].addCard(cards[0]);
        this.playerHands[1].addCard(cards[1]);
        this.handBets = [this.currentBet, this.currentBet];

        // Deal one card to each hand
        this.playerHands[0].addCard(this.deck.deal());
        this.playerHands[1].addCard(this.deck.deal());

        this.currentHandIndex = 0;

        // Special rule: split aces get one card each and automatically stand
        if (this.splitFromAces) {
            this.gameState = 'dealer_turn';
            return {
                success: true,
                splitAces: true,
                ...this.playDealerHand()
            };
        }

        // Can double on first hand if it has 2 cards
        this.canDouble = true;

        return {
            success: true,
            hands: [
                this.playerHands[0].getCards(),
                this.playerHands[1].getCards()
            ]
        };
    }

    // Player doubles down
    doubleDown() {
        if (this.gameState !== 'playing' || !this.canDouble) {
            return { error: 'Cannot double now' };
        }

        // Check if splitting - need to double the bet for the current hand only
        const betAmount = this.isSplit ? this.handBets[this.currentHandIndex] : this.currentBet;

        if (this.playerBalance < betAmount) {
            return { error: 'Insufficient balance to double' };
        }

        // Track decision (doubling is an advanced move beyond basic hit/stand)
        if (!this.isSplit) {
            this.trackDecision('DOUBLE');
        }

        this.playerBalance -= betAmount;
        if (this.isSplit) {
            this.handBets[this.currentHandIndex] *= 2;
        } else {
            this.currentBet *= 2;
        }

        const hitResult = this.hit(false); // Don't track this hit

        if (hitResult.error || hitResult.nextHand) {
            return hitResult;
        }

        if (this.gameState === 'game_over' || this.gameState === 'dealer_turn') {
            return hitResult;
        }

        // Must stand after double
        return this.stand(false);
    }

    // Play dealer's hand
    playDealerHand() {
        // Dealer hits on 16, stands on 17+
        while (this.dealerHand.getValue() < 17) {
            this.dealerHand.addCard(this.deck.deal());
        }

        if (this.isSplit) {
            // Handle split hands
            return this.endGameSplit();
        } else {
            // Normal hand
            if (this.dealerHand.isBust()) {
                return this.endGame('dealer_bust');
            }

            // Compare hands
            const playerValue = this.playerHand.getValue();
            const dealerValue = this.dealerHand.getValue();

            if (playerValue > dealerValue) {
                return this.endGame('win');
            } else if (playerValue < dealerValue) {
                return this.endGame('loss');
            } else {
                return this.endGame('tie');
            }
        }
    }

    // End the game (regular, non-split)
    endGame(result) {
        this.gameState = 'game_over';
        this.lastResult = result;
        this.stats.gamesPlayed++;

        let winAmount = 0;

        switch (result) {
            case 'blackjack':
                winAmount = this.currentBet * 2.5; // 3:2 payout
                this.stats.wins++;
                this.stats.blackjacks++;
                break;
            case 'win':
            case 'dealer_bust':
                winAmount = this.currentBet * 2;
                this.stats.wins++;
                break;
            case 'tie':
                winAmount = this.currentBet; // Push
                this.stats.ties++;
                break;
            case 'loss':
            case 'bust':
            case 'dealer_blackjack':
                winAmount = 0;
                this.stats.losses++;
                break;
        }

        this.playerBalance += winAmount;

        return {
            result: result,
            winAmount: winAmount - (result === 'tie' ? this.currentBet : 0),
            playerHand: this.playerHand.getValue(),
            dealerHand: this.dealerHand.getValue(),
            balance: this.playerBalance
        };
    }

    // End the game (split hands)
    endGameSplit() {
        this.gameState = 'game_over';
        this.stats.gamesPlayed++;

        const dealerValue = this.dealerHand.getValue();
        const dealerBust = this.dealerHand.isBust();

        let totalWinAmount = 0;
        const handResults = [];

        // Evaluate each hand
        for (let i = 0; i < this.playerHands.length; i++) {
            const hand = this.playerHands[i];
            const handValue = hand.getValue();
            const bet = this.handBets[i];
            let result;
            let winAmount = 0;

            if (hand.isBust()) {
                result = 'bust';
                winAmount = 0;
                this.stats.losses++;
            } else if (dealerBust) {
                result = 'win';
                winAmount = bet * 2;
                this.stats.wins++;
            } else if (handValue > dealerValue) {
                result = 'win';
                winAmount = bet * 2;
                this.stats.wins++;
            } else if (handValue < dealerValue) {
                result = 'loss';
                winAmount = 0;
                this.stats.losses++;
            } else {
                result = 'tie';
                winAmount = bet;
                this.stats.ties++;
            }

            totalWinAmount += winAmount;
            handResults.push({
                handIndex: i,
                result,
                bet,
                winAmount: winAmount - (result === 'tie' ? bet : 0),
                handValue
            });
        }

        this.playerBalance += totalWinAmount;

        // Calculate net win for display
        const totalBet = this.handBets.reduce((a, b) => a + b, 0);
        const netWin = totalWinAmount - totalBet;

        this.lastResult = 'split_' + (netWin > 0 ? 'win' : netWin < 0 ? 'loss' : 'tie');

        return {
            result: this.lastResult,
            split: true,
            handResults,
            totalWinAmount: netWin,
            dealerHand: dealerValue,
            balance: this.playerBalance
        };
    }

    // Track if player's decision matches optimal strategy
    trackDecision(action) {
        this.stats.totalPlays++;

        const playerSum = this.playerHand.getValue();
        const dealerCard = this.dealerHand.getDealerShowing();
        const usableAce = this.playerHand.hasUsableAce();

        const optimalAction = this.mdp.getOptimalAction(playerSum, dealerCard, usableAce);

        if (action === optimalAction) {
            this.stats.optimalPlays++;
        }
    }

    // Get current optimal action
    getRecommendedAction() {
        if (this.gameState !== 'playing') return null;

        const currentHand = this.isSplit ? this.playerHands[this.currentHandIndex] : this.playerHand;
        const playerSum = currentHand.getValue();
        const dealerCard = this.dealerHand.getDealerShowing();
        const usableAce = currentHand.hasUsableAce();

        return this.mdp.getOptimalAction(playerSum, dealerCard, usableAce);
    }

    // Get action values for display
    getActionAnalysis() {
        if (this.gameState !== 'playing') return null;

        const currentHand = this.isSplit ? this.playerHands[this.currentHandIndex] : this.playerHand;
        const playerSum = currentHand.getValue();
        const dealerCard = this.dealerHand.getDealerShowing();
        const usableAce = currentHand.hasUsableAce();

        const values = this.mdp.getActionValues(playerSum, dealerCard, usableAce);
        const stateValue = this.mdp.getStateValue(playerSum, dealerCard, usableAce);

        return {
            hit: values.hit,
            stand: values.stand,
            stateValue: stateValue,
            optimal: values.hit > values.stand ? 'HIT' : 'STAND'
        };
    }

    // Get statistics
    getStats() {
        return {
            ...this.stats,
            optimalPlayPercentage: this.stats.totalPlays > 0
                ? (this.stats.optimalPlays / this.stats.totalPlays * 100).toFixed(1)
                : 0
        };
    }

    // Get current game state
    getCurrentState() {
        return {
            gameState: this.gameState,
            playerHand: this.isSplit ? [] : this.playerHand.getCards(),
            playerHands: this.isSplit ? this.playerHands.map(h => h.getCards()) : [],
            currentHandIndex: this.currentHandIndex,
            isSplit: this.isSplit,
            splitFromAces: this.splitFromAces,
            dealerHand: this.dealerHand.getCards(),
            playerValue: this.isSplit ? 0 : this.playerHand.getValue(),
            playerValues: this.isSplit ? this.playerHands.map(h => h.getValue()) : [],
            dealerValue: this.dealerHand.getValue(),
            dealerShowing: this.gameState === 'playing' || this.gameState === 'dealer_turn' ? [this.dealerHand.getCards()[0]] : this.dealerHand.getCards(),
            balance: this.playerBalance,
            currentBet: this.currentBet,
            handBets: this.handBets,
            canDouble: this.canDouble && this.playerBalance >= (this.isSplit ? this.handBets[this.currentHandIndex] : this.currentBet),
            canSplit: this.canSplit && this.playerBalance >= this.currentBet,
            lastResult: this.lastResult
        };
    }

    // Reset statistics
    resetStats() {
        this.stats = {
            gamesPlayed: 0,
            wins: 0,
            losses: 0,
            ties: 0,
            blackjacks: 0,
            optimalPlays: 0,
            totalPlays: 0
        };
    }
}
