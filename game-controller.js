// Game Controller - Manages UI and game flow

class GameController {
    constructor() {
        this.mdp = new BlackjackMDP();
        this.game = null;
        this.initialized = false;
        this.defaultBet = 10;
    }

    // Initialize everything
    async init() {
        console.log('Initializing MDP Blackjack...');

        // Compute optimal strategy (this may take a moment)
        this.mdp.valueIteration();

        // Create game instance
        this.game = new BlackjackGame(this.mdp);

        this.initialized = true;
        this.updateUI();

        console.log('Game ready!');
    }

    // Start new game with bet
    dealCards() {
        const betInput = document.getElementById('bet-amount');
        const bet = parseInt(betInput.value) || this.defaultBet;

        if (bet > this.game.playerBalance) {
            this.showNotification('Insufficient balance!', 'error');
            return;
        }

        if (bet <= 0) {
            this.showNotification('Invalid bet amount!', 'error');
            return;
        }

        const result = this.game.newGame(bet);

        if (result.error) {
            this.showNotification(result.error, 'error');
            return;
        }

        // Check for immediate game end (blackjacks)
        if (result.result) {
            this.handleGameResult(result);
        }

        this.updateUI();
        this.animateCardDeal();
    }

    // Player hits
    playerHit() {
        const result = this.game.hit();

        if (result.error) {
            this.showNotification(result.error, 'error');
            return;
        }

        this.updateUI();
        this.animateNewCard('player');

        if (result.bust) {
            setTimeout(() => this.handleGameResult(result), 500);
        }
    }

    // Player stands
    playerStand() {
        const result = this.game.stand();

        this.updateUI();

        setTimeout(() => {
            this.revealDealerCards();
            setTimeout(() => this.handleGameResult(result), 1000);
        }, 500);
    }

    // Player doubles down
    playerDouble() {
        const result = this.game.doubleDown();

        if (result.error) {
            this.showNotification(result.error, 'error');
            return;
        }

        this.updateUI();
        this.animateNewCard('player');

        // Check if moving to next hand or game over
        if (result.nextHand) {
            setTimeout(() => {
                this.showNotification(`Playing Hand ${result.handIndex + 1}`, 'info');
                this.updateUI();
            }, 500);
        } else {
            setTimeout(() => {
                this.revealDealerCards();
                setTimeout(() => this.handleGameResult(result), 1000);
            }, 500);
        }
    }

    // Player splits pair
    playerSplit() {
        const result = this.game.split();

        if (result.error) {
            this.showNotification(result.error, 'error');
            return;
        }

        if (result.splitAces) {
            // Split aces automatically stand
            this.showNotification('Split Aces! One card each, automatic stand.', 'info');
            setTimeout(() => {
                this.updateUI();
                this.revealDealerCards();
                setTimeout(() => this.handleGameResult(result), 1000);
            }, 500);
        } else {
            this.showNotification('Pair split! Play each hand separately.', 'info');
            this.updateUI();
        }
    }

    // Handle game result
    handleGameResult(result) {
        const messages = {
            'blackjack': '🎉 BLACKJACK! You win!',
            'win': '✓ You win!',
            'dealer_bust': '✓ Dealer busts! You win!',
            'loss': '✗ Dealer wins',
            'bust': '✗ Bust! You lose',
            'tie': '⊕ Push (tie)',
            'dealer_blackjack': '✗ Dealer has blackjack'
        };

        const message = messages[result.result] || 'Game over';
        const isWin = ['blackjack', 'win', 'dealer_bust'].includes(result.result);
        const isTie = result.result === 'tie';

        this.showNotification(
            message + (result.winAmount !== 0 ? ` ${result.winAmount > 0 ? '+' : ''}${result.winAmount} credits` : ''),
            isWin ? 'success' : (isTie ? 'info' : 'error')
        );

        this.updateUI();
    }

    // Update all UI elements
    updateUI() {
        this.updateBalance();
        this.updateCards();
        this.updateButtons();
        this.updateStrategy();
        this.updateStats();
    }

    // Update balance display
    updateBalance() {
        document.getElementById('balance').textContent = this.game.playerBalance;
        document.getElementById('current-bet').textContent = this.game.currentBet || 0;
    }

