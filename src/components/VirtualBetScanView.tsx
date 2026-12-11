import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Bot,
  Camera,
  Check,
  ImagePlus,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { analyzeScreenshotWithAI } from '../services/api';
import { saveMyPrediction } from '../services/firestoreService';
import type {
  Language,
  ScreenshotMatchPrediction,
  ScreenshotPredictionResult,
  UserProfile,
} from '../types';

interface VirtualBetScanViewProps {
  profile: UserProfile;
  language: Language;
  onPredictionSaved: () => Promise<void>;
}

async function resizeScreenshotToBase64(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire l’image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format d’image non supporté.'));
    el.src = rawUrl;
  });

  // Preserve crisp horizontal text clarity even on tall Android/OPPO scrolling captures
  const maxWidth = 1440;
  const maxHeight = 3200;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }
  if (height > maxHeight) {
    width = Math.round((width * maxHeight) / height);
    height = maxHeight;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallbackMime = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
      ? file.type
      : 'image/jpeg';
    const base64 = rawUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    return { dataUrl: rawUrl, base64, mimeType: fallbackMime };
  }
  ctx.fillStyle = '#0B1222';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const outMime = 'image/jpeg';
  const dataUrl = canvas.toDataURL(outMime, 0.9);
  const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  return { dataUrl, base64, mimeType: outMime };
}

