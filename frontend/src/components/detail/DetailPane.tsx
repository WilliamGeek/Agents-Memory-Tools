'use client';

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  Copy,
  CornerDownRight,
  FolderOpen,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { api } from '../../api/client';
import {
  SessionDetail,
  SessionEventDetail,
  SessionItem,
} from '../../types/session';
import { toast } from 'sonner';
import { formatClock, formatDateTime, stripDatePrefix } from '../../lib/format';
import { platformMeta } from '../../lib/platform';
import { renderMarkdown } from '../../lib/markdown';
import { toolMeta } from '../../lib/toolMeta';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';
import {
  Shard,
  TURNS_PER_SHARD,
  Turn,
  ToolItem,
  buildShardTurns,
  firstLine,
  shardIndexBase,
  shardOffsetFor,
  toShard,
} from './turns';

type FetchEvent = (index: number, field: 'text' | 'payload' | 'both') => Promise<SessionEventDetail>;

/** 工具标签的等宽短码：Console 用两到四个字母表达工具类别，不用 emoji 破坏单色体系 */
const TOOL_CODES: Array<[RegExp, string]> = [
  [/终端|命令|shell|cmd/i, 'CMD'],
  [/脚本|exec|js/i, 'JS'],
  [/查阅|读取|read|view/i, 'READ'],
  [/写入|编辑|write|edit|patch/i, 'WRITE'],
  [/检索|搜索|find|grep/i, 'GREP'],
  [/目录|list|ls/i, 'LS'],
  [/联网|web search/i, 'WEB'],
  [/网页|fetch|http/i, 'HTTP'],
  [/任务|task|todo/i, 'TASK'],
  [/子代理|agent|subagent/i, 'AGENT'],
  [/交互|确认|ask/i, 'ASK'],
  [/消息|send|mail/i, 'MSG'],
  [/MCP|插件/i, 'MCP'],
  [/技能|skill/i, 'SKILL'],
  [/图像|图片|截图|image/i, 'IMG'],
  [/浏览器|browser|chrome|playwright/i, 'WEB'],
  [/计划|plan|workflow|工作流/i, 'PLAN'],
  [/环境|env|远程|remote/i, 'ENV'],
  [/时间|time|clock/i, 'TIME'],
  [/计算|calc/i, 'CALC'],
  [/批量|batch/i, 'BATCH'],
  [/记忆|memory/i, 'MEM'],
  [/结束|finish|done/i, 'FIN'],
  [/上传|附件|file/i, 'FILE'],
  [/平台动作|action/i, 'ACT'],
];

function toolCode(label: string): string {
  for (const [re, code] of TOOL_CODES) if (re.test(label)) return code;
  return 'TOOL';
}

/** 按类别聚合并保留各自颜色，用于折叠态的行动摘要。 */
function actionSummary(tools: ToolItem[]) {
  const counter = new Map<string, { label: string; count: number; code: string }>();
  for (const t of tools) {
    const meta = toolMeta(t.name);
    const cur = counter.get(meta.label);
    if (cur) cur.count += 1;
    else
      counter.set(meta.label, {
        label: meta.label.replace(/(命令|文件|进度|通信|模式|调用)$/, '') || meta.label,
        count: 1,
        code: toolCode(meta.label),
      });
  }
  return Array.from(counter.values());
}

/**
 * 行动类别色：保留 Console 的单色骨架，只在短码和卡片左轨上着色。
 * 六组颜色对应「读取 / 写入 / 命令 / 联网 / 代理 / 元信息」，不按工具名逐个发散。
 */
const TOOL_TONES: Record<string, { badge: string; rail: string }> = {
  READ: { badge: 'border-tool-read/35 bg-tool-read-soft text-tool-read', rail: 'border-l-tool-read' },
  GREP: { badge: 'border-tool-read/35 bg-tool-read-soft text-tool-read', rail: 'border-l-tool-read' },
  LS: { badge: 'border-tool-read/35 bg-tool-read-soft text-tool-read', rail: 'border-l-tool-read' },
  WRITE: { badge: 'border-tool-write/35 bg-tool-write-soft text-tool-write', rail: 'border-l-tool-write' },
  FILE: { badge: 'border-tool-write/35 bg-tool-write-soft text-tool-write', rail: 'border-l-tool-write' },
  CMD: { badge: 'border-tool-cmd/35 bg-tool-cmd-soft text-tool-cmd', rail: 'border-l-tool-cmd' },
  JS: { badge: 'border-tool-cmd/35 bg-tool-cmd-soft text-tool-cmd', rail: 'border-l-tool-cmd' },
  WEB: { badge: 'border-tool-web/35 bg-tool-web-soft text-tool-web', rail: 'border-l-tool-web' },
  HTTP: { badge: 'border-tool-web/35 bg-tool-web-soft text-tool-web', rail: 'border-l-tool-web' },
  IMG: { badge: 'border-tool-web/35 bg-tool-web-soft text-tool-web', rail: 'border-l-tool-web' },
  AGENT: { badge: 'border-tool-agent/35 bg-tool-agent-soft text-tool-agent', rail: 'border-l-tool-agent' },
  TASK: { badge: 'border-tool-agent/35 bg-tool-agent-soft text-tool-agent', rail: 'border-l-tool-agent' },
  SKILL: { badge: 'border-tool-agent/35 bg-tool-agent-soft text-tool-agent', rail: 'border-l-tool-agent' },
  MCP: { badge: 'border-tool-agent/35 bg-tool-agent-soft text-tool-agent', rail: 'border-l-tool-agent' },
  PLAN: { badge: 'border-tool-agent/35 bg-tool-agent-soft text-tool-agent', rail: 'border-l-tool-agent' },
  TOOL: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  ASK: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  MSG: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  ENV: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  TIME: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  CALC: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  BATCH: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  MEM: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  FIN: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
  ACT: { badge: 'border-tool-meta/30 bg-tool-meta-soft text-tool-meta', rail: 'border-l-tool-meta' },
};

