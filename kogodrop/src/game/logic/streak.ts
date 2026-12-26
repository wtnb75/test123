export interface StreakState {
    current: number;
    max: number;
}

export const initialStreak = (): StreakState => ({ current: 0, max: 0 });

// A correct answer extends the current streak and may raise the maximum;
// a wrong answer resets the current streak but keeps the maximum.
export const recordStreak = (state: StreakState, correct: boolean): StreakState => {
    if (!correct) {
        return { current: 0, max: state.max };
    }
    const current = state.current + 1;
    return { current, max: Math.max(state.max, current) };
};
