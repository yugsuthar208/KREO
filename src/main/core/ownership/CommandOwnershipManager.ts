/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO COMMAND OWNERSHIP MANAGER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Enforces strict single-ownership for every logical user command and utterance.
 * Guarantees that for any command:
 *   EXACTLY ONE OWNER: FASTPATH, GEMINI, or PLANNER.
 *   NEVER: FASTPATH + GEMINI.
 *
 * Prevents race conditions where FastPath executes immediately upon transcription,
 * and Gemini later generates a duplicate tool call for the same intent.
 *
 * @module CommandOwnershipManager
 * @author KREO Neural OS - Phase 3
 */

export type CommandOwner = 'UNCLAIMED' | 'FASTPATH' | 'GEMINI' | 'PLANNER';

export type CommandOwnershipState =
  | 'UNCLAIMED'
  | 'FASTPATH_CLAIMED'
  | 'GEMINI_CLAIMED'
  | 'PLANNER_CLAIMED'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export interface CommandRecord {
  commandId: string;
  utteranceId: string;
  rawQuery: string;
  actionId?: string;
  owner: CommandOwner;
  state: CommandOwnershipState;
  claimTimestamp?: number;
  executionStart?: number;
  executionEnd?: number;
  duplicateToolAttempts: number;
  finalStatus?: 'COMPLETED' | 'FAILED' | 'CANCELLED';
  result?: any;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ClaimResult {
  success: boolean;
  record: CommandRecord;
  reason?: string;
}

export interface ToolSuppressionResult {
  suppressed: boolean;
  commandId?: string;
  utteranceId?: string;
  actionId?: string;
  owner?: CommandOwner;
  reason?: string;
}

export class CommandOwnershipManager {
  private static instance: CommandOwnershipManager | null = null;

  // Primary store indexed by commandId
  private readonly commands = new Map<string, CommandRecord>();

  // Index mapping utteranceId to commandId
  private readonly utteranceToCommand = new Map<string, string>();

  private constructor() {}

  public static getInstance(): CommandOwnershipManager {
    if (!CommandOwnershipManager.instance) {
      CommandOwnershipManager.instance = new CommandOwnershipManager();
    }
    return CommandOwnershipManager.instance;
  }

  /**
   * Generates a deterministic or random unique ID
   */
  public generateId(prefix: 'cmd' | 'utt'): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  }

  /**
   * Retrieves an existing command record by commandId
   */
  public getCommand(commandId: string): CommandRecord | undefined {
    return this.commands.get(commandId);
  }

  /**
   * Retrieves an existing command record by utteranceId
   */
  public getCommandByUtterance(utteranceId: string): CommandRecord | undefined {
    const cmdId = this.utteranceToCommand.get(utteranceId);
    if (cmdId) {
      return this.commands.get(cmdId);
    }
    return undefined;
  }

  /**
   * Gets or creates a CommandRecord in UNCLAIMED state.
   */
  public getOrCreateCommand(
    commandId: string,
    utteranceId: string,
    rawQuery: string = ''
  ): CommandRecord {
    let record = this.commands.get(commandId);
    if (!record) {
      // Check if an utterance already mapped to another commandId
      const existingCmdId = this.utteranceToCommand.get(utteranceId);
      if (existingCmdId && this.commands.has(existingCmdId)) {
        record = this.commands.get(existingCmdId)!;
        if (rawQuery && !record.rawQuery) record.rawQuery = rawQuery;
        return record;
      }

      record = {
        commandId,
        utteranceId,
        rawQuery,
        owner: 'UNCLAIMED',
        state: 'UNCLAIMED',
        duplicateToolAttempts: 0,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      this.commands.set(commandId, record);
      this.utteranceToCommand.set(utteranceId, commandId);
    } else if (rawQuery && !record.rawQuery) {
      record.rawQuery = rawQuery;
      record.updatedAt = Date.now();
    }
    return record;
  }

  /**
   * Claims ownership of a command for a claimant (FASTPATH, GEMINI, or PLANNER).
   *
   * Enforces rules:
   * - Cannot claim if already claimed by a different claimant.
   * - Cannot claim if already COMPLETED.
   * - Idempotent if re-claimed by the current owner.
   */
  public claimCommand(
    commandId: string,
    utteranceId: string,
    claimant: 'FASTPATH' | 'GEMINI' | 'PLANNER',
    actionId?: string,
    rawQuery?: string
  ): ClaimResult {
    const record = this.getOrCreateCommand(commandId, utteranceId, rawQuery || '');

    // Idempotent check
    if (record.owner === claimant) {
      if (actionId && !record.actionId) record.actionId = actionId;
      return { success: true, record };
    }

    // Conflict check
    if (record.owner !== 'UNCLAIMED') {
      const reason = `Command ${record.commandId} (utterance ${record.utteranceId}) already owned by ${record.owner} in state ${record.state}`;
      console.warn(`[CommandOwnership] ❌ Claim rejected: ${reason} (Claimant: ${claimant})`);
      return { success: false, record, reason };
    }

    if (record.state === 'COMPLETED' || record.state === 'CANCELLED') {
      const reason = `Command ${record.commandId} is already finalized (${record.state})`;
      console.warn(`[CommandOwnership] ❌ Claim rejected: ${reason}`);
      return { success: false, record, reason };
    }

    // Grant claim
    record.owner = claimant;
    record.state = `${claimant}_CLAIMED` as CommandOwnershipState;
    record.claimTimestamp = Date.now();
    record.updatedAt = Date.now();
    if (actionId) record.actionId = actionId;

    console.log(
      `[CommandOwnership] 🔒 Claimed: ${record.commandId} (utt: ${record.utteranceId}) by ${claimant}${
        actionId ? ` [Action: ${actionId}]` : ''
      }`
    );

    return { success: true, record };
  }

  /**
   * Checks whether a Gemini tool call should be suppressed because FastPath
   * has already claimed or completed execution for this command/utterance.
   *
   * If FastPath claimed/completed:
   *  - Suppresses tool execution
   *  - Increments duplicateToolAttempts
   *  - Logs GEMINI_TOOL_SUPPRESSED
   *
   * If UNCLAIMED:
   *  - Gemini claims the command
   *  - Returns suppressed: false
   *
   * If already GEMINI:
   *  - Returns suppressed: false
   */
  public shouldSuppressGeminiTool(
    utteranceId: string,
    toolName: string,
    toolArgs?: any,
    commandId?: string
  ): ToolSuppressionResult {
    let record = this.getCommandByUtterance(utteranceId);
    if (!record && commandId) {
      record = this.getCommand(commandId);
    }

    // If FastPath owns it -> SUPPRESS!
    if (record && record.owner === 'FASTPATH') {
      record.duplicateToolAttempts++;
      record.updatedAt = Date.now();

      const reason = `FastPath already claimed and executed this command (${record.actionId || toolName})`;

      console.warn(`[KREO] 🚫 GEMINI_TOOL_SUPPRESSED:
  commandId: ${record.commandId}
  utteranceId: ${record.utteranceId}
  tool: ${toolName}
  reason: ${reason}`);

      return {
        suppressed: true,
        commandId: record.commandId,
        utteranceId: record.utteranceId,
        actionId: record.actionId,
        owner: record.owner,
        reason
      };
    }

    // If Planner owns it -> SUPPRESS!
    if (record && record.owner === 'PLANNER') {
      record.duplicateToolAttempts++;
      record.updatedAt = Date.now();

      const reason = `Planner is orchestrating this multi-step task (${record.actionId || toolName})`;
      console.warn(`[KREO] 🚫 GEMINI_TOOL_SUPPRESSED:
  commandId: ${record.commandId}
  utteranceId: ${record.utteranceId}
  tool: ${toolName}
  reason: ${reason}`);

      return {
        suppressed: true,
        commandId: record.commandId,
        utteranceId: record.utteranceId,
        actionId: record.actionId,
        owner: record.owner,
        reason
      };
    }

    // If record exists and is UNCLAIMED, Gemini claims it
    if (record && record.owner === 'UNCLAIMED') {
      record.owner = 'GEMINI';
      record.state = 'GEMINI_CLAIMED';
      record.actionId = toolName;
      record.claimTimestamp = Date.now();
      record.updatedAt = Date.now();

      console.log(`[CommandOwnership] 🔒 Gemini claimed command: ${record.commandId} for tool: ${toolName}`);

      return {
        suppressed: false,
        commandId: record.commandId,
        utteranceId: record.utteranceId,
        actionId: toolName,
        owner: 'GEMINI'
      };
    }

    // If no record exists, create one with GEMINI owner
    if (!record) {
      const newCmdId = commandId || this.generateId('cmd');
      const newRecord: CommandRecord = {
        commandId: newCmdId,
        utteranceId,
        rawQuery: toolName,
        actionId: toolName,
        owner: 'GEMINI',
        state: 'GEMINI_CLAIMED',
        claimTimestamp: Date.now(),
        duplicateToolAttempts: 0,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      this.commands.set(newCmdId, newRecord);
      this.utteranceToCommand.set(utteranceId, newCmdId);

      console.log(`[CommandOwnership] 🔒 Gemini created & claimed command: ${newCmdId} for tool: ${toolName}`);

      return {
        suppressed: false,
        commandId: newCmdId,
        utteranceId,
        actionId: toolName,
        owner: 'GEMINI'
      };
    }

    // Already GEMINI owned
    return {
      suppressed: false,
      commandId: record.commandId,
      utteranceId: record.utteranceId,
      actionId: record.actionId || toolName,
      owner: record.owner
    };
  }

  /**
   * Marks execution start for a command
   */
  public markExecutionStart(commandId: string): void {
    const record = this.commands.get(commandId);
    if (record) {
      record.executionStart = Date.now();
      record.updatedAt = Date.now();
    }
  }

  /**
   * Marks execution completion (success or failure) and logs metrics
   */
  public markExecutionEnd(
    commandId: string,
    success: boolean,
    result?: any,
    error?: string
  ): CommandRecord | undefined {
    const record = this.commands.get(commandId);
    if (!record) return undefined;

    record.executionEnd = Date.now();
    record.state = success ? 'COMPLETED' : 'FAILED';
    record.finalStatus = success ? 'COMPLETED' : 'FAILED';
    record.result = result;
    record.error = error;
    record.updatedAt = Date.now();

    this.logMetrics(record);
    return record;
  }

  /**
   * Cancels an active command
   */
  public cancelCommand(commandId: string, reason?: string): CommandRecord | undefined {
    const record = this.commands.get(commandId);
    if (!record) return undefined;

    if (record.state !== 'COMPLETED') {
      record.state = 'CANCELLED';
      record.finalStatus = 'CANCELLED';
      record.error = reason;
      record.updatedAt = Date.now();
      this.logMetrics(record);
    }
    return record;
  }

  /**
   * Logs structured metrics required by Phase 3 specification
   */
  public logMetrics(record: CommandRecord): void {
    console.log(`[CommandOwnership] 📊 METRICS:
  commandId: ${record.commandId}
  utteranceId: ${record.utteranceId}
  owner: ${record.owner}
  claimTimestamp: ${record.claimTimestamp || 'N/A'}
  executionStart: ${record.executionStart || 'N/A'}
  executionEnd: ${record.executionEnd || 'N/A'}
  duplicateToolAttempts: ${record.duplicateToolAttempts}
  finalStatus: ${record.finalStatus || record.state}`);
  }

  /**
   * Cleans up stale commands older than maxAgeMs (default: 30 seconds).
   * Prevents memory leaks and ensures orphaned records don't block future utterances.
   */
  public cleanupStale(maxAgeMs: number = 30000): number {
    const now = Date.now();
    let cleaned = 0;

    for (const [cmdId, record] of this.commands.entries()) {
      if (now - record.updatedAt > maxAgeMs) {
        if (record.state !== 'COMPLETED' && record.state !== 'CANCELLED') {
          record.state = 'CANCELLED';
          record.finalStatus = 'CANCELLED';
          record.error = 'Expired due to stale ownership timeout';
        }
        this.commands.delete(cmdId);
        this.utteranceToCommand.delete(record.utteranceId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(`[CommandOwnership] 🧹 Cleaned up ${cleaned} stale command records.`);
    }
    return cleaned;
  }

  /**
   * Resets all session data on reconnect or session shutdown.
   */
  public resetSession(): void {
    console.log('[CommandOwnership] 🔄 Resetting command ownership session.');
    for (const record of this.commands.values()) {
      if (record.state !== 'COMPLETED') {
        record.state = 'CANCELLED';
        record.finalStatus = 'CANCELLED';
        record.error = 'Session reset / reconnected';
      }
    }
    this.commands.clear();
    this.utteranceToCommand.clear();
  }

  /**
   * Returns all records (for testing & diagnostics)
   */
  public getAllRecords(): CommandRecord[] {
    return Array.from(this.commands.values());
  }

  /**
   * Clear all records immediately (for test isolation)
   */
  public clearAll(): void {
    this.commands.clear();
    this.utteranceToCommand.clear();
  }
}

export const commandOwnershipManager = CommandOwnershipManager.getInstance();
export default commandOwnershipManager;
