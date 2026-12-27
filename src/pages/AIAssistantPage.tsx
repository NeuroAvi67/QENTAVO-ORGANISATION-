import React, { useMemo, useState } from 'react';
import { Check, Copy, Send, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { EmptyState, LoadingSkeleton } from '../components/UIPrimitives';
import { MarkdownMessage } from '../components/MarkdownMessage';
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

const QUICK_PROMPTS: ReadonlyArray<{ label: string; mode: AssistantMode; prompt: string }> = [
  {
    label: 'Weekly Member Accomplishments',
    mode: 'org_assistant',
    prompt: 'What did each member accomplish this week based on submitted reports and completed tasks?',
  },
  {
    label: 'Active Projects & Blockers',
    mode: 'task_assistant',
    prompt: 'Which projects are active, what tasks are pending or blocked, and what should be prioritised next?',
  },
  {
    label: 'Unimplemented Ideas',
    mode: 'idea_assistant',
    prompt: 'Which submitted ideas have not been approved or implemented yet, and which look strongest?',
  },
  {
    label: 'Weekly Report Draft',
    mode: 'report_summariser',
    prompt: 'Generate a structured weekly organisational report summarising member updates, challenges, and next-week goals.',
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleCopyMessage(exchange: AssistantExchange) {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      pushToast('error', 'Clipboard access is unavailable in this browser.');
      return;
    }
    try {
      await navigator.clipboard.writeText(exchange.reply);
      setCopiedId(exchange.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === exchange.id ? null : current));
      }, 1800);
    } catch {
      pushToast('error', 'Unable to copy response to clipboard.');
    }
  }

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
      <div className="q-surface rounded-2xl p-5 sm:p-6 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/45 to-transparent"
        />
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-mono-tabular text-blue-300/90">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              <span>Gemini Operational Intelligence · Server-Side Proxy</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              AI Assistant
            </h2>
            <p className="text-sm text-slate-400">
              Query live QENTAVO projects, tasks, reports, and ideas through the server-authenticated
              Gemini assistant.
            </p>
          </div>
          {remainingQuota !== null && (
            <div className="q-subsurface text-xs font-mono-tabular px-3 py-1.5 rounded-xl text-blue-300 shrink-0">
              Hourly quota remaining: {remainingQuota} / 15
            </div>
          )}
        </div>
      </div>

      {/* Mode Selection Grid */}
      <section aria-label="Assistant modes" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {availableModes.map((mode) => {
          const active = mode.id === selectedMode;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => handleSelectMode(mode)}
              className={`text-left p-4 rounded-2xl border transition-all space-y-1.5 ${
                active
                  ? 'bg-blue-500/[0.1] border-blue-400/50 text-white shadow-[inset_0_1px_0_rgba(147,197,253,0.16)]'
                  : 'q-surface-interactive text-slate-300'
              }`}
            >
              <p className={`text-sm font-semibold ${active ? 'text-blue-200' : 'text-white'}`}>
                {mode.label}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">{mode.description}</p>
            </button>
          );
        })}
      </section>

      {/* Prompt Composer */}
      <section className="q-surface p-5 sm:p-6 rounded-2xl space-y-4">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ai-prompt" className="text-xs font-medium text-slate-300">
              {activeModeMeta.label} Prompt
            </label>
            <span className="text-[11px] font-mono-tabular text-slate-500">
              Scoped to authorised database records
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setSelectedMode(item.mode);
                  setPrompt(item.prompt);
                  setErrorMsg(null);
                }}
                className="q-btn-secondary px-3 py-1.5 text-xs rounded-lg"
              >
                {item.label}
              </button>
            ))}
          </div>

          <textarea
            id="ai-prompt"
            rows={3}
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about tasks, project blockers, daily reports, or innovation proposals..."
            className="q-input w-full px-3.5 py-2.5 text-sm rounded-xl"
          />

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-950/35 border border-red-800/60 text-xs text-red-200"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Powered via Supabase Edge Function (<span className="font-mono-tabular">GEMINI_API_KEY</span>{' '}
              free-tier secret).
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="q-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl disabled:opacity-50 min-h-[42px] shrink-0"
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
              const isCopied = copiedId === item.id;
              return (
                <article
                  key={item.id}
                  className="q-surface p-5 sm:p-6 rounded-2xl space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/70 text-xs font-mono-tabular text-slate-400">
                    <span className="text-blue-300 font-semibold">{modeLabel}</span>
                    <div className="flex items-center gap-3">
                      <span>{item.timestamp}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(item)}
                        aria-label={isCopied ? 'Copied raw response' : 'Copy raw response'}
                        className="q-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                            <span className="text-emerald-300">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="q-subsurface rounded-xl px-3.5 py-2.5">
                    <MarkdownMessage content={item.prompt} variant="user" />
                  </div>
                  <MarkdownMessage content={item.reply} variant="assistant" />
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