/** 行动摘要只用文字色，不叠加底色，避免折叠态过重。 */
const TOOL_TEXT: Record<string, string> = {
  READ: 'text-tool-read',
  GREP: 'text-tool-read',
  LS: 'text-tool-read',
  WRITE: 'text-tool-write',
  FILE: 'text-tool-write',
  CMD: 'text-tool-cmd',
  JS: 'text-tool-cmd',
  WEB: 'text-tool-web',
  HTTP: 'text-tool-web',
  IMG: 'text-tool-web',
  AGENT: 'text-tool-agent',
  TASK: 'text-tool-agent',
  SKILL: 'text-tool-agent',
  MCP: 'text-tool-agent',
  PLAN: 'text-tool-agent',
  TOOL: 'text-tool-meta',
  ASK: 'text-tool-meta',
  MSG: 'text-tool-meta',
  ENV: 'text-tool-meta',
  TIME: 'text-tool-meta',
  CALC: 'text-tool-meta',
  BATCH: 'text-tool-meta',
  MEM: 'text-tool-meta',
  FIN: 'text-tool-meta',
  ACT: 'text-tool-meta',
};

/** 折叠态只展示有限类别，余量折成 +N；过长由外层单行省略，避免撑破轨道头。 */
const ACTION_SUMMARY_MAX = 6;

function ActionSummary({ tools }: { tools: ToolItem[] }) {
  const segments = actionSummary(tools);
  const shown = segments.slice(0, ACTION_SUMMARY_MAX);
  const rest = segments.length - shown.length;
  return (
    <>
      {shown.map((s, i) => (
        <React.Fragment key={s.label}>
          {i > 0 && <span className="text-ink-faint"> · </span>}
          <span className={TOOL_TEXT[s.code] || 'text-ink-muted'}>
            {s.label} ×{s.count}
          </span>
        </React.Fragment>
      ))}
      {rest > 0 && <span className="text-ink-faint"> · +{rest} 类</span>}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 基础小组件                                                          */
/* ------------------------------------------------------------------ */

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          toast.error('复制失败，请手动选择文本');
        }
      }}
      className="w-5 h-5 rounded-[3px] text-ink-faint hover:text-ink hover:bg-surface-sunken inline-flex items-center justify-center shrink-0"
      title={label}
      aria-label={label}
    >
      {done ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
    </button>
  );
}

const MemoMarkdown = memo(function MemoMarkdown({
  text,
  highlight,
  className = '',
}: {
  text: string;
  highlight: string;
  className?: string;
}) {
  const html = useMemo(() => ({ __html: renderMarkdown(text, highlight) }), [text, highlight]);
  return <div className={className} dangerouslySetInnerHTML={html} />;
});

