import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { queryClient } from './lib/queries';
import { startWeergave } from './lib/weergave';
import { router } from './router';
import './styles/index.css';

startWeergave();

const houder = document.getElementById('root');
if (!houder) throw new Error('Het element #root ontbreekt in index.html');

createRoot(houder).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
