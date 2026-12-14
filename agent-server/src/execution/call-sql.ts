export const providerSql:Readonly<Record<string,string>>=Object.freeze({
  exContentCallBudget:"SELECT count(*)::text AS calls,coalesce(sum(c.input_limit),0)::text AS input,coalesce(sum(c.output_limit),0)::text AS output FROM execution.provider_calls c JOIN execution.runs r ON r.id=c.run_id WHERE r.content_parent_run_id=$1 AND c.status<>'not_sent'",
  exContentProviderCount:"SELECT count(*)::text AS count FROM execution.provider_calls c JOIN execution.runs r ON r.id=c.run_id WHERE r.content_parent_run_id=$1 AND c.provider=$2 AND c.status<>'not_sent'",
  exCalls:"SELECT *,execution_fence::text AS fence FROM execution.provider_calls WHERE run_id=$1 ORDER BY created_at,id",
  exCall:"SELECT *,execution_fence::text AS fence FROM execution.provider_calls WHERE attempt_id=$1 AND slot=$2 FOR UPDATE",
  exKnownCall:"SELECT *,execution_fence::text AS fence FROM execution.provider_calls WHERE run_id=$1 AND step_id=$2 AND request_hash=$3 AND status='succeeded' ORDER BY created_at,id LIMIT 1",
  exCallBudget:"SELECT count(*)::text AS calls,coalesce(sum(c.input_limit),0)::text AS input,coalesce(sum(c.output_limit),0)::text AS output FROM execution.provider_calls c JOIN execution.runs r ON r.id=c.run_id WHERE r.goal_id=$1 AND c.status<>'not_sent'",
  exPrepareCall:"INSERT INTO execution.provider_calls(tenant_id,workspace_id,product_id,org_id,project_id,run_id,step_id,attempt_id,provider,operation,binding_version,slot,request_hash,execution_fence,input_limit,output_limit) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::bigint,$15::bigint,$16::bigint) RETURNING *,execution_fence::text AS fence",
  exSendCall:"UPDATE execution.provider_calls SET status='sent',execution_fence=$2::bigint,revision=revision+1 WHERE id=$1 AND status='prepared' RETURNING id",
  exFinishCall:"UPDATE execution.provider_calls SET status=$2,file_version_id=$3,result_hash=$4,provider_receipt_ref=$5,usage=$6::jsonb,error_code=$7,revision=revision+1 WHERE id=$1 AND status='sent' AND execution_fence=$8::bigint RETURNING id",
});
