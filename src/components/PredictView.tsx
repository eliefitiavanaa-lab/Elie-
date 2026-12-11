import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, Bot, Check, Cpu, Plus, Sparkles, Trophy } from 'lucide-react';
import { translations } from '../i18n';
import { analyzeMatchWithAI } from '../services/api';
import { saveMyPrediction } from '../services/firestoreService';
import type {
  FootballMatch,
  Language,
  MatchAnalysisResult,
  MatchCategory,
  UserProfile,
} from '../types';

const REAL_TEAM_PLAYERS: Record<string, string[]> = {
  'Arsenal': ['Bukayo Saka', 'Martin Ødegaard', 'Declan Rice'],
  'Manchester City': ['Erling Haaland', 'Kevin De Bruyne', 'Phil Foden'],
  'Real Madrid': ['Kylian Mbappé', 'Vinicius Jr', 'Jude Bellingham'],
  'FC Barcelone': ['Lamine Yamal', 'Robert Lewandowski', 'Pedri'],
  'Paris SG': ['Ousmane Dembélé', 'Bradley Barcola', 'Vitinha'],
  'Bayern Munich': ['Harry Kane', 'Jamal Musiala', 'Leroy Sané'],
  'Inter Milan': ['Lautaro Martínez', 'Marcus Thuram', 'Hakan Çalhanoğlu'],
  'AC Milan': ['Rafael Leão', 'Christian Pulisic', 'Theo Hernández'],
  'Bayer Leverkusen': ['Florian Wirtz', 'Victor Boniface', 'Alejandro Grimaldo'],
  'AS Roma': ['Paulo Dybala', 'Romelu Lukaku', 'Lorenzo Pellegrini'],
};

function getStarPlayersForMatch(homeTeam: string, awayTeam: string) {
  const homePlayers = REAL_TEAM_PLAYERS[homeTeam] || ['Buteur Principal', 'Milieu Clé', 'Capitaine'];
  const awayPlayers = REAL_TEAM_PLAYERS[awayTeam] || ['Buteur Principal', 'Milieu Clé', 'Capitaine'];
  return { homePlayers, awayPlayers };
}

interface PredictViewProps {
  profile: UserProfile;
  language: Language;
  matches: FootballMatch[];
  initialCategory?: 'all' | MatchCategory;
  onlyLiveOrMatchReel?: boolean;
  onPredictionSaved: () => Promise<void>;
}

