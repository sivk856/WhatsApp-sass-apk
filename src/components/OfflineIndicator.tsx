import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 right-4 lg:right-auto z-[90] flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-black shadow-xl">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline Mode — Showing cached app shell. Reconnect to sync messages.</span>
    </div>
  );
};
