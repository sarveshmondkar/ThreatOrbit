import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { RouterProvider } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { router } from '@/routes';

/** Field errors from the API, e.g. { zThreshold: ['must be at least 3'] } -> "zThreshold: must be at least 3". */
const describe = (err: Error) => {
  const details = err instanceof ApiError && err.details && typeof err.details === 'object' ? (err.details as Record<string, string[]>) : null;
  const fields = details ? Object.entries(details).map(([k, v]) => `${k}: ${[v].flat().join(', ')}`) : [];
  return fields.length ? `${err.message}: ${fields.join('; ')}` : err.message;
};

const queryClient = new QueryClient({
  // Every failed change (save, delete, mark read, sync) is reported the same way.
  mutationCache: new MutationCache({ onError: (err) => toast.error(describe(err)) }),
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
