import { useMemo } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { formatDuration, formatTimestamp } from '../lib/format';
import { WORKFLOW_STEPS } from '../lib/permissions';
import { WorkflowStatusPill } from './StatusPill';

export function ApprovalStepper({
  versionNumber,
  workflowStatus,
  currentStepIndex,
  waitingSeconds,
  decisions = [],
}) {
  const decisionByStep = useMemo(() => {
    const map = new Map();
    const sorted = [...decisions].sort(
      (a, b) => new Date(a.decided_at).getTime() - new Date(b.decided_at).getTime(),
    );
    for (const d of sorted) {
      map.set(d.step_order, d);
    }
    return map;
  }, [decisions]);

  return (
    <section
      aria-label="5-step approval pipeline"
      className="surface-card p-4 sm:p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
            Approval Pipeline
          </h2>
          <span className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
            v{versionNumber}
          </span>
        </div>
        <WorkflowStatusPill status={workflowStatus} />
      </div>

      {/* Desktop horizontal stepper with connectors; mobile compact vertical stack */}
      <ol className="flex flex-col gap-2 md:grid md:grid-cols-5 md:gap-2.5">
        {WORKFLOW_STEPS.map((step) => {
          const lastDecision = decisionByStep.get(step.index) || null;
          const isApproved = lastDecision?.decision === 'APPROVED';
          const isRejected = lastDecision?.decision === 'REJECTED';
          const isActive =
            workflowStatus === 'IN_REVIEW' && currentStepIndex === step.index;

          let cardClass =
            'border-line bg-surface-muted/40 text-ink-muted';
          let stepBadgeClass =
            'border-line bg-surface text-ink-muted';
          let statusIcon = (
            <span className="h-2 w-2 rounded-full bg-line-strong" aria-hidden="true" />
          );

          if (isApproved) {
            cardClass =
              'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-100';
            stepBadgeClass =
              'border-emerald-300 bg-emerald-100/80 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-200';
            statusIcon = (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            );
          } else if (isRejected) {
            cardClass =
              'border-rose-200 bg-rose-50/75 text-rose-950 dark:border-rose-800/70 dark:bg-rose-950/35 dark:text-rose-100';
            stepBadgeClass =
              'border-rose-300 bg-rose-100/80 text-rose-800 dark:border-rose-700 dark:bg-rose-900/60 dark:text-rose-200';
            statusIcon = (
              <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            );
          } else if (isActive) {
            cardClass =
              'border-sky-300 bg-sky-50/80 text-sky-950 ring-1 ring-sky-200 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-100 dark:ring-sky-800/60';
            stepBadgeClass =
              'border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-700 dark:bg-sky-900/70 dark:text-sky-200';
            statusIcon = (
              <Clock className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            );
          }

          return (
            <li
              key={step.index}
              aria-current={isActive ? 'step' : undefined}
              className={`rounded-lg border p-3 transition-colors ${cardClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-bold tabular-nums ${stepBadgeClass}`}
                  >
                    {step.index}
                  </span>
                  <span className="truncate text-xs font-semibold">{step.label}</span>
                </div>
                {statusIcon}
              </div>

              <div className="mt-2 pl-7 md:pl-0 text-[11px] leading-snug">
                {lastDecision ? (
                  <>
                    <div className="truncate font-medium">
                      {lastDecision.reviewer_name}
                    </div>
                    <div
                      className="mt-0.5 flex flex-wrap items-center gap-x-1.5 opacity-80 tabular-nums"
                      title={formatTimestamp(lastDecision.decided_at)}
                    >
                      <span>{formatDuration(lastDecision.duration_seconds)}</span>
                      <span>·</span>
                      <span className="truncate">
                        {formatTimestamp(lastDecision.decided_at)}
                      </span>
                    </div>
                  </>
                ) : isActive ? (
                  <div className="font-medium text-sky-800 dark:text-sky-300 tabular-nums">
                    Active · Waiting {formatDuration(waitingSeconds)}
                  </div>
                ) : (
                  <div className="text-ink-muted">Upcoming</div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
