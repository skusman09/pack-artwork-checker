import { useMemo } from 'react';
import { Check, X } from 'lucide-react';
import { formatDuration, formatTimestamp } from '../lib/format';
import { WORKFLOW_STEPS } from '../lib/permissions';
import { WorkflowStatusPill } from './StatusPill';

function shortReviewerName(fullName) {
  if (!fullName) return 'Reviewer';
  return fullName.split('—')[0].trim();
}

function getProgressLabel({
  workflowStatus,
  currentStepIndex,
  rejectedStep,
  approvedCount,
  totalSteps,
}) {
  if (workflowStatus === 'READY_TO_PRINT' || approvedCount === totalSteps) {
    return `${totalSteps} of ${totalSteps} Approved`;
  }
  if (workflowStatus === 'CHANGES_REQUESTED' && rejectedStep) {
    return `Blocked at Step ${rejectedStep}`;
  }
  if (workflowStatus === 'IN_REVIEW' && currentStepIndex) {
    return `Step ${currentStepIndex} of ${totalSteps}`;
  }
  return `${approvedCount} of ${totalSteps} Approved`;
}

function StepNode({ state, stepIndex, size = 'md' }) {
  const sizeClass = size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-xs';
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5 stroke-[2.5]' : 'h-4 w-4 stroke-[2.5]';

  let nodeClass =
    'border-line-strong bg-surface text-ink-muted';
  let content = <span className="font-mono font-semibold tabular-nums">{stepIndex}</span>;

  if (state === 'approved') {
    nodeClass =
      'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950';
    content = <Check className={iconClass} />;
  } else if (state === 'rejected') {
    nodeClass =
      'border-rose-600 bg-rose-600 text-white dark:border-rose-500 dark:bg-rose-500 dark:text-zinc-950';
    content = <X className={iconClass} />;
  } else if (state === 'active') {
    nodeClass =
      'border-sky-600 bg-sky-50 text-sky-700 ring-4 ring-sky-100 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-950/70';
  }

  return (
    <span
      className={`relative z-10 inline-flex shrink-0 items-center justify-center rounded-full border-2 transition-colors ${sizeClass} ${nodeClass}`}
    >
      {content}
    </span>
  );
}