    // Update card displays
    updateCards() {
        const state = this.game.getCurrentState();

        // Player cards - check if split
        const playerCardsEl = document.getElementById('player-cards');

        if (state.isSplit) {
            // Display split hands
            playerCardsEl.innerHTML = `
                <div class="split-hands-container">
                    ${state.playerHands.map((hand, index) => `
                        <div class="split-hand ${index === state.currentHandIndex && state.gameState === 'playing' ? 'active-hand' : ''}">
                            <div class="hand-label-split">Hand ${index + 1}</div>
                            <div class="cards-container-split">
                                ${hand.map(card => this.renderCard(card)).join('')}
                            </div>
                            <div class="hand-total-split">${state.playerValues[index]}</div>
                        </div>
                    `).join('')}
                </div>
            `;

            // Update main total display
            const totalBet = state.handBets.reduce((a, b) => a + b, 0);
            document.getElementById('player-total').textContent = `Split (Bet: $${totalBet})`;
        } else {
            // Normal single hand display
            playerCardsEl.innerHTML = state.playerHand.map(card => this.renderCard(card)).join('');
            document.getElementById('player-total').textContent = state.playerValue;
        }

        // Dealer cards
        const dealerCardsEl = document.getElementById('dealer-cards');

        if (state.gameState === 'playing' || state.gameState === 'dealer_turn') {
            // Show only first card during player's turn
            if (state.gameState === 'playing') {
                dealerCardsEl.innerHTML = this.renderCard(state.dealerShowing[0]) + this.renderCardBack();
                document.getElementById('dealer-total').textContent = '?';
            } else {
                // Dealer's turn, show all cards
                dealerCardsEl.innerHTML = state.dealerHand.map(card => this.renderCard(card)).join('');
                document.getElementById('dealer-total').textContent = state.dealerValue;
            }
        } else {
            // Game over, show all cards
            dealerCardsEl.innerHTML = state.dealerHand.map(card => this.renderCard(card)).join('');
            document.getElementById('dealer-total').textContent = state.dealerValue;
        }
    }

    // Render a card
    renderCard(card) {
        const color = card.getColor();
        return `
      <div class="card ${color}">
        <div class="card-corner top-left">
          <div>${card.getRankDisplay()}</div>
          <div>${card.getSuitSymbol()}</div>
        </div>
        <div class="card-center">${card.getSuitSymbol()}</div>
        <div class="card-corner bottom-right">
          <div>${card.getRankDisplay()}</div>
          <div>${card.getSuitSymbol()}</div>
        </div>
      </div>
    `;
    }

    // Render card back
    renderCardBack() {
        return `
      <div class="card card-back">
        <div class="card-pattern"></div>
      </div>
    `;
    }

    // Update button states
    updateButtons() {
        const state = this.game.getCurrentState();
        const isPlaying = state.gameState === 'playing';
        const isBetting = state.gameState === 'betting' || state.gameState === 'game_over';

        document.getElementById('deal-btn').disabled = !isBetting;
        document.getElementById('hit-btn').disabled = !isPlaying || state.splitFromAces;
        document.getElementById('stand-btn').disabled = !isPlaying || state.splitFromAces;
        document.getElementById('double-btn').disabled = !isPlaying || !state.canDouble || state.splitFromAces;
        document.getElementById('split-btn').disabled = !isPlaying || !state.canSplit;

        // Update bet input
        document.getElementById('bet-amount').disabled = !isBetting;
    }

    // Update strategy advisor
    updateStrategy() {
        const state = this.game.getCurrentState();
        const advisorEl = document.getElementById('strategy-advisor');

        if (state.gameState !== 'playing') {
            advisorEl.innerHTML = '<p style="color: #888;">Place a bet to start</p>';
            return;
        }

        const analysis = this.game.getActionAnalysis();

        if (!analysis) return;

        const recommended = this.game.getRecommendedAction();
        const hitExpected = (analysis.hit * 100).toFixed(1);
        const standExpected = (analysis.stand * 100).toFixed(1);

        advisorEl.innerHTML = `
      <div class="strategy-item">
        <span class="strategy-label">Recommended:</span>
        <span class="strategy-value ${recommended === 'HIT' ? 'optimal' : ''}">${recommended}</span>
      </div>
      <div class="strategy-item">
        <span class="strategy-label">Hit Expected:</span>
        <span class="strategy-value">${hitExpected}%</span>
      </div>
      <div class="strategy-item">
        <span class="strategy-label">Stand Expected:</span>
        <span class="strategy-value">${standExpected}%</span>
      </div>
      <div class="strategy-item">
        <span class="strategy-label">State Value:</span>
        <span class="strategy-value">${(analysis.stateValue * 100).toFixed(1)}%</span>
      </div>
    `;
    }

