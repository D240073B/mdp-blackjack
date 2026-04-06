// Blackjack MDP Engine - Optimal Strategy Computation

class BlackjackState {
    constructor(playerSum, dealerCard, usableAce = false) {
        this.playerSum = playerSum;      // Player's hand total (4-21)
        this.dealerCard = dealerCard;     // Dealer's visible card (1-10, where 1=Ace)
        this.usableAce = usableAce;       // Can player use ace as 11 without busting?
    }

    // Create unique string identifier for this state
    toKey() {
        return `${this.playerSum},${this.dealerCard},${this.usableAce ? 1 : 0}`;
    }

    static fromKey(key) {
        const [playerSum, dealerCard, usableAce] = key.split(',').map(Number);
        return new BlackjackState(playerSum, dealerCard, usableAce === 1);
    }
}

class BlackjackMDP {
    constructor() {
        this.gamma = 1.0; // No discounting for blackjack (terminal game)
        this.stateValues = new Map();  // V(s) - state values
        this.qValues = new Map();      // Q(s,a) - state-action values
        this.policy = new Map();       // Optimal action for each state
        this.initialized = false;
    }

    // Get probability of drawing a specific card value (infinite deck assumption)
    getCardProbability(value) {
        if (value >= 2 && value <= 9) {
            return 1 / 13; // One card of each rank
        } else if (value === 10) {
            return 4 / 13; // 10, J, Q, K
        } else if (value === 1) {
            return 1 / 13; // Ace
        }
        return 0;
    }

    // Compute all possible outcomes when player hits
    getHitOutcomes(state) {
        const outcomes = [];

        // Try drawing each possible card
        for (let card = 1; card <= 10; card++) {
            const prob = this.getCardProbability(card);
            let newSum = state.playerSum + (card === 1 ? 11 : card);
            let newUsableAce = state.usableAce || (card === 1);

            // If bust with usable ace, convert ace to 1
            if (newSum > 21 && newUsableAce) {
                newSum -= 10;
                newUsableAce = false;
            }

            outcomes.push({
                probability: prob,
                newSum: newSum,
                usableAce: newUsableAce,
                bust: newSum > 21
            });
        }

        return outcomes;
    }

    // Simulate dealer's turn from a given starting card
    getDealerOutcomes(dealerCard) {
        // Memoization for dealer outcomes
        if (this.dealerOutcomesCache && this.dealerOutcomesCache[dealerCard]) {
            return this.dealerOutcomesCache[dealerCard];
        }

        if (!this.dealerOutcomesCache) {
            this.dealerOutcomesCache = {};
        }

        const outcomes = this.simulateDealerPlay(dealerCard === 1 ? 11 : dealerCard, dealerCard === 1);
        this.dealerOutcomesCache[dealerCard] = outcomes;
        return outcomes;
    }

    // Recursive simulation of dealer play
    simulateDealerPlay(dealerSum, dealerUsableAce) {
        // Dealer stands on 17+
        if (dealerSum >= 17 && dealerSum <= 21) {
            return [{ sum: dealerSum, probability: 1.0, bust: false }];
        }

        // Dealer busts
        if (dealerSum > 21) {
            return [{ sum: dealerSum, probability: 1.0, bust: true }];
        }

        // Dealer must hit
        const outcomes = [];
        for (let card = 1; card <= 10; card++) {
            const prob = this.getCardProbability(card);
            let newSum = dealerSum + (card === 1 ? 11 : card);
            let newUsableAce = dealerUsableAce || (card === 1);

            // Convert ace if busting
            if (newSum > 21 && newUsableAce) {
                newSum -= 10;
                newUsableAce = false;
            }

            const nextOutcomes = this.simulateDealerPlay(newSum, newUsableAce);
            for (const outcome of nextOutcomes) {
                outcomes.push({
                    sum: outcome.sum,
                    probability: prob * outcome.probability,
                    bust: outcome.bust
                });
            }
        }

        return outcomes;
    }

    // Calculate expected reward for player standing
    getStandReward(playerSum, dealerCard) {
        const dealerOutcomes = this.getDealerOutcomes(dealerCard);
        let expectedReward = 0;

        for (const outcome of dealerOutcomes) {
            if (outcome.bust) {
                expectedReward += outcome.probability * 1; // Win
            } else if (outcome.sum > playerSum) {
                expectedReward += outcome.probability * -1; // Loss
            } else if (outcome.sum < playerSum) {
                expectedReward += outcome.probability * 1; // Win
            } else {
                expectedReward += outcome.probability * 0; // Tie
            }
        }

        return expectedReward;
    }