export const VirtualBetScanView: React.FC<VirtualBetScanViewProps> = ({
  profile,
  language,
  onPredictionSaved,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [notes, setNotes] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<ScreenshotPredictionResult | null>(null);
  const [savedIndices, setSavedIndices] = useState<Record<number, boolean>>({});
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setResult(null);
    setSavedIndices({});
    try {
      const processed = await resizeScreenshotToBase64(file);
      setPreviewUrl(processed.dataUrl);
      setImageBase64(processed.base64);
      setMimeType(processed.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement capture.');
    }
  };

  const handleClearImage = () => {
    setPreviewUrl('');
    setImageBase64('');
    setResult(null);
    setSavedIndices({});
    setError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageBase64) {
      setError(
        language === 'mg'
          ? 'Ampidiro aloha ny capture d’écran an’ny lalao.'
          : 'Veuillez d’abord importer une capture d’écran du match.'
      );
      return;
    }
    setError('');
    setSavedIndices({});
    setAnalyzing(true);
    try {
      const analysis = await analyzeScreenshotWithAI({
        imageBase64,
        mimeType,
        notes: notes.trim(),
      });
      setResult(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’analyse Robot IA.');
    } finally {
      setAnalyzing(false);
    }
  };

  const saveOneMatch = async (match: ScreenshotMatchPrediction, idx: number) => {
    if (savedIndices[idx]) return;
    const summaryText =
      language === 'mg'
        ? `${match.predictedWinner} | ${match.overUnderPick} | ${match.bttsPick} — ${match.analystSummaryMg}`
        : `${match.predictedWinner} | ${match.overUnderPick} | ${match.bttsPick} — ${match.analystSummaryFr}`;

    await saveMyPrediction(profile.uid, {
      category: 'football_virtuel_bet261',
      league: (match.league?.trim() || result?.league?.trim() || 'Bet Virtuel Capture').slice(0, 100),
      homeTeam: (match.homeTeam?.trim() || 'Équipe 1').slice(0, 100),
      awayTeam: (match.awayTeam?.trim() || 'Équipe 2').slice(0, 100),
      matchTime: `Capture #${match.matchIndex || idx + 1}`,
      selectedPick: (match.recommendedPick?.trim() || match.predictedWinner?.trim() || '1').slice(0, 80),
      confidence: Math.min(100, Math.max(0, Math.round(match.confidence || 72))),
      aiSummary: summaryText.trim().slice(0, 1500) || 'Analyse Capture Bet Virtuel',
      odds: (match.detectedOdds?.trim() || '-').slice(0, 30),
      outcome: 'pending',
    });
    setSavedIndices((prev) => ({ ...prev, [idx]: true }));
  };

  const handleSaveSingle = async (match: ScreenshotMatchPrediction, idx: number) => {
    setSavingIdx(idx);
    try {
      await saveOneMatch(match, idx);
      await onPredictionSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur sauvegarde.');
    } finally {
      setSavingIdx(null);
    }
  };

  const handleSaveAll = async () => {
    if (!result || !result.matches.length) return;
    setSavingAll(true);
    try {
      for (let i = 0; i < result.matches.length; i += 1) {
        if (!savedIndices[i]) {
          await saveOneMatch(result.matches[i], i);
        }
      }
      await onPredictionSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur sauvegarde.');
    } finally {
      setSavingAll(false);
    }
  };

  const allSaved =
    Boolean(result?.matches.length) &&
    result!.matches.every((_, idx) => Boolean(savedIndices[idx]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <Camera className="w-6 h-6 text-amber-500 shrink-0" />
          BET VIRTUEL · CAPTURE IA
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {language === 'mg'
            ? 'Ampidiro ny capture d’écran : alahatry ny Robot (mitovy amin’ny mpandinika rehetra) eo ambany daholo ny valin’ny lalao rehetra.'
            : 'Importez votre capture d’écran : le Robot (collège de tous les analystes) affiche ci-dessous la prédiction de chaque match.'}
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      <form
        onSubmit={handleAnalyze}
        className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
          id="bet-virtuel-screenshot-input"
        />

        {!previewUrl ? (
          <label
            htmlFor="bet-virtuel-screenshot-input"
            className="min-h-[165px] rounded-2xl border-2 border-dashed border-amber-500/50 bg-amber-500/5 hover:bg-amber-500/10 flex flex-col items-center justify-center p-5 text-center cursor-pointer transition-colors"
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mb-3">
              <ImagePlus className="w-7 h-7" />
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {language === 'mg'
                ? 'Tsindrio eto hampiditra Capture d’écran'
                : 'Appuyez ici pour importer une Capture d’écran'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {language === 'mg'
                ? 'Sary lalao iray na lisitra lalao maro (Bet261 / Football Virtuel)'
                : 'Capture d’un match ou d’une liste complète de matchs'}
            </p>
          </label>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950">
              <img
                src={previewUrl}
                alt="Capture du match virtuel"
                className="w-full max-h-72 object-contain mx-auto"
              />
            </div>
            <div className="flex gap-2">
              <label
                htmlFor="bet-virtuel-screenshot-input"
                className="flex-1 min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                {language === 'mg' ? 'Hanolo sary' : 'Changer l’image'}
              </label>
              <button
                type="button"
                onClick={handleClearImage}
                className="min-h-[42px] px-4 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 font-semibold text-xs flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                {language === 'mg' ? 'Esory' : 'Retirer'}
              </button>
            </div>
          </div>
        )}

        <div>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              language === 'mg'
                ? 'Fanamarihana fanampiny (tsy voatery, ohatra: Bet261 cycle #12)'
                : 'Note optionnelle (ex: Bet261 cycle #12)'
            }
            className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3.5 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={analyzing || !imageBase64}
          className="w-full min-h-[48px] rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 shadow-md"
        >
          <Bot className="w-5 h-5" />
          {analyzing
            ? language === 'mg'
              ? 'Eo am-pamakafakana ny sary manontolo...'
              : 'Analyse complète de tous les matchs...'
            : language === 'mg'
            ? 'Hadihadiana daholo izay eo amin’ny sary'
            : 'Analyser tous les matchs de la capture'}
        </button>
      </form>

      {result && (
        <div className="space-y-4">
          {!result.isMatchScreenshot || result.matches.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-amber-500/40 p-5 space-y-2 shadow-sm">
              <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
                {language === 'mg'
                  ? 'Tsy nahitana lalao baolina kitra tao amin’ity sary ity.'
                  : 'Aucun match détecté sur cette capture d’écran.'}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {language === 'mg' ? result.overallConsensusMg : result.overallConsensusFr}
              </p>
            </div>
          ) : (
            <>
              {/* Global Multi-Analyst Summary */}
              <div className="rounded-3xl bg-gradient-to-br from-[#0A192F] to-[#0B3B2E] text-white p-5 space-y-3 shadow-lg border border-amber-400/25">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    {language === 'mg'
                      ? 'FEHIN-KEVITRY NY MPANDINIKA REHETRA'
                      : 'CONSENSUS DE TOUS LES ANALYSTES'}
                  </span>
                  <span className="font-mono-num text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-amber-500 text-slate-950">
                    {result.matches.length}{' '}
                    {language === 'mg' ? 'lalao hita' : 'match(s)'}
                  </span>
                </div>

                {result.league && (
                  <p className="text-xs font-semibold text-emerald-300">{result.league}</p>
                )}

                <p className="text-xs text-slate-100 leading-relaxed">
                  {language === 'mg' ? result.overallConsensusMg : result.overallConsensusFr}
                </p>

                <button
                  type="button"
                  disabled={savingAll || allSaved}
                  onClick={handleSaveAll}
                  className={`w-full min-h-[42px] rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                    allSaved
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {allSaved ? (
                    <>
                      <Check className="w-4 h-4" />
                      {language === 'mg'
                        ? 'Voatahiry daholo ao amin’ny Historique'
                        : 'Tous enregistrés dans l’historique'}
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="w-4 h-4" />
                      {savingAll
                        ? '...'
                        : language === 'mg'
                        ? 'Tehirizo daholo ny valiny rehetra'
                        : 'Tout enregistrer dans mon historique'}
                    </>
                  )}
                </button>
              </div>

              {/* Ordered Vertical List of All Matches from Screenshot */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white px-1">
                  {language === 'mg'
                    ? `Valin’ny lalao rehetra milahatra (${result.matches.length})`
                    : `Prédictions détaillées dans l’ordre (${result.matches.length})`}
                </h2>

                {result.matches.map((match, idx) => {
                  const isSaved = Boolean(savedIndices[idx]);
                  return (
                    <article
                      key={`${match.homeTeam}-${match.awayTeam}-${idx}`}
                      className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono-num text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[#0A192F] text-amber-400">
                              #{match.matchIndex || idx + 1}
                            </span>
                            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
                              {match.league || result.league || 'Football Virtuel'}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                            {match.homeTeam} vs {match.awayTeam}
                          </h3>
                          {match.detectedOdds && (
                            <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                              {language === 'mg' ? 'Cotes :' : 'Cotes :'} {match.detectedOdds}
                            </p>
                          )}
                        </div>
                        <span className="font-mono-num text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                          {match.confidence}%
                        </span>
                      </div>

                      {/* Winner Highlight */}
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300 flex items-center gap-1">
                            <Trophy className="w-3.5 h-3.5" />
                            {language === 'mg' ? 'Handresy :' : 'Vainqueur prédit :'}
                          </p>
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                            {match.predictedWinner}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {language === 'mg' ? 'Score' : 'Score'}
                          </p>
                          <p className="font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                            {match.expectedScore}
                          </p>
                        </div>
                      </div>

                      {/* Expert Consensus Markets */}
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div className="rounded-lg bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-800 p-2">
                          <p className="text-[10px] text-slate-500">
                            {language === 'mg' ? 'Safidy' : 'Pick sûr'}
                          </p>
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {match.recommendedPick}
                          </p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-800 p-2">
                          <p className="text-[10px] text-slate-500">
                            {language === 'mg' ? 'Baolina' : 'Buts'}
                          </p>
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {match.overUnderPick}
                          </p>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-800 p-2">
                          <p className="text-[10px] text-slate-500">BTTS</p>
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {match.bttsPick}
                          </p>
                        </div>
                      </div>

                      {/* 1 / X / 2 Probabilities */}
                      <div className="grid grid-cols-3 gap-2 text-center font-mono-num text-[11px]">
                        <div className="rounded-lg bg-slate-50 dark:bg-[#070D19] py-1.5">
                          <span className="text-slate-500">1: </span>
                          <strong className="text-slate-900 dark:text-white">{match.probHome}%</strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-[#070D19] py-1.5">
                          <span className="text-slate-500">X: </span>
                          <strong className="text-slate-900 dark:text-white">{match.probDraw}%</strong>
                        </div>
                        <div className="rounded-lg bg-slate-50 dark:bg-[#070D19] py-1.5">
                          <span className="text-slate-500">2: </span>
                          <strong className="text-slate-900 dark:text-white">{match.probAway}%</strong>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {language === 'mg' ? match.analystSummaryMg : match.analystSummaryFr}
                      </p>

                      <button
                        type="button"
                        disabled={savingIdx === idx || isSaved}
                        onClick={() => handleSaveSingle(match, idx)}
                        className={`w-full min-h-[40px] rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors ${
                          isSaved
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-amber-500 hover:text-slate-950'
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <Check className="w-4 h-4" />
                            {language === 'mg' ? 'Voatahiry' : 'Enregistré'}
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-4 h-4" />
                            {savingIdx === idx
                              ? '...'
                              : language === 'mg'
                              ? 'Tehirizo ity lalao ity'
                              : 'Enregistrer ce match'}
                          </>
                        )}
                      </button>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
