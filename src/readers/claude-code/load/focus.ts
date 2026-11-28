import type { LoadMode } from '../../../gateway/load/contract.js';
import { focusDetails, focusHistory, focusStatus } from './focus-status.js';

// Observe the agent's native Read results without selecting or supplying files.
export const focusMode: LoadMode = {
  id: 'focus',
  select: () => [],
  status: focusStatus,
  details: focusDetails,
  history: focusHistory,
};