    // Get Q-value for a state-action pair
    getQValue(state, action) {
        const key = `${state.toKey()},${action}`;
        return this.qValues.get(key) || 0;
    }

    // Set Q-value for a state-action pair
    setQValue(state, action, value) {
        const key = `${state.toKey()},${action}`;
        this.qValues.set(key, value);
    }

    // Value iteration algorithm
    valueIteration(iterations = 100, theta = 0.001) {
        console.log('Computing optimal blackjack strategy...');

        // Initialize all states
        for (let playerSum = 4; playerSum <= 21; playerSum++) {
            for (let dealerCard = 1; dealerCard <= 10; dealerCard++) {
                for (let usableAce of [false, true]) {
                    // Skip invalid states
                    if (playerSum < 12 && usableAce) continue; // Can't have usable ace with sum < 12

                    const state = new BlackjackState(playerSum, dealerCard, usableAce);
                    this.stateValues.set(state.toKey(), 0);
                }
            }
        }

        // Iterate to convergence
        for (let iter = 0; iter < iterations; iter++) {
            let delta = 0;

            for (let [stateKey, oldValue] of this.stateValues) {
                const state = BlackjackState.fromKey(stateKey);

                // Terminal states (21)
                if (state.playerSum === 21) {
                    this.stateValues.set(stateKey, 0);
                    continue;
                }

                // Compute Q-values for HIT and STAND
                const qHit = this.computeQValueHit(state);
                const qStand = this.computeQValueStand(state);

                this.setQValue(state, 'HIT', qHit);
                this.setQValue(state, 'STAND', qStand);

                // Take max for state value
                const newValue = Math.max(qHit, qStand);
                this.stateValues.set(stateKey, newValue);

                // Store optimal policy
                this.policy.set(stateKey, qHit > qStand ? 'HIT' : 'STAND');

                delta = Math.max(delta, Math.abs(oldValue - newValue));
            }

            if (delta < theta) {
                console.log(`Converged after ${iter + 1} iterations`);
                break;
            }
        }

        this.initialized = true;
        console.log('Optimal strategy computed!');
    }

    // Compute Q(s, HIT)
    computeQValueHit(state) {
        const outcomes = this.getHitOutcomes(state);
        let qValue = 0;

        for (const outcome of outcomes) {
            if (outcome.bust) {
                qValue += outcome.probability * -1; // Immediate loss
            } else {
                const nextState = new BlackjackState(outcome.newSum, state.dealerCard, outcome.usableAce);
                const nextValue = this.stateValues.get(nextState.toKey()) || 0;
                qValue += outcome.probability * nextValue;
            }
        }

        return qValue;
    }

    // Compute Q(s, STAND)
    computeQValueStand(state) {
        return this.getStandReward(state.playerSum, state.dealerCard);
    }

    // Get optimal action for a state
    getOptimalAction(playerSum, dealerCard, usableAce) {
        // Always hit on 11 or less
        if (playerSum <= 11) return 'HIT';

        // Always stand on 21
        if (playerSum === 21) return 'STAND';

        const state = new BlackjackState(playerSum, dealerCard, usableAce);
        return this.policy.get(state.toKey()) || 'STAND';
    }

    // Get state value
    getStateValue(playerSum, dealerCard, usableAce) {
        const state = new BlackjackState(playerSum, dealerCard, usableAce);
        return this.stateValues.get(state.toKey()) || 0;
    }

    // Get both Q-values for display
    getActionValues(playerSum, dealerCard, usableAce) {
        const state = new BlackjackState(playerSum, dealerCard, usableAce);
        return {
            hit: this.getQValue(state, 'HIT'),
            stand: this.getQValue(state, 'STAND')
        };
    }

    // Generate basic strategy chart for display
    generateStrategyChart() {
        const chart = {
            hard: {}, // Hard totals (no usable ace)
            soft: {}  // Soft totals (usable ace)
        };

        // Hard totals
        for (let playerSum = 4; playerSum <= 21; playerSum++) {
            chart.hard[playerSum] = {};
            for (let dealerCard = 1; dealerCard <= 10; dealerCard++) {
                chart.hard[playerSum][dealerCard] = this.getOptimalAction(playerSum, dealerCard, false);
            }
        }

        // Soft totals (with usable ace)
        for (let playerSum = 12; playerSum <= 21; playerSum++) {
            chart.soft[playerSum] = {};
            for (let dealerCard = 1; dealerCard <= 10; dealerCard++) {
                chart.soft[playerSum][dealerCard] = this.getOptimalAction(playerSum, dealerCard, true);
            }
        }

        return chart;
    }
}