export function ApprovalStepper({
  versionNumber,
  workflowStatus,
  currentStepIndex,
  waitingSeconds,
  decisions = [],
}) {
  const stepStates = useMemo(() => {
    const decisionByStep = new Map();
    const sorted = [...decisions].sort(
      (a, b) => new Date(a.decided_at).getTime() - new Date(b.decided_at).getTime(),
    );
    for (const d of sorted) {
      decisionByStep.set(d.step_order, d);
    }

    let approvedCount = 0;
    let rejectedStep = null;

    const items = WORKFLOW_STEPS.map((step) => {
      const lastDecision = decisionByStep.get(step.index) || null;
      let state = 'upcoming';

      if (lastDecision?.decision === 'APPROVED') {
        state = 'approved';
        approvedCount += 1;
      } else if (lastDecision?.decision === 'REJECTED') {
        state = 'rejected';
        rejectedStep = step.index;
      } else if (workflowStatus === 'IN_REVIEW' && currentStepIndex === step.index) {
        state = 'active';
      }

      return { ...step, state, lastDecision };
    });

    const progressLabel = getProgressLabel({
      workflowStatus,
      currentStepIndex,
      rejectedStep,
      approvedCount,
      totalSteps: WORKFLOW_STEPS.length,
    });

    return { items, progressLabel };
  }, [decisions, workflowStatus, currentStepIndex]);

  function renderStateText(item) {
    if (item.state === 'approved' && item.lastDecision) {
      const duration = formatDuration(item.lastDecision.duration_seconds);
      const tooltip = `${item.lastDecision.reviewer_name} · ${duration} · ${formatTimestamp(item.lastDecision.decided_at)}`;
      return (
        <span
          className="text-emerald-700 dark:text-emerald-400"
          title={tooltip}
        >
          Approved by {shortReviewerName(item.lastDecision.reviewer_name)}
        </span>
      );
    }
    if (item.state === 'rejected' && item.lastDecision) {
      const tooltip = `${item.lastDecision.reviewer_name} · ${formatTimestamp(item.lastDecision.decided_at)}`;
      return (
        <span
          className="font-medium text-rose-700 dark:text-rose-400"
          title={tooltip}
        >
          Rejected
        </span>
      );
    }
    if (item.state === 'active') {
      return (
        <span className="font-medium text-sky-700 dark:text-sky-300 tabular-nums">
          Waiting {formatDuration(waitingSeconds)}
        </span>
      );
    }
    return <span className="text-ink-muted">Pending</span>;
  }

  return (
    <section
      aria-label="5-step approval pipeline"
      className="surface-card p-4 sm:p-5"
    >
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
            Approval Pipeline
          </h2>
          <span className="rounded border border-line bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
            v{versionNumber}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-ink-secondary tabular-nums">
            {stepStates.progressLabel}
          </span>
          <WorkflowStatusPill status={workflowStatus} />
        </div>
      </div>

      {/* Desktop connected horizontal stepper (md+) */}
      <ol className="hidden md:grid md:grid-cols-5">
        {stepStates.items.map((item, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === stepStates.items.length - 1;
          const prevApproved = !isFirst && stepStates.items[idx - 1].state === 'approved';
          const currentApproved = item.state === 'approved';

          return (
            <li
              key={item.index}
              aria-current={item.state === 'active' ? 'step' : undefined}
              className="flex flex-col items-center text-center"
            >
              {/* Node + left/right connectors */}
              <div className="flex w-full items-center">
                <div
                  aria-hidden="true"
                  className={`h-0.5 flex-1 transition-colors ${
                    isFirst
                      ? 'bg-transparent'
                      : prevApproved
                        ? 'bg-emerald-500 dark:bg-emerald-500'
                        : 'bg-line'
                  }`}
                />
                <StepNode state={item.state} stepIndex={item.index} />
                <div
                  aria-hidden="true"
                  className={`h-0.5 flex-1 transition-colors ${
                    isLast
                      ? 'bg-transparent'
                      : currentApproved
                        ? 'bg-emerald-500 dark:bg-emerald-500'
                        : 'bg-line'
                  }`}
                />
              </div>

              {/* Step metadata */}
              <div className="mt-3 max-w-[168px] space-y-0.5 px-1.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted tabular-nums">
                  Step {item.index}
                </div>
                <div
                  className={`text-xs font-semibold ${
                    item.state === 'upcoming' ? 'text-ink-muted' : 'text-ink'
                  }`}
                >
                  {item.label}
                </div>
                <div className="truncate text-[11px] leading-snug">
                  {renderStateText(item)}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Mobile connected vertical timeline (< md) */}
      <ol className="md:hidden">
        {stepStates.items.map((item, idx) => {
          const isLast = idx === stepStates.items.length - 1;
          const lineCompleted = item.state === 'approved';

          return (
            <li
              key={item.index}
              aria-current={item.state === 'active' ? 'step' : undefined}
              className="flex gap-3"
            >
              <div className="flex flex-col items-center">
                <StepNode state={item.state} stepIndex={item.index} size="sm" />
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={`my-1 w-0.5 flex-1 min-h-[20px] transition-colors ${
                      lineCompleted
                        ? 'bg-emerald-500 dark:bg-emerald-500'
                        : 'bg-line'
                    }`}
                  />
                )}
              </div>

              <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-4'}`}>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted tabular-nums">
                    Step {item.index}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      item.state === 'upcoming' ? 'text-ink-muted' : 'text-ink'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] leading-snug">
                  {renderStateText(item)}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
