import {CloudError} from '../../../agent-server/dist/errors.js';
import {contentBudget, type ContentBudget} from '../../../agent-server/dist/content/workflow.js';
import {tenderBudget} from '../../../agent-server/dist/tender/workflow.js';
import {writingPolicy} from '../../../agent-server/dist/writing/workflow.js';
import {capabilityConfiguration} from './capability-configuration';
import {businessWritesAllowed} from './release-mode';

type Environment = Record<string, string | undefined>;
type Budget = Pick<ContentBudget, 'calls' | 'input' | 'output' | 'providers'>;

function nonNegative(value: unknown): value is number {
 return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function readAiPolicy(env: Environment) {
 const revision = env.JADERA_CLOUD_AI_POLICY_REVISION;
 const endpoint = env.JADERA_CLOUD_AI_ENDPOINT;
 const raw = env.JADERA_CLOUD_AI_COST_POLICY;
 if (!revision || !endpoint || !raw) throw new CloudError('DEPENDENCY_UNAVAILABLE');
 let value: unknown;
 try {
  value = JSON.parse(raw);
 } catch {
  throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
 }
 if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
 const policy = value as Record<string, unknown>;
 const {inputPerMillion, outputPerMillion, maxTotalCny} = policy;
 const validUntil = typeof policy.validUntil === 'string' ? Date.parse(policy.validUntil) : NaN;
 if (policy.revision !== revision || !Number.isFinite(validUntil) || !nonNegative(inputPerMillion) ||
     !nonNegative(outputPerMillion) || !nonNegative(maxTotalCny)) {
  throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
 }
 return {revision, endpoint, validUntil, inputPerMillion, outputPerMillion, maxTotalCny,
  writingBudget:policy.writingBudget, contentBudget:policy.contentBudget};
}

export function authorizeAtlasBudget(policy: ReturnType<typeof readAiPolicy>, budget: Budget, now = Date.now()) {
 if (policy.validUntil <= now) throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
 const bound = ((budget.input + budget.providers.atlas * 1024) * policy.inputPerMillion +
                budget.output * policy.outputPerMillion) / 1_000_000;
 if (!Number.isFinite(bound) || bound > policy.maxTotalCny) throw new CloudError('EXECUTION_BUDGET_EXHAUSTED');
}

export function aiReadiness(env: Environment) {
 if (!businessWritesAllowed(env) || env.JADERA_CLOUD_TENDER_WORKER_ENABLED !== 'true') return 'disabled';
 try {
  const p = readAiPolicy(env);
  capabilityConfiguration('atlas', env);
  capabilityConfiguration('runos', env);
  authorizeAtlasBudget(p, writingPolicy(p.writingBudget));
  authorizeAtlasBudget(p, tenderBudget);
  if (p.contentBudget === undefined) return 'direct_stages_only';
  const budget = contentBudget(p.contentBudget);
  authorizeAtlasBudget(p, budget);
  if (!budget.providers.atlas) return 'invalid';
  return budget.providers.runos === 0 ? 'markdown_sources_only' : 'configured_not_attested';
 } catch {
  return 'invalid';
 }
}