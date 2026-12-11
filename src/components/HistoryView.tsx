import React from 'react';
import { CheckCircle2, Clock, Trash2, XCircle } from 'lucide-react';
import { deleteMyPrediction, updateMyPredictionOutcome } from '../services/firestoreService';
import type { Language, MemberPrediction } from '../types';

interface HistoryViewProps {
  uid: string;
  language: Language;
  predictions: MemberPrediction[];
  onRefresh: () => Promise<void>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  uid,
  language,
  predictions,
  onRefresh,
}) => {
  const [errorMsg, setErrorMsg] = React.useState('');
  const wonCount = predictions.filter((p) => p.outcome === 'won').length;
  const settledCount = predictions.filter((p) => p.outcome === 'won' || p.outcome === 'lost').length;
  const winRate = settledCount > 0 ? Math.round((wonCount / settledCount) * 100) : 0;

  const handleSetOutcome = async (id: string, outcome: MemberPrediction['outcome']) => {
    setErrorMsg('');
    try {
      await updateMyPredictionOutcome(uid, id, outcome);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour.');
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg('');
    try {
      await deleteMyPrediction(uid, id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur suppression.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            HISTORIQUE DES PRONOSTICS
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'mg'
              ? 'Angon-drakitra manokana ho anao irery ihany.'
              : 'Espace strictement personnel et isolé par membre.'}
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono-num">
          <span className="font-bold text-slate-700 dark:text-slate-300">
            {predictions.length} {language === 'mg' ? 'voatahiry' : 'total'}
          </span>
          <span className="font-bold text-emerald-600 dark:text-emerald-400">
            {winRate}% {language === 'mg' ? 'fahombiazana' : 'réussite'}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-2.5 text-xs font-medium text-red-600 dark:text-red-400">
          {errorMsg}
        </div>
      )}

      {predictions.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-8 text-center">
          <Clock className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {language === 'mg'
              ? 'Mbola tsy misy pronostic voatahiry.'
              : 'Aucun pronostic enregistré pour le moment.'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {language === 'mg'
              ? 'Mandehana ao amin’ny PREDICT mba hitahiry fanadihadiana.'
              : 'Allez dans PREDICT pour sauvegarder vos analyses.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {predictions.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {item.league} · {item.matchTime} ·{' '}
                    {item.category === 'football_virtuel_bet261' ? 'BET261' : 'RÉEL'}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {item.homeTeam} vs {item.awayTeam}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  aria-label="Supprimer"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  {item.selectedPick}
                </span>
                <span className="font-mono-num text-slate-500">{item.confidence}%</span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300">{item.aiSummary}</p>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleSetOutcome(item.id, 'won')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                    item.outcome === 'won'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {language === 'mg' ? 'Nandresy' : 'Gagné'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSetOutcome(item.id, 'lost')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                    item.outcome === 'lost'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {language === 'mg' ? 'Resy' : 'Perdu'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSetOutcome(item.id, 'pending')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                    item.outcome === 'pending'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {language === 'mg' ? 'Miandry' : 'En attente'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
