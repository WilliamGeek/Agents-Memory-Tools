import { SessionDetail, SessionEvent, SessionTurnSpan } from '../../types/session';
import { toolDetail } from '../../lib/toolMeta';

/**
 * 会话事件 → 「指令 / 思考 / 行动 / 回复」四轨。
 *
 * 这套分轮口径与后端 services/turns.py 一致，分片只改变“喂进来的 events”，
 * 不改变逻辑本身。全部为纯函数，便于在副本里单独测试与替换渲染层。
 */

export interface ThinkItem {
  text: string;
  ts: string;
  eventIndex: number;
  hiddenChars: number;
  /** true = 由同轮中间 assistant 消息降级为“思考”轨的过程性说明，不是模型思维链；展示时与普通思考统一按 Markdown 渲染 */
  progress: boolean;
}

export interface ToolItem {
  name: string;
  display: string;
  input: string;
  output: string;
  error: boolean;
  ts: string;
  callEventIndex: number;
  callHiddenChars: number;
  resultEventIndex: number;
  resultHiddenChars: number;
}

export interface ReplyItem {
  text: string;
  ts: string;
  eventIndex: number;
  hiddenChars: number;
}

export interface Turn {
  index: number;
  user?: SessionEvent;
  thinks: ThinkItem[];
  tools: ToolItem[];
  replies: ReplyItem[];
}

