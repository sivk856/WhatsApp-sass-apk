import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { cn } from '../lib/utils';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false, className }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={cn(
          'flex items-center justify-center gap-2 rounded-xl bg-[#25D366] text-black font-bold hover:bg-[#25D366]/90 transition-colors cursor-pointer',
          compact ? 'px-3 py-1.5 text-xs' : 'w-full px-4 py-2.5 text-xs',
          className
        )}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{compact ? 'Install' : 'Install App Mode'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={cn(
            'flex items-center justify-center gap-2 rounded-xl bg-[#25D366]/10 border border-[#25D366]/30 text-[#25D366] font-bold hover:bg-[#25D366]/20 transition-colors cursor-pointer',
            compact ? 'px-3 py-1.5 text-xs' : 'w-full px-4 py-2.5 text-xs',
            className
          )}
        >
          <Share className="w-3.5 h-3.5" />
          <span>{compact ? 'Install' : 'Add to Home Screen'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#1a1a1a] border border-[#2a2a2a] p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white">Install on iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-sm text-gray-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Tap the <strong className="text-white">Share</strong> button in Safari.</li>
                <li>Scroll down and select <strong className="text-white">Add to Home Screen</strong>.</li>
                <li>Tap <strong className="text-white">Add</strong> to launch WA Cloud in full app mode.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-[#25D366] text-black py-2.5 text-sm font-bold hover:bg-[#25D366]/90"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
