/**
 * The agent_tasks rows themselves: open one when work appears, close it when the
 * work is done another way. No imports from the feature modules, so scheduler-api
 * and process-autopilots can use it without a cycle (the API layer that builds
 * context and dispatches results is _shared/agent-tasks.ts).
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';

export const TASK_KINDS = ['fill_slot', 'draft_reply', 'personalize_leads', 'write_sequence', 'review_campaign', 'mine_voc', 'review_performance', 'strategy_request', 'research_rows', 'draft_agent', 'find_rows'] as const;
export type TaskKind = typeof TASK_KINDS[number];
export const LIVE = ['open', 'claimed'];

export interface NewTask {
  organization_id: string;
  kind: TaskKind;
  subject_type: string;
  subject_id: string;
  title: string;
  due_at?: string | null;
  priority?: number;
  payload?: Record<string, unknown>;
  source: 'autopilot' | 'inbox' | 'list' | 'user' | 'strategist' | 'table' | 'workflow';
}

/**
 * Queue a task. A live task for the same subject already counts (the partial unique
 * index), so calling this twice is harmless. Never throws: the work object is the
 * source of truth, a missing task is visible in the Work tab and can be re-created.
 */
export async function openTask(supabase: SupabaseClient, task: NewTask): Promise<string | null> {
  const { data, error } = await supabase.from('agent_tasks').insert({
    ...task,
    title: task.title.slice(0, 300),
    priority: task.priority ?? 0,
    payload: task.payload ?? {},
    status: 'open',
  }).select('id').maybeSingle();
  if (error) {
    if (error.code !== '23505') console.error(`[agent-tasks] could not open ${task.kind} for ${task.subject_id}: ${error.message}`);
    return null;
  }
  return data?.id ?? null;
}

/** Close the live task(s) of a subject: done (the work was done), cancelled (it went away). */
export async function closeSubjectTasks(
  supabase: SupabaseClient,
  orgId: string | null,
  kind: TaskKind,
  subjectType: string,
  subjectIds: string[],
  status: 'done' | 'cancelled' | 'skipped',
  result: Record<string, unknown>,
): Promise<number> {
  if (!subjectIds.length) return 0;
  let q = supabase.from('agent_tasks')
    .update({ status, result, completed_at: new Date().toISOString(), claim_expires_at: null })
    .eq('kind', kind).eq('subject_type', subjectType).in('subject_id', subjectIds).in('status', LIVE);
  if (orgId) q = q.eq('organization_id', orgId);
  const { data, error } = await q.select('id');
  if (error) {
    console.error(`[agent-tasks] could not close ${kind} tasks: ${error.message}`);
    return 0;
  }
  return (data ?? []).length;
}
