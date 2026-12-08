import { useState } from "react";
import type { BotDifficulty } from "@ninety-nine/types";
import "./styles/global.css";
import { useGameStore } from "./store/gameStore";
import { GameTable } from "./components/GameTable";
import styles from "./App.module.css";

export function App() {
  const { gameState, startGame } = useGameStore();
  const [opp1Difficulty, setOpp1Difficulty] = useState<BotDifficulty>("medium");
  const [opp2Difficulty, setOpp2Difficulty] = useState<BotDifficulty>("medium");

  if (gameState) {
    return <GameTable />;
  }

  return (
    <div className={styles.lobby}>
      <h1 className={styles.title}>Ninety-Nine</h1>
      <div className={styles.opponentSetup}>
        <div className={styles.opponentPicker}>
          <label className={styles.opponentLabel}>Opponent 1</label>
          <select
            className={styles.difficultySelect}
            value={opp1Difficulty}
            onChange={(e) => setOpp1Difficulty(e.target.value as BotDifficulty)}
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
        <div className={styles.opponentPicker}>
          <label className={styles.opponentLabel}>Opponent 2</label>
          <select
            className={styles.difficultySelect}
            value={opp2Difficulty}
            onChange={(e) => setOpp2Difficulty(e.target.value as BotDifficulty)}
          >
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
      </div>
      <button
        className={styles.startButton}
        onClick={() =>
          startGame(
            {
              modeConfig: { mode: "roundBased", rounds: 3 },
              variants: {},
              playerCount: 3,
            },
            {
              "player-1": opp1Difficulty,
              "player-2": opp2Difficulty,
            },
          )
        }
      >
        Start Game
      </button>
    </div>
  );
}