function ClampedText({
  text,
  limit = 1200,
  className = '',
  plain = false,
  hiddenChars = 0,
  onFetchOriginal,
}: {
  text: string;
  limit?: number;
  className?: string;
  plain?: boolean;
  hiddenChars?: number;
  onFetchOriginal?: () => Promise<string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState<string | null>(null);

  const full = original ?? text;
  const hidden = original ? 0 : Math.max(0, hiddenChars);
  const remaining = Math.max(0, full.length - limit) + hidden;
  const truncated = remaining > 0;
  const shown = expanded || !truncated ? full : `${full.slice(0, limit)}…`;

  const toggle = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (onFetchOriginal && !original && hidden > 0) {
      setBusy(true);
      try {
        const fetched = await onFetchOriginal();
        setOriginal(fetched);
        setExpanded(true);
      } catch (e: any) {
        toast.error(`展开原始内容失败：${e?.message || '未知原因'}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    setExpanded(true);
  };

  return (
    <div>
      {plain ? <pre className={className}>{shown}</pre> : <div className={className}>{shown}</div>}
      {truncated && (
        <button onClick={toggle} className="mt-1 text-[10.5px] text-accent-ink hover:underline">
          {busy ? '加载中…' : expanded ? '收起' : `展开剩余 ${remaining.toLocaleString()} 字符`}
        </button>
      )}
    </div>
  );
}

/** 思考轨内容统一按 Markdown 渲染（所有平台），避免把 `**加粗**` 原样露出来 */
function ClampedMarkdown({
  text,
  limit = 4000,
  hiddenChars = 0,
  onFetchOriginal,
  className = '',
}: {
  text: string;
  limit?: number;
  hiddenChars?: number;
  onFetchOriginal?: () => Promise<string>;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState<string | null>(null);

  const full = original ?? text;
  const hidden = original ? 0 : Math.max(0, hiddenChars);
  const remaining = Math.max(0, full.length - limit) + hidden;
  const shown = expanded || !remaining ? full : `${full.slice(0, limit)}…`;

  const toggle = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (onFetchOriginal && !original && hidden > 0) {
      setBusy(true);
      try {
        setOriginal(await onFetchOriginal());
        setExpanded(true);
      } catch (e: any) {
        toast.error(`展开原始内容失败：${e?.message || '未知原因'}`);
      } finally {
        setBusy(false);
      }
      return;
    }
    setExpanded(true);
  };

  return (
    <div>
      <MemoMarkdown text={shown} highlight="" className={className} />
      {remaining > 0 && (
        <button onClick={toggle} className="mt-1 text-[10.5px] text-accent-ink hover:underline">
          {busy ? '加载中…' : expanded ? '收起' : `展开剩余 ${remaining.toLocaleString()} 字符`}
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 工具行                                                              */
/* ------------------------------------------------------------------ */

function ToolRow({ tool, fetchEvent }: { tool: ToolItem; fetchEvent?: FetchEvent }) {
  const [open, setOpen] = useState(false);
  const meta = toolMeta(tool.name);
  const rawTitle = (tool.display || '').trim();
  const label =
    (meta.label === '工具调用' || tool.name === 'action') && rawTitle ? rawTitle : meta.label;
  const code = toolCode(label);
  const tone = TOOL_TONES[code] || TOOL_TONES.TOOL;
  const canFetch = Boolean(fetchEvent);

  return (
    <div
      className={cn(
        'rounded-[5px] border border-line border-l-2 bg-surface overflow-hidden',
        tone.rail
      )}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full text-left h-7 px-2 flex items-center gap-1.5 hover:bg-surface-muted transition-colors"
        title="展开查看工具参数与输出"
      >
        <span
          className={cn(
            'mono-xs text-[8.5px] tracking-[0.06em] border rounded-[2px] px-1 h-[13px] inline-flex items-center shrink-0',
            tone.badge
          )}
        >
          {code}
        </span>
        <span className="text-[11px] font-medium text-ink shrink-0 max-w-[11rem] truncate">
          {label}
        </span>
        {tool.input && (
          <span className="text-[10px] text-ink-faint mono-xs truncate">{tool.input}</span>
        )}
        {tool.error && (
          <span className="inline-flex items-center gap-[2px] text-[9px] text-danger shrink-0">
            <AlertTriangle size={8} />
            失败
          </span>
        )}
        <span className="ml-auto flex items-center gap-1 text-[9.5px] text-ink-faint mono-xs shrink-0">
          {formatClock(tool.ts)}
          <ChevronDown size={9} className={cn('transition-transform', open && 'rotate-180')} />
        </span>
      </button>

      {open && (
        <div className="px-2 pb-2 pt-1.5 space-y-2 border-t border-line">
          <div className="flex items-center gap-3 text-[9.5px] text-ink-faint">
            <span>
              工具标识{' '}
              <span className="mono-xs text-ink-muted">
                {tool.name && tool.name !== 'tool' ? tool.name : '未记录'}
              </span>
            </span>
            {rawTitle && rawTitle !== tool.name && <span>平台动作 {rawTitle}</span>}
          </div>

          {tool.input && (
            <div>
              <div className="text-[9px] uppercase tracking-[0.12em] text-ink-faint mb-1">参数</div>
              <ClampedText
                plain
                text={tool.input}
                limit={600}
                hiddenChars={tool.callHiddenChars}
                onFetchOriginal={
                  canFetch && tool.callEventIndex >= 0
                    ? async () => {
                        const d = await fetchEvent!(tool.callEventIndex, 'payload');
                        return d.payload ? JSON.stringify(d.payload, null, 2) : d.text;
                      }
                    : undefined
                }
                className="text-[10.5px] leading-[1.65] text-ink-soft mono-xs whitespace-pre-wrap break-all bg-surface-muted border border-line rounded-[4px] p-1.5"
              />
            </div>
          )}

          {tool.output && (
            <div>
              <div className="text-[9px] uppercase tracking-[0.12em] text-ink-faint mb-1">
                输出 · {(tool.output.length + tool.resultHiddenChars).toLocaleString()} 字符
              </div>
              <ClampedText
                plain
                text={tool.output}
                limit={2000}
                hiddenChars={tool.resultHiddenChars}
                onFetchOriginal={
                  canFetch && tool.resultEventIndex >= 0
                    ? () => fetchEvent!(tool.resultEventIndex, 'text').then((d) => d.text)
                    : undefined
                }
                className="text-[10.5px] leading-[1.65] text-ink-muted mono-xs whitespace-pre-wrap break-all bg-surface-muted border border-line rounded-[4px] p-1.5"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 轨道（思考 / 行动）                                                  */
/* ------------------------------------------------------------------ */

function Track({
  title,
  summary,
  metaText,
  open,
  accent = 'act',
  children,
}: {
  title: string;
  summary?: React.ReactNode;
  metaText?: string;
  open: boolean;
  accent?: 'think' | 'act';
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(open);
  useEffect(() => setExpanded(open), [open]);

  return (
    <div className="border-t border-line">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full text-left h-7 flex items-center gap-1.5 text-ink-muted hover:text-ink group"
      >
        <ChevronRight
          size={10}
          className={cn(
            'text-ink-faint transition-transform shrink-0',
            expanded && 'rotate-90'
          )}
        />
        <span
          className={cn(
            'text-[9px] uppercase tracking-[0.12em] shrink-0',
            accent === 'think' ? 'text-think' : 'text-act'
          )}
        >
          {title}
        </span>
        {metaText && (
          <span className="text-[9.5px] text-ink-faint mono-xs tnum shrink-0">{metaText}</span>
        )}
        {summary && (
          <span className="text-[10px] text-ink-faint mono-xs truncate min-w-0 flex-1 text-left">
            {summary}
          </span>
        )}
      </button>
      {expanded && <div className="pb-2 pl-[15px] space-y-1.5">{children}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 主面板                                                              */
/* ------------------------------------------------------------------ */

export function DetailPane({ session }: { session: SessionItem | null }) {
  const {
    activeDetailCatalogId,
    activeDetailTurnIndex,
    openSessionDetail,
    closeSessionDetail,
    setActiveMigrateSession,
    bumpDataVersion,
    detailExpanded,
    toggleDetailExpanded,
  } = useStore();

  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [shards, setShards] = useState<Shard[]>([]);
  const [serverTurnsTotal, setServerTurnsTotal] = useState(0);
  const [serverNextOffset, setServerNextOffset] = useState(0);
  const [stalled, setStalled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshGaveUp, setRefreshGaveUp] = useState(false);
  const [error, setError] = useState('');
  const [focusTurn, setFocusTurn] = useState(1);
  const [pendingFocus, setPendingFocus] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [chatQuery, setChatQuery] = useState('');
  const [serverHits, setServerHits] = useState<number[] | null>(null);
  const [hitIdx, setHitIdx] = useState(0);
  const [turnInput, setTurnInput] = useState('1');
  const [expandAll, setExpandAll] = useState(false);
  const [rawOpen, setRawOpen] = useState<Record<number, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const shardsRef = useRef<Shard[]>([]);
  const loadedCidRef = useRef<string | null>(null);
  const inflightRef = useRef<Set<string>>(new Set());
  const refreshRetryRef = useRef(0);

  const open = Boolean(activeDetailCatalogId);
  const cid = activeDetailCatalogId;

  const appendShard = useCallback((shard: Shard, mode: 'replace' | 'append') => {
    setShards((prev) => {
      const base = mode === 'replace' ? [] : prev;
      const next = [...base.filter((s) => s.offset !== shard.offset), shard].sort(
        (a, b) => a.offset - b.offset
      );
      shardsRef.current = next;
      return next;
    });
  }, []);

  /* 首屏：只取覆盖目标轮的分片；同一会话的二次拉取静默更新，不清屏 */
  useEffect(() => {
    if (!cid) {
      loadedCidRef.current = null;
      setDetail(null);
      setShards([]);
      shardsRef.current = [];
      setServerTurnsTotal(0);
      setServerNextOffset(0);
      setStalled(false);
      setError('');
      setServerHits(null);
      setChatQuery('');
      inflightRef.current.clear();
      return;
    }
    const target = activeDetailTurnIndex && activeDetailTurnIndex > 0 ? activeDetailTurnIndex : 1;
    const offset = shardOffsetFor(target);
    let cancelled = false;
    const silent = loadedCidRef.current === cid;

    if (!silent) {
      setLoading(true);
      setStalled(false);
      setServerTurnsTotal(0);
      setDetail(null);
      setShards([]);
      shardsRef.current = [];
      inflightRef.current.clear();
      setFocusTurn(target);
      setPendingFocus(target);
      setExpandAll(false);
      setRawOpen({});
    }
    setError('');

    api
      .getSessionDetail(cid, { turnOffset: offset, turnLimit: TURNS_PER_SHARD })
      .then((d) => {
        if (cancelled) return;
        const shard = toShard(offset, d);
        if (shard.turnCount === 0) setStalled(true);
        loadedCidRef.current = cid;
        setDetail(d);
        if (d.turnsTotal > 0) setServerTurnsTotal(d.turnsTotal);
        if (d.nextTurnOffset > 0) setServerNextOffset(d.nextTurnOffset);
        appendShard(shard, silent ? 'append' : 'replace');
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || '加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cid, activeDetailTurnIndex, reloadKey, appendShard]);

  useEffect(() => {
    refreshRetryRef.current = 0;
    setRefreshGaveUp(false);
  }, [cid]);

  /* 豆包云端正文：最多轮询 8 次，约 24 秒后收起横幅，不再永久 pending */
  useEffect(() => {
    if (!detail) return;
    if (!detail.refreshPending) {
      refreshRetryRef.current = 0;
      setRefreshGaveUp(false);
      return;
    }
    if (!cid) return;
    if (refreshRetryRef.current >= 8) {
      setRefreshGaveUp(true);
      return;
    }
    const timer = setTimeout(() => {
      refreshRetryRef.current += 1;
      setReloadKey((k) => k + 1);
    }, 3000);
    return () => clearTimeout(timer);
  }, [cid, detail?.refreshPending]);

  const turns = useMemo(() => buildShardTurns(shards), [shards]);
  const totalTurns = Math.max(serverTurnsTotal, turns.length);

  const nextTurnOffset = useMemo(() => {
    let max = serverNextOffset;
    for (const s of shards) {
      const lastSpan = s.spans.length ? Number(s.spans[s.spans.length - 1].index) : NaN;
      const lastTurn = Number.isFinite(lastSpan)
        ? lastSpan + shardIndexBase(s)
        : s.offset + s.turnCount;
      max = Math.max(max, lastTurn + 1);
    }
    return max;
  }, [shards, serverNextOffset]);

  const hasMoreTurns = Boolean(
    !stalled && serverTurnsTotal > 0 && nextTurnOffset > 0 && nextTurnOffset <= totalTurns
  );

  const loadedTurnSet = useMemo(() => new Set(turns.map((t) => t.index)), [turns]);

  const fetchEvent = useCallback<FetchEvent>(
    async (index, field) => {
      if (!cid || !Number.isFinite(index) || index < 0) throw new Error('该事件没有可回源的下标');
      return api.getSessionEvent(cid, index, field);
    },
    [cid]
  );

  const loadShard = useCallback(
    async (offset: number): Promise<void> => {
      if (!cid) return;
      const key = `${cid}#${offset}`;
      if (shardsRef.current.some((s) => s.offset === offset)) return;
      if (inflightRef.current.has(key)) return;
      inflightRef.current.add(key);
      setLoadingMore(true);
      try {
        const d = await api.getSessionDetail(cid, { turnOffset: offset, turnLimit: TURNS_PER_SHARD });
        const shard = toShard(offset, d);
        if (shard.turnCount === 0) setStalled(true);
        if (d.turnsTotal > 0) setServerTurnsTotal(d.turnsTotal);
        if (d.nextTurnOffset > 0) setServerNextOffset(d.nextTurnOffset);
        setDetail((prev) => prev ?? d);
        appendShard(shard, 'append');
      } catch {
        /* 追加失败保留已有内容，按钮可重试 */
      } finally {
        inflightRef.current.delete(key);
        setLoadingMore(false);
      }
    },
    [cid, appendShard]
  );

  const loadMoreTurns = useCallback(() => {
    if (!hasMoreTurns || loadingMore) return;
    void loadShard(nextTurnOffset);
  }, [hasMoreTurns, loadingMore, loadShard, nextTurnOffset]);

  useEffect(() => {
    const el = moreRef.current;
    if (!el || !hasMoreTurns) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMoreTurns();
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreTurns, loadMoreTurns]);

  useEffect(() => {
    const q = chatQuery.trim();
    setServerHits(null);
    if (!cid || q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .searchInSession(cid, q, { strict: true })
        .then((matches) => {
          if (!cancelled) setServerHits(matches.map((m) => m.turnIndex));
        })
        .catch(() => {
          if (!cancelled) setServerHits(null);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [chatQuery, cid, reloadKey]);

  const localHits = useMemo(() => {
    const q = chatQuery.trim().toLowerCase();
    if (!q) return [] as number[];
    const found = new Set<number>();
    const scan = (txt: string, turnIndex: number) => {
      if (txt && txt.toLowerCase().includes(q)) found.add(turnIndex);
    };
    for (const t of turns) {
      if (t.user?.text) scan(t.user.text, t.index);
      t.thinks.forEach((th) => scan(th.text, t.index));
      t.tools.forEach((tl) => {
        scan(tl.input, t.index);
        scan(tl.output, t.index);
      });
      t.replies.forEach((r) => scan(r.text, t.index));
    }
    return [...found].sort((a, b) => a - b);
  }, [turns, chatQuery]);

  const hits = useMemo(() => {
    if (!chatQuery.trim()) return [] as number[];
    if (serverHits) return [...new Set(serverHits.filter((n) => n > 0))].sort((a, b) => a - b);
    return localHits;
  }, [localHits, serverHits, chatQuery]);

  const focusOn = useCallback(
    (n: number) => {
      const upper = Math.max(totalTurns, 1);
      const target = Math.min(Math.max(1, Math.round(n)), upper);
      setFocusTurn(target);
      const el = document.getElementById(`turn-${target}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setPendingFocus(null);
        return;
      }
      setPendingFocus(target);
      void loadShard(shardOffsetFor(target));
    },
    [totalTurns, loadShard]
  );

  const hitMarksRef = useRef<HTMLElement[]>([]);
  const [hitCount, setHitCount] = useState(0);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !chatQuery.trim()) {
      hitMarksRef.current = [];
      setHitCount(0);
      return;
    }
    const marks = Array.from(root.querySelectorAll<HTMLElement>('mark.chat-hit'));
    hitMarksRef.current = marks;
    setHitCount(marks.length);
    const activeIdx = marks.length ? Math.min(hitIdx, marks.length - 1) : 0;
    marks.forEach((m, i) => m.classList.toggle('chat-hit-active', i === activeIdx));
  }, [chatQuery, turns, expandAll, loading, rawOpen, hitIdx]);

  const gotoHit = (delta: number) => {
    const marks = hitMarksRef.current;
    if (marks.length > 0) {
      const next = (hitIdx + delta + marks.length) % marks.length;
      setHitIdx(next);
      const targetEl = marks[next];
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const turnSec = targetEl.closest<HTMLElement>('section[id^="turn-"]');
      if (turnSec) {
        const turnNum = Number(turnSec.id.replace('turn-', ''));
        if (Number.isFinite(turnNum) && turnNum > 0) setFocusTurn(turnNum);
      }
      return;
    }
    if (!hits.length) return;
    focusOn(hits[0]);
  };

  const jumpTo = (n: number) => {
    if (!turns.length && !serverTurnsTotal) return;
    focusOn(n);
  };

  useEffect(() => {
    setTurnInput(String(focusTurn));
  }, [focusTurn]);

  const commitTurnInput = () => {
    const upper = Math.max(totalTurns, 1);
    const n = Number.parseInt(turnInput.trim(), 10);
    if (!Number.isFinite(n)) {
      setTurnInput(String(focusTurn));
      return;
    }
    const target = Math.min(Math.max(1, n), upper);
    setTurnInput(String(target));
    jumpTo(target);
  };

  const stepTurn = (delta: number) => {
    const upper = Math.max(totalTurns, 1);
    const next = focusTurn + delta;
    jumpTo(next < 1 ? upper : next > upper ? 1 : next);
  };

  useEffect(() => {
    if (pendingFocus == null) return;
    if (!loadedTurnSet.has(pendingFocus)) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`turn-${pendingFocus}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setPendingFocus(null);
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [pendingFocus, loadedTurnSet, turns]);

  useEffect(() => {
    if (!open) return;
    const upper = Math.max(totalTurns, 1);
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusOn(focusTurn <= 1 ? upper : focusTurn - 1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusOn(focusTurn >= upper ? 1 : focusTurn + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, focusTurn, focusOn, totalTurns]);

  const meta = platformMeta(detail?.format || session?.format);
  const headerTitle = stripDatePrefix(detail?.title || session?.title) || '会话详情';
  const parentCid =
    detail?.parentCatalogId || (detail?.parentId ? `ag_${detail.parentId.slice(0, 12)}` : '');

  const turnNav = totalTurns > 1 && (
    <div className="h-7 inline-flex items-center rounded-md border border-line bg-surface text-[10.5px] text-ink-muted tnum shrink-0">
      <button
        onClick={() => jumpTo(1)}
        disabled={focusTurn <= 1}
        className="w-6 h-full inline-flex items-center justify-center rounded-l-md hover:bg-surface-sunken hover:text-ink disabled:opacity-30"
        title="第一条用户指令"
        aria-label="第一条用户指令"
      >
        <ChevronsLeft size={11} />
      </button>
      <button
        onClick={() => stepTurn(-1)}
        className="w-6 h-full inline-flex items-center justify-center hover:bg-surface-sunken hover:text-ink border-l border-line"
        title="上一条用户指令（首条时回到末条，Alt+↑）"
        aria-label="上一条用户指令"
      >
        <ChevronUp size={11} />
      </button>
      <span className="px-1 flex items-center gap-0.5 border-l border-line h-full">
        <input
          value={turnInput}
          onChange={(e) => setTurnInput(e.target.value.replace(/[^\d]/g, ''))}
          onBlur={commitTurnInput}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTurnInput();
            } else if (e.key === 'Escape') {
              setTurnInput(String(focusTurn));
              (e.target as HTMLInputElement).blur();
            }
          }}
          inputMode="numeric"
          aria-label="跳转到第几条用户指令"
          title="输入第几条用户指令，回车跳转"
          className="w-8 h-5 rounded-[2px] border border-line bg-surface text-center text-[10.5px] text-ink outline-none focus:border-accent mono-xs"
        />
        <span className="text-ink-faint mono-xs">/ {totalTurns}</span>
      </span>
      <button
        onClick={() => stepTurn(1)}
        className="w-6 h-full inline-flex items-center justify-center hover:bg-surface-sunken hover:text-ink border-l border-line"
        title="下一条用户指令（末条时回到首条，Alt+↓）"
        aria-label="下一条用户指令"
      >
        <ChevronDown size={11} />
      </button>
      <button
        onClick={() => jumpTo(totalTurns)}
        disabled={focusTurn >= totalTurns}
        className="w-6 h-full inline-flex items-center justify-center rounded-r-md hover:bg-surface-sunken hover:text-ink disabled:opacity-30 border-l border-line"
        title="最后一条用户指令"
        aria-label="最后一条用户指令"
      >
        <ChevronsRight size={11} />
      </button>
    </div>
  );

  return (
    <>
      {/* 窄屏遮罩：详情在 <1180px 时是全屏浮层 */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-scrim/30 min-[1180px]:hidden"
          onClick={closeSessionDetail}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          'z-50 bg-surface flex flex-col min-h-0',
          open ? 'fixed inset-0' : 'hidden',
          'min-[1180px]:static min-[1180px]:inset-auto min-[1180px]:z-auto min-[1180px]:shrink-0 min-[1180px]:border-l min-[1180px]:border-line',
          detailExpanded
            ? 'min-[1180px]:flex-1 min-[1180px]:w-auto'
            : 'min-[1180px]:w-[48%] min-[1180px]:min-w-[520px] min-[1180px]:max-w-[720px]'
        )}
        aria-label="会话详情"
      >
        <header className="shrink-0 px-3.5 pt-2.5 pb-2 border-b border-line">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[9.5px] text-ink-faint mono-xs">
                <span className="w-[6px] h-[6px] rounded-[2px] shrink-0" style={{ backgroundColor: meta.color }} />
                <span className="uppercase tracking-[0.08em] text-ink-muted">{meta.label}</span>
                {(detail || session) && (
                  <>
                    <span className="text-line-strong">·</span>
                    <span>{formatDateTime(detail?.startedAt || session?.startedAt)}</span>
                    <span className="text-line-strong">·</span>
                    <span>{detail ? `${detail.eventsCount} 事件` : `${session?.records ?? 0} 步`}</span>
                    <span className="text-line-strong">·</span>
                    <span>{totalTurns || session?.records || 0} 轮</span>
                  </>
                )}
              </div>

              <h2
                className="mt-1 text-[13.5px] font-semibold leading-[1.4] text-ink line-clamp-2"
                title={headerTitle}
              >
                {headerTitle}
              </h2>

              {detail?.isChild && parentCid && (
                <div className="mt-1 flex items-center gap-1 text-[10.5px] text-ink-muted">
                  <CornerDownRight size={10} className="shrink-0 text-ink-faint" />
                  <span className="shrink-0">父会话</span>
                  <button
                    type="button"
                    onClick={() => openSessionDetail(parentCid)}
                    className="text-accent-ink hover:underline truncate text-left"
                    title={`切回主会话：${detail.parentTitle || detail.parentId}`}
                  >
                    {detail.parentTitle || detail.parentId}
                  </button>
                  {detail.agentName && (
                    <span className="mono-xs text-[9.5px] px-1 h-[15px] inline-flex items-center rounded-[2px] border border-line bg-surface-muted text-ink-muted shrink-0">
                      {detail.agentName}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {/* 后端 cloud_link 目前是 doubao_cloud://<cid> 的索引合成键，
                  不是浏览器可打开的协议；只有真实 http(s) 链接才显示入口。 */}
              {detail?.cloudLink?.startsWith('http') && (
                <a
                  href={detail.cloudLink}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="h-6 px-1.5 rounded-[4px] text-[10px] text-accent-ink hover:bg-surface-sunken inline-flex items-center"
                  title="打开云端原始会话"
                >
                  云端
                </a>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggleDetailExpanded}
                title={detailExpanded ? '退出专注阅读' : '专注阅读（占满内容区）'}
                aria-label="切换专注阅读"
              >
                {detailExpanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={async () => {
                  const path = session?.filePath;
                  if (!path) {
                    toast.error('该会话没有可复制的绝对路径');
                    return;
                  }
                  try {
                    await navigator.clipboard.writeText(path);
                    toast.success('已复制绝对路径');
                  } catch {
                    toast.error('复制失败，请手动选择文本');
                  }
                }}
                title="复制会话文件的绝对路径"
                aria-label="复制绝对路径"
              >
                <Copy size={12} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => {
                  const path = session?.filePath;
                  if (!path) {
                    toast.error('该会话没有可定位的源文件');
                    return;
                  }
                  api
                    .openFolder(path)
                    .then(() => toast.success('已在资源管理器中定位'))
                    .catch((err) => toast.error(`打开目录失败：${err.message}`));
                }}
                title="在资源管理器中定位"
                aria-label="打开所在目录"
              >
                <FolderOpen size={12} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => {
                  if (!detail || !activeDetailCatalogId) return;
                  const s = session;
                  setActiveMigrateSession(
                    s
                      ? { ...s, catalogId: activeDetailCatalogId }
                      : ({
                          catalogId: activeDetailCatalogId,
                          sessionId: detail.sessionId,
                          format: detail.format,
                          title: detail.title,
                          titleAliases: [],
                          startedAt: detail.startedAt,
                          mtime: 0,
                          records: detail.eventsCount,
                          bytes: 0,
                          tokens: 0,
                          chatTokens: 0,
                          inputTokens: 0,
                          outputTokens: 0,
                          thoughtsTokens: 0,
                          contentTokens: 0,
                          cacheReadTokens: 0,
                          cacheMissTokens: 0,
                          freshTokens: 0,
                          usageSource: 'estimated',
                          filePath: '',
                          exists: true,
                          children: [],
                          childrenCount: 0,
                          lineage: '',
                          lineageSize: 0,
                          lineageHeadTitle: '',
                          lineageHeadId: '',
                          lineageHeadSteps: 0,
                          branchLabel: '',
                          isLineageBranch: false,
                          sideQuestion: '',
                          parentId: '',
                          isChild: Boolean(detail.isChild),
                          nestingDepth: 0,
                          agentName: '',
                        } as SessionItem)
                  );
                }}
                title="迁移此会话"
                aria-label="迁移此会话"
              >
                <ArrowRightLeft size={12} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={async () => {
                  if (!activeDetailCatalogId || !detail) return;
                  if (
                    !window.confirm(
                      `确定彻底删除该会话？\n\n${detail.title}\n\n会同时清理其派生的子代理会话，不可撤销。`
                    )
                  )
                    return;
                  try {
                    await api.deleteByCatalogId(activeDetailCatalogId);
                    toast.success('会话已删除');
                    closeSessionDetail();
                    bumpDataVersion();
                  } catch (e: any) {
                    toast.error(`删除失败：${e.message}`);
                  }
                }}
                className="hover:!text-danger hover:!bg-danger-soft"
                title="删除此会话"
                aria-label="删除此会话"
              >
                <Trash2 size={12} />
              </Button>
              <span className="w-px h-4 bg-line mx-0.5" aria-hidden />
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={closeSessionDetail}
                title="关闭详情"
                aria-label="关闭详情"
              >
                <X size={13} />
              </Button>
            </div>
          </div>
        </header>

        {/* 工具条：轮次导航 + 会话内检索 */}
        <div className="shrink-0 h-[42px] px-3 border-b border-line bg-surface flex items-center gap-2">
          {turnNav}

          <div className="relative flex-1 min-w-[110px]">
            <Search
              size={11}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint pointer-events-none"
            />
            <input
              value={chatQuery}
              onChange={(e) => {
                setChatQuery(e.target.value);
                setHitIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  gotoHit(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder="会话内搜索"
              className="w-full h-7 pr-6 rounded-md bg-surface border border-line text-[11.5px] text-ink placeholder:text-ink-faint focus:border-accent transition-colors"
              style={{ paddingLeft: 26 }}
              aria-label="在本次会话中搜索"
            />
            {chatQuery && (
              <button
                onClick={() => {
                  setChatQuery('');
                  setHitIdx(0);
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-ink-faint hover:text-ink"
                title="清除搜索"
                aria-label="清除搜索"
              >
                <X size={10} />
              </button>
            )}
          </div>

          {chatQuery && (
            <div className="flex items-center gap-1 text-[10px] text-ink-muted tnum shrink-0">
              <span>
                {hitCount
                  ? `${Math.min(hitIdx + 1, hitCount)}/${hitCount} 处`
                  : hits.length
                    ? `${hits.length} 轮命中`
                    : '0/0'}
              </span>
              <button
                onClick={() => gotoHit(-1)}
                disabled={!hitCount && !hits.length}
                className="w-5 h-5 rounded-[3px] hover:bg-surface-sunken hover:text-ink inline-flex items-center justify-center disabled:opacity-30"
                title="上一个匹配 (Shift+Enter)"
                aria-label="上一个匹配"
              >
                <ChevronUp size={11} />
              </button>
              <button
                onClick={() => gotoHit(1)}
                disabled={!hitCount && !hits.length}
                className="w-5 h-5 rounded-[3px] hover:bg-surface-sunken hover:text-ink inline-flex items-center justify-center disabled:opacity-30"
                title="下一个匹配 (Enter)"
                aria-label="下一个匹配"
              >
                <ChevronDown size={11} />
              </button>
            </div>
          )}

          <Button
            variant="ghost"
            size="xs"
            onClick={() => setExpandAll((v) => !v)}
            className="shrink-0"
            title={expandAll ? '把所有轨道折叠起来' : '展开全部思考与行动'}
          >
            {expandAll ? '收起全部' : '展开全部'}
          </Button>
        </div>

        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
          {loading && (
            <div className="py-24 flex flex-col items-center gap-2 text-ink-faint text-[11.5px]">
              <Loader2 size={16} className="animate-spin" />
              正在解析会话事件流…
            </div>
          )}

          {!loading && error && (
            <div className="py-20 px-6 text-center">
              <AlertTriangle size={18} className="mx-auto text-danger mb-2" />
              <p className="text-[12.5px] text-ink">加载失败：{error}</p>
              <p className="text-[11px] text-ink-faint mt-1">
                该会话可能已被删除、文件不可读，或后端正在执行扫描。
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setReloadKey((k) => k + 1)}>
                重新加载
              </Button>
            </div>
          )}

          {!loading && !error && (
            <div className="px-4 py-2.5 mx-auto w-full max-w-reading">
              {detail?.notice && (
                <div className="mb-2 flex items-start gap-2 rounded-md border border-line bg-surface-muted px-2.5 py-2 text-[11px] leading-relaxed text-ink-soft">
                  <Info size={12} className="mt-0.5 shrink-0 text-ink-faint" />
                  <span>{detail.notice}</span>
                </div>
              )}

              {detail?.refreshPending && !refreshGaveUp && (
                <div className="mb-2 flex items-start gap-2 rounded-md border border-warn/30 bg-warn-soft px-2.5 py-2 text-[11px] leading-relaxed text-warn">
                  <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin" />
                  <span>云端正文正在同步，完成后会自动刷新…</span>
                </div>
              )}

              {turns.length === 0 && (
                <div className="py-20 text-center text-[11.5px] text-ink-muted">
                  该会话没有可展示的对话记录
                </div>
              )}

              {turns.map((turn) => (
                <TurnBlock
                  key={turn.index}
                  turn={turn}
                  query={chatQuery}
                  expandAll={expandAll}
                  rawOpen={Boolean(rawOpen[turn.index])}
                  onToggleRaw={() =>
                    setRawOpen((prev) => ({ ...prev, [turn.index]: !prev[turn.index] }))
                  }
                  fetchEvent={fetchEvent}
                />
              ))}

              {hasMoreTurns && (
                <div ref={moreRef} className="py-3 flex justify-center">
                  <Button variant="outline" size="sm" onClick={loadMoreTurns} disabled={loadingMore}>
                    {loadingMore ? '加载中…' : `加载更多轮次（${nextTurnOffset} / ${totalTurns}）`}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 单轮                                                                */
/* ------------------------------------------------------------------ */

function TurnBlock({
  turn,
  query,
  expandAll,
  rawOpen,
  onToggleRaw,
  fetchEvent,
}: {
  turn: Turn;
  query: string;
  expandAll: boolean;
  rawOpen: boolean;
  onToggleRaw: () => void;
  fetchEvent: FetchEvent;
}) {
  const thinkChars = turn.thinks.reduce((a, t) => a + t.text.length, 0);
  const actionChars = turn.tools.reduce((a, t) => a + t.input.length + t.output.length, 0);

  return (
    <section
      id={`turn-${turn.index}`}
      className="grid grid-cols-[28px_minmax(0,1fr)] gap-2.5 py-3 border-b border-line last:border-b-0 scroll-mt-1"
    >
      <div className="flex flex-col items-center pt-0.5 select-none">
        <span className="mono-xs text-[9px] text-ink-faint tnum">{String(turn.index).padStart(2, '0')}</span>
        <span className="mt-1.5 w-px flex-1 bg-line" aria-hidden />
      </div>

      <div className="min-w-0">
        {turn.user && (
          <div className="rounded-md border border-line border-l-2 border-l-ink bg-surface px-2.5 py-2">
            <div className="flex items-center gap-2 text-[9.5px] mono-xs mb-1.5">
              <span className="uppercase tracking-[0.12em] text-ink">用户指令</span>
              <span className="text-ink-faint tnum">#{turn.index}</span>
              <span className="text-ink-faint">{formatClock(turn.user.timestamp)}</span>
              {turn.user.hiddenChars > 0 && (
                <span className="text-ink-faint">· 已折叠 {turn.user.hiddenChars} 字符系统提示</span>
              )}
              <span className="ml-auto flex items-center gap-1.5 text-ink-faint">
                <span className="tnum">{turn.user.text.length.toLocaleString()} 字符</span>
                {turn.user.rawText && turn.user.rawText !== turn.user.text && (
                  <button
                    onClick={onToggleRaw}
                    className="h-[16px] px-1 rounded-[2px] border border-line bg-surface text-[9px] text-ink-muted hover:text-ink hover:border-line-strong"
                    title="切换「净化后的指令」与「含系统提示的原始记录」"
                  >
                    {rawOpen ? '净化后' : '原始记录'}
                  </button>
                )}
                <CopyButton text={turn.user.text} label="复制用户指令" />
              </span>
            </div>

            <MemoMarkdown text={turn.user.text} highlight={query} className="md-body text-[13px]" />

            {rawOpen && (
              <pre className="mt-2 max-h-64 overflow-auto rounded-[4px] border border-line bg-surface-muted p-2 text-[10.5px] leading-[1.6] text-ink-muted mono-xs whitespace-pre-wrap break-words">
                {turn.user.rawText}
              </pre>
            )}
          </div>
        )}

        {turn.thinks.length > 0 && (
          <Track
            title="思考"
            accent="think"
            metaText={`${turn.thinks.length} 段 · ${thinkChars.toLocaleString()} 字`}
            summary={firstLine(turn.thinks[0].text.replace(/\*\*/g, '').replace(/`/g, ''), 52)}
            open={expandAll}
          >
            {turn.thinks.map((th, i) => (
              <div key={i} className="border-l border-line pl-2.5">
                <div className="text-[9px] text-ink-faint mono-xs tnum mb-0.5">
                  {formatClock(th.ts)} · {(th.text.length + th.hiddenChars).toLocaleString()} 字符
                </div>
                <ClampedMarkdown
                  text={th.text}
                  hiddenChars={th.hiddenChars}
                  onFetchOriginal={
                    th.eventIndex >= 0
                      ? () => fetchEvent(th.eventIndex, 'text').then((d) => d.text)
                      : undefined
                  }
                  className="md-body text-[11.5px] leading-[1.7] text-ink-muted"
                />
              </div>
            ))}
          </Track>
        )}

        {turn.tools.length > 0 && (
          <Track
            title="行动"
            metaText={`${turn.tools.length} 步 · ${actionChars.toLocaleString()} 字`}
            summary={<ActionSummary tools={turn.tools} />}
            open={expandAll}
          >
            {turn.tools.map((tl, i) => (
              <ToolRow key={i} tool={tl} fetchEvent={fetchEvent} />
            ))}
          </Track>
        )}

        {turn.replies.map((rep, i) => (
          <div key={i} className="border-t border-line pt-2 mt-0.5">
            <div className="flex items-center gap-2 text-[9.5px] mono-xs mb-1">
              <span className="uppercase tracking-[0.12em] text-ink-muted">回复</span>
              <span className="text-ink-faint">{formatClock(rep.ts)}</span>
              <span className="text-ink-faint tnum">{rep.text.length.toLocaleString()} 字</span>
              <span className="ml-auto flex items-center">
                <CopyButton text={rep.text} label="复制该段回复" />
              </span>
            </div>
            <MemoMarkdown text={rep.text} highlight={query} className="md-body" />
          </div>
        ))}
      </div>
    </section>
  );
}