export const PredictView: React.FC<PredictViewProps> = ({
  profile,
  language,
  matches,
  initialCategory = 'all',
  onlyLiveOrMatchReel = false,
  onPredictionSaved,
}) => {
  const t = translations[language];
  const [categoryFilter, setCategoryFilter] = useState<'all' | MatchCategory>(initialCategory);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [aiResults, setAiResults] = useState<Record<string, MatchAnalysisResult>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setCategoryFilter(initialCategory);
  }, [initialCategory]);

  // Custom Match Analyzer state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customCategory, setCustomCategory] = useState<MatchCategory>('football_reel');
  const [customLeague, setCustomLeague] = useState('Premier League');
  const [customHome, setCustomHome] = useState('');
  const [customAway, setCustomAway] = useState('');
  const [customOddsHome, setCustomOddsHome] = useState('2.10');
  const [customOddsDraw, setCustomOddsDraw] = useState('3.30');
  const [customOddsAway, setCustomOddsAway] = useState('3.20');
  const [customResult, setCustomResult] = useState<MatchAnalysisResult | null>(null);
  const [customLoading, setCustomLoading] = useState(false);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (onlyLiveOrMatchReel && m.category !== 'football_reel') return false;
      if (categoryFilter === 'all') return true;
      return m.category === categoryFilter;
    });
  }, [matches, categoryFilter, onlyLiveOrMatchReel]);

  const handleAnalyzeMatch = async (match: FootballMatch) => {
    setErrorMsg('');
    setAnalyzingId(match.id);
    try {
      const result = await analyzeMatchWithAI({
        category: match.category,
        league: match.league,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        oddsHome: match.oddsHome,
        oddsDraw: match.oddsDraw,
        oddsAway: match.oddsAway,
      });
      setAiResults((prev) => ({ ...prev, [match.id]: result }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur d’analyse IA.');
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleSaveMatchPrediction = async (match: FootballMatch) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSavingId(match.id);
    try {
      const ai = aiResults[match.id];
      const pick = ai?.recommendedPick || match.aiPick;
      const confidence = ai?.confidence || match.confidence;
      const summary =
        language === 'mg'
          ? ai?.analysisMg || match.analysisMg
          : ai?.analysisFr || match.analysisFr;

      await saveMyPrediction(profile.uid, {
        category: match.category,
        league: match.league,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        matchTime: match.kickoffLabel,
        selectedPick: pick,
        confidence,
        aiSummary: summary,
        odds: `${match.oddsHome} / ${match.oddsDraw} / ${match.oddsAway}`,
        outcome: 'pending',
      });
      setSavedIds((prev) => ({ ...prev, [match.id]: true }));
      await onPredictionSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSavingId(null);
    }
  };

  const handleCustomAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customHome.trim() || !customAway.trim()) return;
    setErrorMsg('');
    setCustomLoading(true);
    try {
      const result = await analyzeMatchWithAI({
        category: customCategory,
        league: customLeague,
        homeTeam: customHome.trim(),
        awayTeam: customAway.trim(),
        oddsHome: customOddsHome,
        oddsDraw: customOddsDraw,
        oddsAway: customOddsAway,
      });
      setCustomResult(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur d’analyse personnalisée.');
    } finally {
      setCustomLoading(false);
    }
  };

  const handleSaveCustom = async () => {
    if (!customResult) return;
    setErrorMsg('');
    setSuccessMsg('');
    setCustomLoading(true);
    try {
      await saveMyPrediction(profile.uid, {
        category: customCategory,
        league: customLeague.trim() || 'Football',
        homeTeam: customHome.trim(),
        awayTeam: customAway.trim(),
        matchTime: language === 'mg' ? 'Fanadihadiana manokana' : 'Analyse personnalisée',
        selectedPick: customResult.recommendedPick,
        confidence: customResult.confidence,
        aiSummary: language === 'mg' ? customResult.analysisMg : customResult.analysisFr,
        odds: `${customOddsHome} / ${customOddsDraw} / ${customOddsAway}`,
        outcome: 'pending',
      });
      setShowCustomForm(false);
      setCustomResult(null);
      setCustomHome('');
      setCustomAway('');
      setSuccessMsg(
        language === 'mg'
          ? 'Voatahiry ao amin’ny Historique ny fanadihadiana.'
          : 'Analyse enregistrée dans votre historique.'
      );
      await onPredictionSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setCustomLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Custom Trigger */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {onlyLiveOrMatchReel
              ? t.menuMatchReel
              : categoryFilter === 'football_virtuel_bet261'
              ? t.menuBet261
              : categoryFilter === 'football_reel'
              ? t.menuFootballReel
              : 'PREDICT – ALL FOOTBALL'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'mg'
              ? 'Sokajy Football Réel sy Football Virtuel – Bet261 miaraka amin’ny valin’ny fanadihadiana.'
              : 'Analyses et pronostics Football Réel et Football Virtuel – Bet261.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomForm((prev) => !prev)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {language === 'mg' ? 'Hadihadiana lalao hafa' : 'Analyser un match'}
        </button>
      </div>

      {/* Category Filter Tabs */}
      {!onlyLiveOrMatchReel && (
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors px-2 whitespace-nowrap truncate ${
              categoryFilter === 'all'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {language === 'mg' ? 'Rehetra' : 'Tous'}
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('football_reel')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors px-2 whitespace-nowrap truncate ${
              categoryFilter === 'football_reel'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            FOOTBALL RÉEL
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('football_virtuel_bet261')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors px-2 whitespace-nowrap truncate ${
              categoryFilter === 'football_virtuel_bet261'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            BET261 VIRTUEL
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          {successMsg}
        </div>
      )}

      {/* Custom Match Form */}
      {showCustomForm && (
        <form
          onSubmit={handleCustomAnalyze}
          className="rounded-2xl bg-white dark:bg-[#0F172A] border border-amber-500/40 p-4 space-y-3 shadow-md"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            {language === 'mg' ? 'Famakafakana lalao vaovao' : 'Nouvelle analyse de match'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value as MatchCategory)}
              className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-sm"
            >
              <option value="football_reel">FOOTBALL RÉEL</option>
              <option value="football_virtuel_bet261">FOOTBALL VIRTUEL – BET261</option>
            </select>
            <input
              type="text"
              value={customLeague}
              onChange={(e) => setCustomLeague(e.target.value)}
              placeholder="Compétition (ex: Premier League)"
              className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-sm"
            />
            <input
              type="text"
              required
              value={customHome}
              onChange={(e) => setCustomHome(e.target.value)}
              placeholder={language === 'mg' ? 'Ekipa ao an-trano' : 'Équipe à domicile'}
              className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-sm"
            />
            <input
              type="text"
              required
              value={customAway}
              onChange={(e) => setCustomAway(e.target.value)}
              placeholder={language === 'mg' ? 'Ekipa vahiny' : 'Équipe à l’extérieur'}
              className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={customOddsHome}
              onChange={(e) => setCustomOddsHome(e.target.value)}
              placeholder="Cote 1"
              className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-xs font-mono-num"
            />
            <input
              type="text"
              value={customOddsDraw}
              onChange={(e) => setCustomOddsDraw(e.target.value)}
              placeholder="Cote X"
              className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-xs font-mono-num"
            />
            <input
              type="text"
              value={customOddsAway}
              onChange={(e) => setCustomOddsAway(e.target.value)}
              placeholder="Cote 2"
              className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 px-3 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            disabled={customLoading}
            className="w-full min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
          >
            {customLoading ? '...' : t.analyzeAi}
          </button>

          {customResult && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {customResult.recommendedPick}
                </span>
                <span className="font-mono-num text-xs font-bold text-amber-500">
                  {customResult.confidence}% · Score {customResult.expectedScore}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {language === 'mg' ? customResult.analysisMg : customResult.analysisFr}
              </p>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="w-full min-h-[42px] rounded-xl bg-[#0A192F] dark:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <BookmarkPlus className="w-4 h-4" />
                {t.savePrediction}
              </button>
            </div>
          )}
        </form>
      )}

      {/* Match Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredMatches.map((match) => {
          const liveAi = aiResults[match.id];
          const confidence = liveAi?.confidence ?? match.confidence;
          const pick = liveAi?.recommendedPick ?? match.aiPick;
          const explanation =
            language === 'mg'
              ? liveAi?.analysisMg || match.analysisMg
              : liveAi?.analysisFr || match.analysisFr;

          return (
            <article
              key={match.id}
              className="rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4 shadow-sm"
            >
              <div>
                {/* Clean unboxed metadata row */}
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    {match.category === 'football_virtuel_bet261' ? (
                      <Cpu className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <Trophy className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-700 dark:text-slate-300 truncate">
                      {match.league}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{match.kickoffLabel}</span>
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    {match.category === 'football_virtuel_bet261' ? 'BET261' : 'RÉEL'}
                  </span>
                </div>

                {/* Teams & Prominent Scoreboard */}
                <div className="mt-3 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                      {match.homeTeam} vs {match.awayTeam}
                    </h3>
                    <div className="flex items-center gap-2 font-mono-num text-xs text-slate-600 dark:text-slate-300 shrink-0">
                      <span>1: {match.oddsHome}</span>
                      <span>X: {match.oddsDraw}</span>
                      <span>2: {match.oddsAway}</span>
                    </div>
                  </div>

                  {/* Prominent Digital Scoreboard */}
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 dark:from-[#070D19] dark:to-slate-900 border border-emerald-500/40 flex items-center justify-between text-white shadow-lg">
                    <div className="min-w-0 flex-1 text-left pr-2">
                      <span className="text-xs font-extrabold text-slate-100 truncate block">
                        {match.homeTeam}
                      </span>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                        {language === 'mg' ? 'Trano' : 'Domicile'}
                      </span>
                    </div>

                    <div className="px-4 py-1.5 rounded-xl bg-emerald-500/25 border border-emerald-500/50 flex items-center gap-2 font-mono-num text-xl font-extrabold text-emerald-300 tracking-wider shadow-inner shrink-0">
                      <span>{match.scoreHome}</span>
                      <span className="text-emerald-500 font-bold">:</span>
                      <span>{match.scoreAway}</span>
                    </div>

                    <div className="min-w-0 flex-1 text-right pl-2">
                      <span className="text-xs font-extrabold text-slate-100 truncate block">
                        {match.awayTeam}
                      </span>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                        {language === 'mg' ? 'Vahiny' : 'Extérieur'}
                      </span>
                    </div>
                  </div>

                  {/* Star Player Names / Buteurs clés for Football Réel */}
                  {match.category === 'football_reel' && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                        <span>
                          {language === 'mg'
                            ? 'Mpilalao manan-danja & Buteurs clés :'
                            : 'Joueurs clés & Buteurs vedettes :'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        <div className="bg-white/70 dark:bg-slate-900/70 p-1.5 rounded-lg border border-amber-500/20 truncate">
                          <span className="text-[10px] font-bold text-amber-500 block truncate">
                            {match.homeTeam}
                          </span>
                          <span className="text-slate-900 dark:text-white font-semibold truncate block">
                            {getStarPlayersForMatch(match.homeTeam, match.awayTeam).homePlayers.join(', ')}
                          </span>
                        </div>
                        <div className="bg-white/70 dark:bg-slate-900/70 p-1.5 rounded-lg border border-amber-500/20 truncate">
                          <span className="text-[10px] font-bold text-amber-500 block truncate">
                            {match.awayTeam}
                          </span>
                          <span className="text-slate-900 dark:text-white font-semibold truncate block">
                            {getStarPlayersForMatch(match.homeTeam, match.awayTeam).awayPlayers.join(', ')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Analysis Block */}
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      {pick}
                    </span>
                    <span className="font-mono-num text-xs font-bold text-amber-600 dark:text-amber-400">
                      {confidence}%
                    </span>
                  </div>

                  {liveAi && (
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-num text-slate-600 dark:text-slate-300 py-1">
                      <span>1: {liveAi.probHome}%</span>
                      <span>X: {liveAi.probDraw}%</span>
                      <span>2: {liveAi.probAway}%</span>
                      <span>+2.5: {liveAi.over25Prob}%</span>
                      <span>BTTS: {liveAi.bttsProb}%</span>
                      <span>Score: {liveAi.expectedScore}</span>
                    </div>
                  )}

                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {explanation}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={analyzingId === match.id}
                  onClick={() => handleAnalyzeMatch(match)}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <Bot className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="truncate">
                    {analyzingId === match.id
                      ? '...'
                      : language === 'mg'
                      ? 'Robot IA'
                      : 'Analyser IA'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={savingId === match.id || Boolean(savedIds[match.id])}
                  onClick={() => handleSaveMatchPrediction(match)}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-75 ${
                    savedIds[match.id]
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950'
                  }`}
                >
                  {savedIds[match.id] ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span className="truncate">{language === 'mg' ? 'Voatahiry' : 'Enregistré'}</span>
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="w-4 h-4 shrink-0" />
                      <span className="truncate">{language === 'mg' ? 'Tehirizo' : 'Sauvegarder'}</span>
                    </>
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
