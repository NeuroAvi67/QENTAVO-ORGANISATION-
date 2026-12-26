import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { qentavoApi } from '../services/api';
import { EmptyState, LoadingSkeleton, StatusIndicator } from '../components/UIPrimitives';
import { formatDisplayDateTime } from '../utils/date';
import { IDEA_STATUSES } from '../utils/validation';
import type { IdeaRecord, IdeaStatus } from '../types/qentavo';

const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  approved: 'Approved',
  rejected: 'Rejected',
  archived: 'Archived',
};

function ideaTone(status: IdeaStatus): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'approved') return 'success';
  if (status === 'rejected') return 'danger';
  if (status === 'under_review') return 'warning';
  if (status === 'submitted') return 'info';
  return 'neutral';
}

export function IdeasPage() {
  const { user, isAdmin } = useAuth();
  const { snapshot, loading, refresh, pushToast } = useWorkspace();

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [expectedBenefit, setExpectedBenefit] = useState('');
  const [relatedProjectId, setRelatedProjectId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [reviewTarget, setReviewTarget] = useState<IdeaRecord | null>(null);
  const [reviewStatus, setReviewStatus] = useState<IdeaStatus>('under_review');
  const [reviewCategory, setReviewCategory] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');

  const members = snapshot?.members || [];
  const projects = snapshot?.projects || [];
  const ideas = snapshot?.ideas || [];
  const timezone = snapshot?.settings.timezone || 'Asia/Kolkata';
  const dateFormat = snapshot?.settings.dateFormat || 'DD/MM/YYYY';

  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const filteredIdeas = useMemo(() => {
    return ideas.filter((i) => (statusFilter === 'all' ? true : i.status === statusFilter));
  }, [ideas, statusFilter]);

  async function handleSubmitIdea(e: React.FormEvent) {
    e.preventDefault();
    if (!user?.uid) return;
    setSubmitting(true);
    try {
      await qentavoApi.submitIdea(user.uid, {
        title,
        description,
        problem,
        solution,
        expectedBenefit,
        relatedProjectId: relatedProjectId || undefined,
      });
      setTitle('');
      setDescription('');
      setProblem('');
      setSolution('');
      setExpectedBenefit('');
      setRelatedProjectId('');
      setShowForm(false);
      pushToast('success', 'Innovation proposal submitted.');
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to submit idea.');
    } finally {
      setSubmitting(false);
    }
  }

  function openReview(idea: IdeaRecord) {
    setReviewTarget(idea);
    setReviewStatus(idea.status);
    setReviewCategory(idea.category || '');
    setReviewNotes(idea.adminNotes || '');
  }

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTarget || !user?.uid) return;
    setSubmitting(true);
    try {
      await qentavoApi.reviewIdea(user.uid, reviewTarget.id, {
        status: reviewStatus,
        category: reviewCategory,
        adminNotes: reviewNotes,
      });
      pushToast('success', 'Idea review updated.');
      setReviewTarget(null);
      await refresh();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save review.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !snapshot) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Ideas &amp; Innovation</h2>
          <p className="text-sm text-slate-400">
            Propose operational improvements, product concepts, and problem-solution briefs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white transition-colors min-h-[42px] shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{showForm ? 'Close Form' : 'Submit Idea'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmitIdea(e)}
          className="p-5 sm:p-6 rounded-xl bg-[#0B1120] border border-slate-700 space-y-4"
        >
          <h3 className="text-base font-semibold text-white">New Proposal</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="idea-title" className="block text-xs font-medium text-slate-300">
                Idea Title
              </label>
              <input
                id="idea-title"
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="idea-project" className="block text-xs font-medium text-slate-300">
                Related Project (Optional)
              </label>
              <select
                id="idea-project"
                value={relatedProjectId}
                onChange={(e) => setRelatedProjectId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
              >
                <option value="">General Organisation</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="idea-desc" className="block text-xs font-medium text-slate-300">
              Summary Description
            </label>
            <textarea
              id="idea-desc"
              required
              minLength={3}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="idea-problem" className="block text-xs font-medium text-slate-300">
                Problem Being Addressed
              </label>
              <textarea
                id="idea-problem"
                required
                minLength={3}
                rows={3}
                value={problem}
                onChange={(e) => setProblem(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="idea-solution" className="block text-xs font-medium text-slate-300">
                Proposed Solution
              </label>
              <textarea
                id="idea-solution"
                required
                minLength={3}
                rows={3}
                value={solution}
                onChange={(e) => setSolution(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="idea-benefit" className="block text-xs font-medium text-slate-300">
                Expected Benefit
              </label>
              <textarea
                id="idea-benefit"
                required
                minLength={2}
                rows={3}
                value={expectedBenefit}
                onChange={(e) => setExpectedBenefit(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm text-slate-300 bg-slate-900 border border-slate-700 rounded-lg min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white min-h-[40px]"
            >
              {submitting ? 'Submitting...' : 'Submit Proposal'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg border min-h-[36px] ${
            statusFilter === 'all'
              ? 'bg-slate-200 text-slate-950 border-slate-200'
              : 'bg-[#0B1120] text-slate-300 border-slate-800 hover:border-slate-600'
          }`}
        >
          All ({ideas.length})
        </button>
        {IDEA_STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border min-h-[36px] ${
              statusFilter === st
                ? 'bg-slate-200 text-slate-950 border-slate-200'
                : 'bg-[#0B1120] text-slate-300 border-slate-800 hover:border-slate-600'
            }`}
          >
            {IDEA_STATUS_LABELS[st]}
          </button>
        ))}
      </div>

      {filteredIdeas.length === 0 ? (
        <EmptyState
          title="No Ideas in This View"
          description="Members can submit proposals for new initiatives, automation, or process improvements."
          actionLabel={!showForm ? 'Submit First Idea' : undefined}
          onAction={!showForm ? () => setShowForm(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {filteredIdeas.map((idea) => {
            const author = memberMap.get(idea.submittedBy);
            const project = idea.relatedProjectId ? projectMap.get(idea.relatedProjectId) : undefined;
            return (
              <article
                key={idea.id}
                className="p-5 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-400">
                      <span>{author?.displayName || idea.submittedBy}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDateTime(idea.createdAt, timezone, dateFormat)}</span>
                      {project && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{project.name}</span>
                        </>
                      )}
                      {idea.category && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Category: {idea.category}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-lg font-semibold text-white">{idea.title}</h3>
                    <p className="text-sm text-slate-300">{idea.description}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <StatusIndicator tone={ideaTone(idea.status)} label={IDEA_STATUS_LABELS[idea.status]} />
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => openReview(idea)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:border-slate-500 min-h-[38px]"
                      >
                        Review &amp; Categorise
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-800/70 text-xs">
                  <div>
                    <p className="font-medium text-slate-400 mb-1">Problem</p>
                    <p className="text-slate-300 leading-relaxed">{idea.problem}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-400 mb-1">Proposed Solution</p>
                    <p className="text-slate-300 leading-relaxed">{idea.solution}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-400 mb-1">Expected Benefit</p>
                    <p className="text-slate-300 leading-relaxed">{idea.expectedBenefit}</p>
                  </div>
                </div>

                {idea.adminNotes && (
                  <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 text-xs text-slate-300">
                    <span className="font-semibold text-white">Review Notes: </span>
                    {idea.adminNotes}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Admin Review Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-idea-title"
        >
          <form
            onSubmit={(e) => void handleSaveReview(e)}
            className="w-full max-w-lg bg-[#0B1120] border border-slate-700 rounded-xl p-6 space-y-4"
          >
            <h3 id="review-idea-title" className="text-lg font-semibold text-white">
              Review: {reviewTarget.title}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="rev-status" className="block text-xs font-medium text-slate-300">
                  Decision Status
                </label>
                <select
                  id="rev-status"
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as IdeaStatus)}
                  className="w-full px-3 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                >
                  {IDEA_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {IDEA_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="rev-cat" className="block text-xs font-medium text-slate-300">
                  Category
                </label>
                <input
                  id="rev-cat"
                  type="text"
                  placeholder="e.g. Product, Automation, Ops"
                  value={reviewCategory}
                  onChange={(e) => setReviewCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white min-h-[42px]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rev-notes" className="block text-xs font-medium text-slate-300">
                Review Notes
              </label>
              <textarea
                id="rev-notes"
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 text-sm text-slate-300 bg-slate-900 border border-slate-700 rounded-lg min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium bg-slate-100 text-slate-950 rounded-lg hover:bg-white min-h-[40px]"
              >
                {submitting ? 'Saving...' : 'Save Decision'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
