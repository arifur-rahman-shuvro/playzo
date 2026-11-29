import { createBrowserRouter } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import { RouteError } from '@/components/common/RouteError';
import { HomePage } from '@/features/home/HomePage';
import { LibraryPage } from '@/features/library/LibraryPage';
import { CategoryPage } from '@/features/library/CategoryPage';
import { GameDetailsPage } from '@/features/game-details/GameDetailsPage';
import { PlayPage } from '@/features/gameplay/PlayPage';
import { NotFoundPage } from '@/features/NotFoundPage';

const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export const router = createBrowserRouter(
  [
    {
      element: <Layout />,
      errorElement: <RouteError />,
      children: [
        { path: '/', element: <HomePage /> },
        { path: '/games', element: <LibraryPage /> },
        { path: '/games/:slug', element: <GameDetailsPage /> },
        { path: '/categories/:id', element: <CategoryPage /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
    // Gameplay uses its own full-viewport shell (no site header/footer).
    { path: '/play/:slug', element: <PlayPage />, errorElement: <RouteError /> },
  ],
  { basename, future: { v7_relativeSplatPath: true, v7_fetcherPersist: true, v7_normalizeFormMethod: true, v7_partialHydration: true, v7_skipActionErrorRevalidation: true } },
);
