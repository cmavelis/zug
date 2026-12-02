import { ref } from 'vue';
import { createOrdersFromString } from '@/game/zugzwang/gameSetup';

export const useTutorialSolution = (
  boardState: any,
  solutionString: string,
) => {
  const showSolution = ref(false);
  const handleShowSolution = () => {
    // remove any existing orders
    const existingOrders: any[] =
      boardState.gameState.G.orders[boardState.client.playerID];
    existingOrders.forEach(boardState.client.moves.removeLastOrder);

    const solutionOrders = createOrdersFromString(
      boardState.gameState.G,
      solutionString,
    );
    solutionOrders.forEach((solutionOrder) => {
      boardState.client.moves.addOrder(solutionOrder);
    });
    showSolution.value = true;

    boardState.client.moves.endTurn();
  };
  return { showSolution, handleShowSolution };
};
