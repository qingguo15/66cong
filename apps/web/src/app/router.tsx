import { createBrowserRouter } from 'react-router-dom';
import App from './App';
import HomePage from '../pages/HomePage';
import CreateRoomPage from '../pages/CreateRoomPage';
import JoinPage from '../pages/JoinPage';
import RoomPage from '../pages/RoomPage';
import GamePage from '../pages/GamePage';
import HistoryPage from '../pages/HistoryPage';
import SummaryPage from '../pages/SummaryPage';
import MePage from '../pages/MePage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'create', element: <CreateRoomPage /> },
      { path: 'join', element: <JoinPage /> },
      { path: 'room/:code', element: <RoomPage /> },
      { path: 'game/:code', element: <GamePage /> },
      { path: 'history', element: <HistoryPage /> },
      { path: 'summary/:code', element: <SummaryPage /> },
      { path: 'me', element: <MePage /> },
      { path: '*', element: <HomePage /> },
    ],
  },
]);
