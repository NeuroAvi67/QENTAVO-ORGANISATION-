import React, { useMemo, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { EmptyState, LoadingSkeleton } from '../components/UIPrimitives';
import type { AssistantMode } from '../types/qentavo';

interface ModeOption {
  id: AssistantMode;
  label: string;
  description: string;
  defaultPrompt: string;
  restricted?: boolean;
}

const MODE_OPTIONS: ModeOption[] = [
  {
    id: 'org_assistant',
    label: 'Command Brief',
    description: 'Summarise active priorities, project milestones, and current organisational cadence.',
    defaultPrompt: 'Provide a concise executive brief of active projects, open deliverables, and upcoming deadlines.',
  },
  {
    id: 'task_assistant',
    label: 'Task Planner',
    description: 'Break down deadlines, identify blockers, and sequence next actions cleanly.',
    defaultPrompt: 'Review open tasks and suggest the most practical execution sequence for this week.',
  },
  {
    id: 'report_summariser',
    label: 'Report Synthesiser',
    description: 'Synthesise recent daily work updates into highlights, risks, and follow-ups.',
    defaultPrompt: 'Summarise the recent daily work reports into completed wins, blockers, and follow-up actions.',
  },
  {
    id: 'productivity_assistant',
    label: 'Focus & Cadence',
    description: 'Analyse workload distribution and recommend high-leverage focus blocks.',
    defaultPrompt: 'Analyse current task allocation and suggest how to reduce bottlenecks safely.',
  },
  {
    id: 'idea_assistant',
    label: 'Proposal Reviewer',
    description: 'Evaluate submitted innovation ideas for feasibility, clarity, and execution steps.',
    defaultPrompt: 'Evaluate recent innovation proposals and outline concrete pilot steps for the strongest ones.',
  },
  {
    id: 'admin_insights',
    label: 'Operational Audit',
    description: 'Deep operational health overview across all five workspaces, compliance, and risk.',
    defaultPrompt: 'Produce a complete operational audit covering task completion, report compliance, and project risks.',
    restricted: true,
  },
];

interface AssistantExchange {
  id: string;
  mode: AssistantMode;
  prompt: string;
  reply: string;
  timestamp: string;
}

export function AIAssistantPage() {
  const { isAdmin } = useAuth();
  const { snapshot, loading, pushToast } = useWorkspace();

  const availableModes = useMemo(
    () => MODE_OPTIONS.filter((m) => !m.restricted || isAdmin),
    [isAdmin]
  );

  const [selectedMode, setSelectedMode] = useState<AssistantMode>('org_assistant');
  const [prompt, setPrompt] = useState(MODE_OPTIONS[0].defaultPrompt);
  const [submitting, setSubmitting] = useState(false);
  const [remainingQuota, setRemainingQuota] = useState<number | null>(null);
  const [history, setHistory] = useState<AssistantExchange[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeModeMeta =
    availableModes.find((m) => m.id === selectedMode) || availableModes[0];

  function handleSelectMode(mode: ModeOption) {
    setSelectedMode(mode.id);
    setPrompt(mode.defaultPrompt);
    setErrorMsg(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (cleaned.length < 3) {
      setErrorMsg('Enter a clear prompt (minimum 3 characters).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await qentavoApi.askGeminiAssistant(selectedMode, cleaned);
      setRemainingQuota(res.remainingQuotaThisHour);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          mode: res.mode,
          prompt: cleaned,
          reply: res.reply,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      pushToast('success', 'AI response generated from live workspace data.');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach Gemini assistant Edge Function.';
      setErrorMsg(message);
      pushToast('error', message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-slate-200" aria-hidden="true" />
            <span>Gemini Operational Intelligence · Server-Side Proxy</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-white">AI Assistant</h2>
          <p className="text-sm text-slate-400">
            Query live QENTAVO projects, tasks, reports, and ideas through the server-authenticated
            Gemini assistant.
          </p>
        </div>
        {remainingQuota !== null && (
          <div className="text-xs font-mono-tabular px-3 py-1.5 rounded-lg bg-[#0B1120] border border-slate-800 text-slate-300 shrink-0">
            Hourly quota remaining: {remainingQuota} / 15
          </div>
        )}
      </div>

      {/* Mode Selection Grid */}
      <section aria-label="Assistant modes" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {availableModes.map((mode) => {
          const active = mode.id === selectedMode;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => handleSelectMode(mode)}
              className={`text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                active
                  ? 'bg-slate-200/10 border-slate-400/70 text-white'
                  : 'bg-[#0B1120] border-slate-800/80 text-slate-300 hover:border-slate-600'
              }`}
            >
              <p className="text-sm font-semibold text-white">{mode.label}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{mode.description}</p>
            </button>
          );
        })}
      </section>

      {/* Prompt Composer */}
      <section className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ai-prompt" className="text-xs font-medium text-slate-300">
              {activeModeMeta.label} Prompt
            </label>
            <span className="text-[11px] font-mono-tabular text-slate-500">
              Scoped to authorised database records
            </span>
          </div>
          <textarea
            id="ai-prompt"
            rows={3}
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about tasks, project blockers, daily reports, or innovation proposals..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-slate-400"
          />

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-950/40 border border-red-800/70 text-xs text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Powered via Supabase Edge Function (<span className="font-mono-tabular">GEMINI_API_KEY</span>{' '}
              free-tier secret).
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors disabled:opacity-50 min-h-[42px] shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submitting ? 'Analysing...' : 'Run Assistant'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Output Stream */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-white">Session Responses</h3>
        {history.length === 0 ? (
          <EmptyState
            title="Ready for Analysis"
            description="Select an assistant mode above and submit a prompt to analyse live QENTAVO records."
          />
        ) : (
          <div className="space-y-4">
            {history.map((item) => {
              const modeLabel =
                availableModes.find((m) => m.id === item.mode)?.label || item.mode;
              return (
                <article
                  key={item.id}
                  className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/70 text-xs font-mono-tabular text-slate-400">
                    <span className="text-slate-200 font-semibold">{modeLabel}</span>
                    <span>{item.timestamp}</span>
                  </div>
                  <p className="text-xs text-slate-400 italic">&ldquo;{item.prompt}&rdquo;</p>
                  <div className="text-sm text-slate-100 leading-relaxed whitespace-pre-wrap">
                    {item.reply}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