    // Update statistics
    updateStats() {
        const stats = this.game.getStats();

        document.getElementById('games-played').textContent = stats.gamesPlayed;
        document.getElementById('win-rate').textContent =
            stats.gamesPlayed > 0
                ? ((stats.wins / stats.gamesPlayed) * 100).toFixed(1) + '%'
                : '0%';
        document.getElementById('optimal-rate').textContent = stats.optimalPlayPercentage + '%';
    }

    // Show notification
    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;

        document.body.appendChild(notification);

        setTimeout(() => notification.classList.add('show'), 10);

        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    // Animation: deal cards
    animateCardDeal() {
        const cards = document.querySelectorAll('.card');
        cards.forEach((card, index) => {
            card.style.animation = `dealCard 0.3s ease ${index * 0.1}s forwards`;
        });
    }

    // Animation: new card
    animateNewCard(target) {
        const cardsEl = document.getElementById(`${target}-cards`);
        const newCard = cardsEl.lastElementChild;
        if (newCard) {
            newCard.style.animation = 'dealCard 0.3s ease forwards';
        }
    }

    // Animation: reveal dealer cards
    revealDealerCards() {
        this.updateCards();
        const dealerCards = document.querySelectorAll('#dealer-cards .card');
        dealerCards.forEach((card, index) => {
            card.style.animation = `flipCard 0.3s ease ${index * 0.1}s forwards`;
        });
    }

    // Reset statistics
    resetStats() {
        if (confirm('Are you sure you want to reset all statistics?')) {
            this.game.resetStats();
            this.updateStats();
            this.showNotification('Statistics reset', 'info');
        }
    }

    // Show basic strategy chart
    showStrategyChart() {
        const chart = this.mdp.generateStrategyChart();

        let chartHTML = '<div class="strategy-chart-modal" onclick="this.remove()">';
        chartHTML += '<div class="strategy-chart-content" onclick="event.stopPropagation()">';
        chartHTML += '<h2>Basic Strategy Chart</h2>';
        chartHTML += '<p style="margin-bottom: 1rem; color: #888;">H = Hit, S = Stand</p>';

        // Hard totals
        chartHTML += '<h3>Hard Totals</h3>';
        chartHTML += '<table class="strategy-table"><thead><tr><th>Your Hand</th>';
        for (let dealer = 1; dealer <= 10; dealer++) {
            chartHTML += `<th>${dealer === 1 ? 'A' : dealer}</th>`;
        }
        chartHTML += '</tr></thead><tbody>';

        for (let player = 8; player <= 20; player++) {
            chartHTML += `<tr><td><strong>${player}</strong></td>`;
            for (let dealer = 1; dealer <= 10; dealer++) {
                const action = chart.hard[player][dealer];
                chartHTML += `<td class="${action === 'HIT' ? 'hit' : 'stand'}">${action[0]}</td>`;
            }
            chartHTML += '</tr>';
        }
        chartHTML += '</tbody></table>';

        // Soft totals
        chartHTML += '<h3 style="margin-top: 1.5rem;">Soft Totals (with Ace as 11)</h3>';
        chartHTML += '<table class="strategy-table"><thead><tr><th>Your Hand</th>';
        for (let dealer = 1; dealer <= 10; dealer++) {
            chartHTML += `<th>${dealer === 1 ? 'A' : dealer}</th>`;
        }
        chartHTML += '</tr></thead><tbody>';

        for (let player = 12; player <= 20; player++) {
            chartHTML += `<tr><td><strong>A + ${player - 11}</strong></td>`;
            for (let dealer = 1; dealer <= 10; dealer++) {
                const action = chart.soft[player][dealer];
                chartHTML += `<td class="${action === 'HIT' ? 'hit' : 'stand'}">${action[0]}</td>`;
            }
            chartHTML += '</tr>';
        }
        chartHTML += '</tbody></table>';

        chartHTML += '<button class="action-btn" onclick="this.parentElement.parentElement.remove()" style="margin-top: 1rem;">Close</button>';
        chartHTML += '</div></div>';

        document.body.insertAdjacentHTML('beforeend', chartHTML);
    }
}

// Global instance
let gameController;

// Initialize on page load
window.addEventListener('DOMContentLoaded', async () => {
    gameController = new GameController();
    await gameController.init();
});