export function firstLine(s: string, max = 90): string {
  const line = (s || '').split('\n').find((l) => l.trim()) || '';
  const t = line.trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** 分轮：`kind === 'message' && role === 'user'` 为轮边界 */
export function buildTurns(events: SessionEvent[]): Turn[] {
  const turns: Turn[] = [];
  let current: Turn | null = null;

  const ensure = (): Turn => {
    if (!current) {
      current = { index: 1, thinks: [], tools: [], replies: [] };
      turns.push(current);
    }
    return current;
  };

  for (const evt of events) {
    if (evt.kind === 'message' && evt.role === 'user') {
      current = { index: turns.length + 1, user: evt, thinks: [], tools: [], replies: [] };
      turns.push(current);
      continue;
    }
    const turn = ensure();

    if (evt.kind === 'thinking') {
      if (evt.text.trim()) {
        turn.thinks.push({
          text: evt.text,
          ts: evt.timestamp,
          eventIndex: evt.eventIndex,
          hiddenChars: evt.truncatedChars,
          progress: Boolean((evt as any).progress),
        });
      }
      continue;
    }

    if (evt.kind === 'tool_call') {
      const payload = evt.payload as any;
      // 豆包事件带 display_name：没有 input 时不能拿正文里的状态句冒充参数
      const detail =
        toolDetail(payload) || (payload?.display_name ? '' : firstLine(evt.text || '', 400));
      turn.tools.push({
        name: evt.toolName || 'tool',
        display: String(payload?.display_name || ''),
        input: detail ? firstLine(detail, 400) : '',
        output: '',
        error: false,
        ts: evt.timestamp,
        callEventIndex: evt.eventIndex,
        callHiddenChars: evt.truncatedChars,
        resultEventIndex: -1,
        resultHiddenChars: 0,
      });
      continue;
    }

    if (evt.kind === 'tool_result') {
      const last = [...turn.tools].reverse().find((t) => !t.output);
      const isError = Boolean((evt.payload as any)?.is_error);
      const output = evt.text || '';
      if (last) {
        last.output = output;
        last.error = isError;
        last.resultEventIndex = evt.eventIndex;
        last.resultHiddenChars = evt.truncatedChars;
      } else if (output) {
        turn.tools.push({
          name: evt.toolName || 'tool',
          display: String((evt.payload as any)?.display_name || ''),
          input: '',
          output,
          error: isError,
          ts: evt.timestamp,
          callEventIndex: -1,
          callHiddenChars: 0,
          resultEventIndex: evt.eventIndex,
          resultHiddenChars: evt.truncatedChars,
        });
      }
      continue;
    }

    if (evt.text.trim()) {
      turn.replies.push({
        text: evt.text,
        ts: evt.timestamp,
        eventIndex: evt.eventIndex,
        hiddenChars: evt.truncatedChars,
      });
    }
  }

  return turns;
}

/**
 * 同轮的多条 assistant message 里，只有最后一条是最终回复；
 * 其余是过程性说明，归入“思考”轨，按 Markdown 渲染。
 */
export function demoteAssistantProgress(turns: Turn[]): Turn[] {
  for (const turn of turns) {
    if (turn.replies.length <= 1) continue;
    const final = turn.replies[turn.replies.length - 1];
    for (const reply of turn.replies.slice(0, -1)) {
      if (!reply.text.trim()) continue;
      turn.thinks.push({
        text: reply.text,
        ts: reply.ts,
        eventIndex: reply.eventIndex,
        hiddenChars: reply.hiddenChars,
        progress: true,
      });
    }
    turn.replies = [final];
  }
  return turns;
}

/* ------------------------------------------------------------------ */
/* 分片合并                                                            */
/* ------------------------------------------------------------------ */

export const TURNS_PER_SHARD = 8;

export interface Shard {
  offset: number;
  turnCount: number;
  events: SessionEvent[];
  spans: SessionTurnSpan[];
  turnIndexes: number[];
  hasMoreTurns: boolean;
  turnsTotal: number;
  nextTurnOffset: number;
}

/** 第 n 轮（1 基）落在哪个 turn_offset 上；后端 offset 为 1 基 */
export function shardOffsetFor(turnNumber: number): number {
  return Math.max(1, Math.floor(turnNumber));
}

export function toShard(offset: number, d: SessionDetail): Shard {
  const events: SessionEvent[] = d.events.map((e, i) => ({
    ...e,
    eventIndex: Number.isFinite(d.eventIndexes[i]) ? d.eventIndexes[i] : -1,
  }));
  return {
    offset,
    turnCount: buildTurns(events).length,
    events,
    spans: d.turns,
    turnIndexes: d.turnIndexes,
    hasMoreTurns: d.hasMoreTurns,
    turnsTotal: d.turnsTotal,
    nextTurnOffset: d.nextTurnOffset,
  };
}

export function shardIndexBase(shard: Shard): number {
  return shard.spans.some((s) => Number(s.index) === 0) ? 1 : 0;
}

export function shardTurnStarts(events: SessionEvent[]): number[] {
  const starts: number[] = [];
  events.forEach((e, i) => {
    if (i === 0 || (e.kind === 'message' && e.role === 'user')) starts.push(i);
  });
  return starts;
}

/**
 * 本地第 localIndex 轮对应的绝对轮号（1 基）。
 * 权威来源是 `turn_index`（与裁剪后的 events 逐项平行）。
 */
export function absoluteTurnNumber(
  shard: Shard,
  localIndex: number,
  starts: number[],
  localCount: number
): number {
  const start = starts[localIndex - 1];
  if (start !== undefined && shard.turnIndexes.length > start) {
    const idx = Number(shard.turnIndexes[start]);
    if (Number.isFinite(idx) && idx > 0) return idx;
  }
  if (!shard.spans.length) return localIndex;
  const spanCount = shard.spans.length;
  const hasPrefixTurn = localCount > spanCount;
  const slot = hasPrefixTurn ? localIndex - 2 : localIndex - 1;
  const clamped = Math.min(Math.max(0, slot), spanCount - 1);
  return Number(shard.spans[clamped].index) + shardIndexBase(shard);
}

const thinkKey = (item: ThinkItem) =>
  item.eventIndex >= 0
    ? `e${item.eventIndex}`
    : `t${item.ts}|${item.text.length}|${item.text.slice(0, 48)}`;

const replyKey = (item: ReplyItem) =>
  item.eventIndex >= 0
    ? `e${item.eventIndex}`
    : `t${item.ts}|${item.text.length}|${item.text.slice(0, 48)}`;

const toolKey = (item: ToolItem) =>
  item.callEventIndex >= 0
    ? `e${item.callEventIndex}`
    : `t${item.ts}|${item.name}|${item.input.length}`;

function dedupeThinks(list: ThinkItem[]): ThinkItem[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    const key = thinkKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dedupeReplies(list: ReplyItem[]): ReplyItem[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    const key = replyKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dedupeTools(list: ToolItem[]): ToolItem[] {
  const merged = new Map<string, ToolItem>();
  for (const item of list) {
    const key = toolKey(item);
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...item });
      continue;
    }
    if (!prev.output && item.output) {
      prev.output = item.output;
      prev.resultEventIndex = item.resultEventIndex;
      prev.resultHiddenChars = item.resultHiddenChars;
    }
    prev.error = prev.error || item.error;
    if (!prev.input && item.input) prev.input = item.input;
    if (!prev.display && item.display) prev.display = item.display;
  }
  return [...merged.values()];
}

export function buildShardTurns(shards: Shard[]): Turn[] {
  const byIndex = new Map<number, Turn>();
  for (const shard of [...shards].sort((a, b) => a.offset - b.offset)) {
    const local = buildTurns(shard.events);
    const starts = shardTurnStarts(shard.events);
    local.forEach((turn, i) => {
      const abs = absoluteTurnNumber(shard, i + 1, starts, local.length);
      const prev = byIndex.get(abs);
      if (!prev) {
        byIndex.set(abs, { ...turn, index: abs });
        return;
      }
      byIndex.set(abs, {
        index: abs,
        user: turn.user ?? prev.user,
        thinks: dedupeThinks([...prev.thinks, ...turn.thinks]),
        tools: dedupeTools([...prev.tools, ...turn.tools]),
        replies: dedupeReplies([...prev.replies, ...turn.replies]),
      });
    });
  }
  return demoteAssistantProgress([...byIndex.values()].sort((a, b) => a.index - b.index));
}
