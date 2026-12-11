import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Bot, Plus, Send, Shield } from 'lucide-react';
import { sendSupportMessageToRobot } from '../services/api';
import {
  addSupportMessage,
  createEscalationNotification,
  createSupportTicket,
  listSupportTickets,
  listTicketMessages,
  updateSupportTicket,
} from '../services/firestoreService';
import type { Language, SupportMessage, SupportTicket, UserProfile } from '../types';

interface SupportRobotViewProps {
  profile: UserProfile;
  language: Language;
  isCentreRobotMode?: boolean;
}

export const SupportRobotView: React.FC<SupportRobotViewProps> = ({
  profile,
  language,
  isCentreRobotMode = false,
}) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [newSubject, setNewSubject] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const loadTickets = async () => {
    const list = await listSupportTickets(profile.uid, false);
    setTickets(list);
    if (list.length > 0 && !activeTicket) {
      setActiveTicket(list[0]);
    }
  };

  useEffect(() => {
    void loadTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid]);

  useEffect(() => {
    if (!activeTicket) return;
    void listTicketMessages(activeTicket.id).then(setMessages);
  }, [activeTicket]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim()) return;
    setError('');
    try {
      const ticket = await createSupportTicket(profile, newSubject.trim());
      setNewSubject('');
      setTickets((prev) => [ticket, ...prev]);
      setActiveTicket(ticket);
      setMessages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création du ticket.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim()) return;
    setError('');
    setSending(true);
    try {
      let targetTicket = activeTicket;
      if (!targetTicket) {
        targetTicket = await createSupportTicket(
          profile,
          messageInput.trim().slice(0, 80)
        );
        setTickets((prev) => [targetTicket!, ...prev]);
        setActiveTicket(targetTicket);
      }

      const text = messageInput.trim();
      setMessageInput('');

      await addSupportMessage(targetTicket.id, {
        senderRole: 'member',
        senderUid: profile.uid,
        senderName: profile.displayName,
        text,
      });

      const refreshed = await listTicketMessages(targetTicket.id);
      setMessages(refreshed);

      // If Admin already intervened on this ticket, Robot MUST step back and NOT compete!
      if (targetTicket.adminActive) {
        await updateSupportTicket(targetTicket.id, {
          lastMessagePreview: text.slice(0, 180),
        });
        setSending(false);
        return;
      }

      // Otherwise Support Robot 24/7 replies in FR or MG
      const robotRes = await sendSupportMessageToRobot({
        message: text,
        language,
        history: refreshed.map((m) => ({ senderRole: m.senderRole, text: m.text })),
      });

      await addSupportMessage(targetTicket.id, {
        senderRole: 'robot',
        senderUid: profile.uid,
        senderName: 'Robot Support ÆF 24/24',
        text: robotRes.reply,
      });

      if (robotRes.escalateToAdmin && !targetTicket.escalatedToAdmin) {
        await updateSupportTicket(targetTicket.id, {
          status: 'escalated',
          escalatedToAdmin: true,
          lastMessagePreview: robotRes.reply.slice(0, 180),
        });
        await createEscalationNotification(
          profile.uid,
          profile.displayName,
          targetTicket.subject
        );
        setActiveTicket({ ...targetTicket, status: 'escalated', escalatedToAdmin: true });
      } else {
        await updateSupportTicket(targetTicket.id, {
          lastMessagePreview: robotRes.reply.slice(0, 180),
        });
      }

      const finalMsgs = await listTicketMessages(targetTicket.id);
      setMessages(finalMsgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de communication avec le Support.');
    } finally {
      setSending(false);
    }
  };

  const handleEscalateManually = async () => {
    if (!activeTicket || activeTicket.escalatedToAdmin) return;
    await updateSupportTicket(activeTicket.id, {
      status: 'escalated',
      escalatedToAdmin: true,
    });
    await createEscalationNotification(profile.uid, profile.displayName, activeTicket.subject);
    setActiveTicket({ ...activeTicket, status: 'escalated', escalatedToAdmin: true });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
          {isCentreRobotMode ? 'CENTRE ROBOT AI' : 'SUPPORT TECHNIQUE 24H/24'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {language === 'mg'
            ? 'Mamaly amin’ny teny Malagasy na Français 24/24. Tsy mahazo mangataka tenimiafina ny Robot.'
            : 'Assistance 24h/24 en Français ou Malagasy. Le Robot ne demande jamais de mot de passe.'}
        </p>
      </div>

      {/* Create Ticket Bar */}
      <form onSubmit={handleCreateTicket} className="flex gap-2">
        <input
          type="text"
          value={newSubject}
          onChange={(e) => setNewSubject(e.target.value)}
          placeholder={
            language === 'mg'
              ? 'Lohahevitra vaovao (ohatra: Olana amin’ny Predict)...'
              : 'Nouveau sujet d’assistance...'
          }
          className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 text-sm"
        />
        <button
          type="submit"
          className="min-h-[44px] px-4 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          {language === 'mg' ? 'Vaovao' : 'Créer'}
        </button>
      </form>

      {/* Ticket Selector */}
      {tickets.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {tickets.map((tk) => (
            <button
              key={tk.id}
              type="button"
              onClick={() => setActiveTicket(tk)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                activeTicket?.id === tk.id
                  ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                  : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tk.subject}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 px-3.5 py-2 text-xs">
          {error}
        </div>
      )}

      {/* Conversation Box */}
      <div className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 min-h-[340px]">
        {activeTicket && (
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              {activeTicket.adminActive ? (
                <Shield className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <Bot className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {activeTicket.adminActive
                  ? language === 'mg'
                    ? 'Ny Admin no mamaly mivantana (Robot miato)'
                    : 'Admin en ligne (Robot en pause)'
                  : activeTicket.escalatedToAdmin
                  ? language === 'mg'
                    ? 'Nalefa tany amin’ny Admin'
                    : 'Transmis à l’Admin'
                  : 'Robot Support ÆF 24/24'}
              </span>
            </div>
            {!activeTicket.escalatedToAdmin && !activeTicket.adminActive && (
              <button
                type="button"
                onClick={handleEscalateManually}
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 shrink-0"
              >
                <span>{language === 'mg' ? 'Antsoy ny Admin' : 'Contacter Admin'}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="flex-1 space-y-3 max-h-[380px] overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {language === 'mg'
                ? 'Apetraho eto ny fanontanianao amin’ny teny Malagasy na Français.'
                : 'Posez votre question ici en Français ou en Malagasy.'}
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  m.senderRole === 'member'
                    ? 'ml-auto bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950'
                    : m.senderRole === 'admin'
                    ? 'mr-auto bg-emerald-600 text-white'
                    : 'mr-auto bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                }`}
              >
                <span className="text-[10px] font-bold opacity-75 mb-1">{m.senderName}</span>
                <span className="whitespace-pre-wrap">{m.text}</span>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <input
            type="text"
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            placeholder={
              language === 'mg' ? 'Soraty eto ny hafatrao...' : 'Écrivez votre message...'
            }
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D19] border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={sending}
            aria-label="Envoyer"
            className="min-w-[46px] min-h-[44px] rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
