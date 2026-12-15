export const ERROR_DEFINITIONS = {
  MIGRATION_PLAN_CHANGED:{status:409,message:'迁移来源或映射已变化，请重新核对固定计划。',retryable:false},
  MIGRATION_TARGET_MODIFIED:{status:409,message:'目标项目已有修改，迁移已停止，现有内容未覆盖。',retryable:false},
  MIGRATION_TARGET_CONFLICT:{status:409,message:'目标迁移记录不一致，请核对后恢复。',retryable:false},
  MIGRATION_RECONCILIATION_FAILED:{status:409,message:'迁移对账未通过，尚未确认完成。',retryable:false},
  DELIVERY_NOT_READY:{status:409,message:'成果尚未满足正式交付条件，请先处理正文、格式或真实分页核验缺口。',retryable:false},
  CAPABILITY_OUTPUT_LIMIT:{status:422,message:'模型输出达到本次上限，完整回执已保留，截断内容未采纳。请缩小处理单元后继续。',retryable:false},
  DOCUMENT_SAVE_UNAVAILABLE:{status:409,message:'编辑服务的临时保存文件已不可用，本次修改尚未采用。请保留编辑内容并核对保存记录。',retryable:false},
  DOCUMENT_READ_ONLY:{status:409,message:'此文件为外部依据、历史修订或已封存成果，仅可浏览。',retryable:false},
  DOCUMENT_FORMAT_INVALID:{status:422,message:'文件格式损坏、不受支持或超出在线处理范围，请下载原件核对。',retryable:false},
  DOCUMENT_SESSION_BUSY:{status:409,message:'文件已有编辑会话，请结束该会话后再编辑。',retryable:false},
  DOCUMENT_SESSION_UNKNOWN:{status:409,message:'编辑服务的创建结果尚不可确认，已保留记录，请核对后恢复。',retryable:false},
  CONTRACT_INVALID: { status: 400, message: "命令格式或协议版本无效。", retryable: false },
  SCOPE_INVALID: { status: 401, message: "未取得有效的身份与租户范围。", retryable: false },
  AUTH_EXPIRED: { status: 401, message: "授权已到期，需要重新核验。", retryable: false },
  SCOPE_MISMATCH: { status: 403, message: "当前授权范围与请求不一致。", retryable: false },
  FORBIDDEN: { status: 403, message: "当前身份没有此操作权限。", retryable: false },
  REVISION_CONFLICT: { status: 409, message: "内容版本已变化，请重新读取。", retryable: false },
  LIFECYCLE_INVALID: { status: 409, message: "当前进程状态不支持此操作。", retryable: false },
  DEPENDENCY_UNAVAILABLE: { status: 503, message: "所需服务尚未配置。", retryable: false },
  BUSINESS_READ_ONLY: { status: 503, message: "工作台正在进行上线核验，目前可浏览和下载，请在恢复后再提交修改。", retryable: true },
  NOT_READY: { status: 503, message: "云端候选骨架尚未具备业务执行条件。", retryable: false },
  INTERNAL_ERROR: { status: 500, message: "服务暂时无法完成请求。", retryable: false },
  PERSISTENCE_FAILED: { status: 503, message: "数据操作暂时无法完成，请读取当前状态后处理。", retryable: false },
  TRANSACTION_INVALID: { status: 409, message: "事务已结束或当前上下文不支持此操作。", retryable: false },
  FILE_NOT_FOUND: { status: 404, message: "文件不存在或当前范围不可访问。", retryable: false },
  FILE_STATE_INVALID: { status: 409, message: "上传状态已变化或已过期，请重新读取。", retryable: false },
  FILE_INTEGRITY_FAILED: { status: 422, message: "文件长度或摘要不一致，未确认该文件。", retryable: false },
  OBJECT_FAILED: { status: 503, message: "文件存储操作暂时无法完成，请核对上传状态。", retryable: false },
  EXECUTION_NOT_FOUND: { status: 404, message: "任务不存在或当前范围不可访问。", retryable: false },
  EXECUTION_STATE_INVALID: { status: 409, message: "任务状态已变化，当前操作不可执行。", retryable: false },
  EXECUTION_LEASE_LOST: { status: 409, message: "执行权已失效，结果将保留待核对。", retryable: false },
  EXECUTION_BUDGET_EXHAUSTED: { status: 409, message: "本目标允许的调用额度已用完。", retryable: false },
  CAPABILITY_PROTOCOL: { status: 502, message: "能力服务响应未通过协议核验，结果未采纳。", retryable: false },
  CAPABILITY_TRANSPORT: { status: 503, message: "能力连接已中断，需核对已发请求的结果。", retryable: false },
  CAPABILITY_UNAVAILABLE: { status: 409, message: "所需能力或信任契约尚未就绪。", retryable: false },
  CAPABILITY_OUTCOME_UNKNOWN: { status: 409, message: "已发调用的结果暂不可确认，已停止自动重发。", retryable: false },
  CAPABILITY_RETRY_LATER: { status: 429, message: "能力服务在执行前限流，稍后继续剩余操作。", retryable: false },
  CONFIGURATION_INCOMPLETE: {status:422,message:"请补齐项目、版本和主招标文件后提交。",retryable:false},
  PROJECT_NOT_FOUND: {status:404,message:"项目或版本不存在，或当前没有访问权限。",retryable:false},
  SOURCE_LOCKED: {status:409,message:"主招标文件已锁定。更换主文件请新建标书项目。",retryable:false},
  PROJECT_READ_ONLY: {status:409,message:"项目或版本已归档或正式交付，请新建版本继续。",retryable:false},
  INPUT_STALE: {status:409,message:"编写依据已变化，旧结果已保留，请按当前依据继续。",retryable:false},
} as const;

export type ErrorCode = keyof typeof ERROR_DEFINITIONS;
export type PortName = "identity" | "persistence" | "objects" | "capabilities" | "documents";
const publicPorts = new Set<string>(["identity", "persistence", "objects", "capabilities", "documents"]);

export class CloudError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  constructor(readonly code: ErrorCode, readonly port?: PortName) {
    const definition = ERROR_DEFINITIONS[code];
    super(definition.message);
    this.name = "CloudError";
    this.status = definition.status;
    this.retryable = definition.retryable;
  }
}

/** Internal marker: the database aborted the entire conflicting transaction.
 * Its public error contract stays unchanged for existing save/recovery flows. */
export class TransactionRollbackConflict extends CloudError {
  constructor() { super("PERSISTENCE_FAILED"); }
}

/** Only product-owned public messages cross this boundary; never echo a cause/token. */
export function errorEnvelope(error: unknown, requestId: string) {
  // TypeScript readonly does not protect an Error received from JavaScript.
  // Read data fields only and derive public metadata from fixed definitions.
  const candidateCode: unknown = error instanceof CloudError
    ? Object.getOwnPropertyDescriptor(error, "code")?.value : undefined;
  const known = typeof candidateCode === "string" && Object.hasOwn(ERROR_DEFINITIONS, candidateCode);
  const code: ErrorCode = known ? candidateCode as ErrorCode : "INTERNAL_ERROR";
  const definition = ERROR_DEFINITIONS[code];
  const candidatePort: unknown = known ? Object.getOwnPropertyDescriptor(error, "port")?.value : undefined;
  const port = typeof candidatePort === "string" && publicPorts.has(candidatePort) ? candidatePort as PortName : undefined;
  return {
    schemaVersion: 1 as const,
    requestId: typeof requestId === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(requestId) ? requestId : "unavailable",
    error: {
      code,
      message: definition.message,
      retryable: definition.retryable,
      ...(port ? { port } : {}),
    },
  };
}
