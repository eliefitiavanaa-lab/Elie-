import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { OfficialLogo } from './OfficialLogo';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Une erreur inattendue est survenue.' };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (friendly.startsWith('{')) {
        try {
          const parsed = JSON.parse(friendly) as { error?: string; operationType?: string };
          friendly = parsed.error || 'Accès ou opération Firestore refusée.';
        } catch {
          // keep original
        }
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070D19] p-6">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-6 text-center shadow-xl">
            <div className="flex justify-center mb-4">
              <OfficialLogo size="md" />
            </div>
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 mb-3">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Interruption de sécurité
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-sm px-4 py-2.5"
            >
              <RotateCcw className="w-4 h-4" />
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
