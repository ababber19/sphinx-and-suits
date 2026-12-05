import "./styles/global.css";
import { useGameStore } from "./store/gameStore";
import { GameTable } from "./components/GameTable";
import styles from "./App.module.css";

/**
 * Root component. Renders a lobby screen before the game starts,
 * then switches to the GameTable once a game is in progress.
 * No router — phase-conditional rendering only.
 */
export function App() {
  const { gameState, startGame } = useGameStore();

  if (gameState) {
    return <GameTable />;
  }

  return (
    <div className={styles.lobby}>
      <h1 className={styles.title}>Ninety-Nine</h1>
      <button
        className={styles.startButton}
        onClick={() =>
          startGame({
            modeConfig: { mode: "roundBased", rounds: 3 },
            variants: {},
            playerCount: 3,
          })
        }
      >
        Start Game
      </button>
    </div>
  );
}
