'use client';

import React, { useRef } from 'react';
import {
  Search,
  X,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  FolderOpen,
  ArrowRightLeft,
  Trash2,
  CornerDownRight,
  ChevronDown,
  CopyMinus,
  AlertTriangle,
  Inbox,
  Loader2,
  Check,
  Copy,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { api } from '../../api/client';
import { SessionItem } from '../../types/session';
import { platformMeta } from '../../lib/platform';
import { SubagentPanel } from './SubagentPanel';
import {
  formatBytes,
  formatCount,
  formatDateTime,
  formatRelative,
  formatTokens,
  stripDatePrefix,
} from '../../lib/format';
import { toast } from 'sonner';
import { cn } from '../../lib/cn';

const SORTS = [
  { value: 'mtime', label: '最近活跃' },
  { value: 'started_at', label: '创建时间' },
  { value: 'bytes', label: '文件大小' },
  { value: 'tokens', label: 'Token 数量' },
  { value: 'records', label: '交互步数' },
  { value: 'title', label: '标题名称' },
  { value: 'format', label: '平台类型' },
];

/** 绝对路径复制：常驻在指标行，不随悬浮出现而改变行高 */
function CopyPathButton({ path }: { path: string }) {
  const [done, setDone] = React.useState(false);
  if (!path) return null;
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(path);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error('复制失败，请手动选择文本');
        }
      }}
      className={cn(
        'shrink-0 inline-flex items-center gap-[3px] transition-colors',
        done ? 'text-ok' : 'text-ink-faint hover:text-ink'
      )}
      title={`点击复制绝对路径：${path}`}
    >
      {done ? <Check size={9} /> : <Copy size={9} />}
      <span>{done ? '已复制' : '路径'}</span>
    </button>
  );
}

/** 行内操作：只在悬浮时出现，避免每行常驻 4 个按钮的噪声 */
function RowActions({ session, onChanged }: { session: SessionItem; onChanged?: () => void }) {
  const { setActiveMigrateSession } = useStore();
  return (
    <div data-row-actions className="shrink-0 flex items-center gap-0.5 rounded-md border border-line bg-surface px-0.5 opacity-0 pointer-events-none transition-opacity group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (!session.filePath) {
            toast.error('该会话没有可定位的源文件');
            return;
          }
          api
            .openFolder(session.filePath)
            .then(() => toast.success('已在资源管理器中定位'))
            .catch((err) => toast.error(`打开目录失败：${err.message}`));
        }}
        className="w-5 h-5 rounded-[4px] text-ink-faint hover:text-ink hover:bg-surface-sunken inline-flex items-center justify-center"
        title="在资源管理器中定位源文件"
        aria-label="打开所在目录"
      >
        <FolderOpen size={11} />
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setActiveMigrateSession(session);
        }}
        className="w-5 h-5 rounded-[4px] text-ink-faint hover:text-ink hover:bg-surface-sunken inline-flex items-center justify-center"
        title="迁移到其他平台"
        aria-label="迁移会话"
      >
        <ArrowRightLeft size={11} />
      </button>
      <button
        onClick={async (e) => {
          e.stopPropagation();
          const ok = window.confirm(
            `确定彻底删除该会话？\n\n${session.title}\n${
              session.childrenCount ? `\n将同时删除 ${session.childrenCount} 个子代理会话。\n` : ''
            }`
          );
          if (!ok) return;
          try {
            const res = await api.deleteSession(session);
            toast.success(`已删除，释放 ${(res.freed_bytes / 1024).toFixed(1)} KB`);
            onChanged?.();
          } catch (err: any) {
            toast.error(`删除失败：${err.message}`);
          }
        }}
        className="w-5 h-5 rounded-[4px] text-ink-faint hover:text-danger hover:bg-danger-soft inline-flex items-center justify-center"
        title="删除会话"
        aria-label="删除会话"
      >
        <Trash2 size={11} />
      </button>
    </div>
  );
}

function SessionRow({
  session,
  onChanged,
  active,
  childrenOpen,
  onToggleChildren,
}: {
  session: SessionItem;
  onChanged?: () => void;
  active: boolean;
  childrenOpen: boolean;
  onToggleChildren: () => void;
}) {
  const {
    openSessionDetail,
    selectedCatalogIds,
    toggleSelectSession,
    sortField,
  } = useStore();
  const meta = platformMeta(session.format);
  const selected = selectedCatalogIds.includes(session.catalogId);
  const recorded = session.usageSource === 'recorded';
  const sortByCreated = sortField === 'started_at';
  const displayTime = sortByCreated ? session.startedAt || session.mtime : session.mtime || session.startedAt;
  const timeLabel = sortByCreated ? '创建时间' : '最近活跃';
  const isForkGroup = session.lineageSize > 1 && !session.isLineageBranch;
  const hasChildren = session.childrenCount > 0;

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => openSessionDetail(session.catalogId)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openSessionDetail(session.catalogId);
          }
        }}
        className={cn(
          'group relative w-full text-left grid grid-cols-[14px_minmax(0,1fr)_84px] gap-2.5 px-3.5 py-2.5 border-b border-line transition-colors cursor-pointer',
          active ? 'bg-surface-sunken' : 'hover:bg-surface-sunken/60',
          selected && 'bg-surface-sunken'
        )}
      >
      {active && (
        <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-accent" aria-hidden />
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleSelectSession(session.catalogId);
        }}
        className={cn(
          'mt-[3px] w-[13px] h-[13px] rounded-[3px] border inline-flex items-center justify-center transition-opacity',
          selected
            ? 'bg-ink border-ink text-surface opacity-100'
            : 'border-line-strong bg-surface opacity-0 group-hover:opacity-100 focus:opacity-100'
        )}
        title={selected ? '取消选择' : '选择该会话，用于批量操作'}
        aria-label="选择会话"
      >
        {selected && (
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden>
            <path d="M1 4L3.2 6.2L7 2.2" stroke="currentColor" strokeWidth="1.4" fill="none" />
          </svg>
        )}
      </button>

      <div className="min-w-0">
        <div className="flex items-start gap-1.5 min-w-0">
          <span
            className="mt-[6px] w-[6px] h-[6px] rounded-[2px] shrink-0"
            style={{ backgroundColor: meta.color }}
            title={meta.label}
          />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span
                className={cn(
                  'text-[12.5px] leading-[1.5] min-w-0 max-w-[44rem] break-words [overflow-wrap:anywhere]',
                  active ? 'text-ink font-semibold' : 'text-ink font-medium'
                )}
                title={session.title}
              >
                {stripDatePrefix(session.title)}
              </span>

              {hasChildren && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleChildren();
                  }}
                  aria-expanded={childrenOpen}
                  aria-controls={`subagents-${session.catalogId}`}
                  className={cn(
                    'shrink-0 inline-flex items-center gap-1 h-[18px] px-1.5 rounded-[3px] border text-[10px] transition-colors',
                    childrenOpen
                      ? 'border-accent/40 bg-accent/10 text-accent-ink'
                      : 'border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong'
                  )}
                  title={`${childrenOpen ? '收起' : '展开'} ${session.childrenCount} 个子对话`}
                >
                  <CornerDownRight size={8} />
                  <span>子对话</span>
                  <span className="tnum">{session.childrenCount}</span>
                  <ChevronDown
                    size={8}
                    className={cn('transition-transform', childrenOpen && 'rotate-180')}
                  />
                </button>
              )}
              {isForkGroup && (
                <span
                  className="shrink-0 inline-flex items-center gap-[2px] h-[16px] px-1 rounded-[3px] border border-line bg-surface text-[9.5px] text-ink-faint"
                  title={`该对话另有 ${session.lineageSize - 1} 个分叉副本`}
                >
                  <CopyMinus size={8} />
                  {session.lineageSize}
                </span>
              )}
              {session.sideQuestion && (
                <span className="shrink-0 h-[16px] px-1 rounded-[3px] border border-warn/30 bg-warn-soft text-[9.5px] text-warn inline-flex items-center">
                  旁问
                </span>
              )}
              {!session.exists && (
                <span className="shrink-0 h-[16px] px-1 rounded-[3px] border border-danger/30 bg-danger-soft text-[9.5px] text-danger inline-flex items-center gap-0.5">
                  <AlertTriangle size={8} />
                  缺失
                </span>
              )}
            </div>

            <div className="mt-[3px] flex items-center gap-2 text-[10px] text-ink-faint mono-xs min-w-0 whitespace-nowrap overflow-hidden">
              <span className="uppercase tracking-[0.08em] text-ink-muted">{meta.label}</span>
              <span className="text-line-strong">·</span>
              <span className="tnum">{session.records} 步</span>
              <span className="text-line-strong">·</span>
              <span className="tnum">{formatBytes(session.bytes)}</span>
              <span className="text-line-strong">·</span>
              <span
                className={cn('tnum', recorded ? 'text-ink-muted' : 'text-ink-faint')}
                title={
                  recorded
                    ? `真实用量：输入 ${session.inputTokens.toLocaleString()} / 输出 ${session.outputTokens.toLocaleString()} / 思考 ${session.thoughtsTokens.toLocaleString()}`
                    : '按内容体积估算，实际计费通常更高'
                }
              >
                {recorded ? '' : '≈ '}
                {formatTokens(session.tokens)} t
              </span>
              {session.sideQuestion && (
                <>
                  <span className="text-line-strong">·</span>
                  <span className="text-warn normal-case truncate">旁问：{session.sideQuestion}</span>
                </>
              )}
              {session.filePath && (
                <>
                  <span className="text-line-strong">·</span>
                  <CopyPathButton path={session.filePath} />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="w-[84px] flex flex-col items-end justify-between gap-1 shrink-0">
        <time
          className="text-[10.5px] text-ink-faint mono-xs whitespace-nowrap"
          title={`${timeLabel} · ${formatDateTime(displayTime)}`}
        >
          {formatRelative(displayTime)}
        </time>
        <RowActions session={session} onChanged={onChanged} />
      </div>
      </div>

      {hasChildren && childrenOpen && (
        <SubagentPanel parent={session} onClose={onToggleChildren} />
      )}
    </>
  );
}

function SkeletonRow() {
  return (
    <div className="grid grid-cols-[14px_minmax(0,1fr)_84px] gap-2.5 px-3.5 py-3 border-b border-line">
      <span className="mt-1 w-[13px] h-[13px] rounded-[3px] border border-line" />
      <div>
        <div className="h-3 w-[46%] rounded bg-surface-sunken animate-pulse" />
        <div className="mt-2 h-2 w-[30%] rounded bg-surface-sunken animate-pulse" />
      </div>
      <div className="h-2 w-10 rounded bg-surface-sunken animate-pulse mt-1" />
    </div>
  );
}

export function SessionList({
  sessions,
  isLoading,
  onChanged,
  hasQuery,
  hasMore,
  loadingMore,
  sentinel,
  activeCatalogId,
}: {
  sessions: SessionItem[];
  isLoading: boolean;
  onChanged?: () => void;
  hasQuery: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  sentinel: React.RefObject<HTMLDivElement | null>;
  activeCatalogId: string | null;
}) {
  const {
    searchQuery,
    setSearchQuery,
    sortField,
    setSortField,
    sortOrder,
    toggleSortOrder,
  } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [expandedChildrenId, setExpandedChildrenId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <section className="flex-1 min-w-0 flex flex-col min-h-0 bg-surface">
      <div className="h-[46px] shrink-0 px-3.5 border-b border-line flex items-center gap-2">
        <div className="relative flex-1 min-w-[120px] max-w-[360px]">
          <Search
            size={12}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint pointer-events-none"
          />
          <input
            ref={inputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="筛选标题 / 别名 / UUID / 路径"
            aria-label="筛选会话"
            className="w-full h-7 pl-7 pr-12 rounded-md bg-surface border border-line text-[12px] text-ink placeholder:text-ink-faint hover:border-line-strong focus:border-accent transition-colors"
          />
          {searchQuery ? (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-ink-faint hover:text-ink"
              title="清空筛选"
              aria-label="清空筛选"
            >
              <X size={11} />
            </button>
          ) : (
            <kbd className="absolute right-2 top-1/2 -translate-y-1/2 h-[16px] px-1 rounded-[3px] border border-line bg-surface-sunken text-[9px] text-ink-faint mono-xs inline-flex items-center">
              /
            </kbd>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <select
            value={sortField}
            onChange={(e) => setSortField(e.target.value)}
            className="h-7 px-1.5 rounded-md bg-surface border border-line text-[11.5px] text-ink-soft hover:border-line-strong cursor-pointer"
            title="选择排序依据"
            aria-label="排序依据"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button
            onClick={toggleSortOrder}
            className="h-7 w-7 rounded-md border border-line bg-surface text-ink-muted hover:text-ink hover:border-line-strong inline-flex items-center justify-center"
            title={sortOrder === 'desc' ? '当前降序，点击切换升序' : '当前升序，点击切换降序'}
            aria-label="切换排序方向"
          >
            {sortOrder === 'desc' ? (
              <ArrowDownWideNarrow size={13} />
            ) : (
              <ArrowUpNarrowWide size={13} />
            )}
          </button>
        </div>
      </div>

      <div className="h-[25px] shrink-0 px-3.5 border-b border-line bg-surface-muted grid grid-cols-[14px_minmax(0,1fr)_84px] gap-2.5 items-center text-[9px] uppercase tracking-[0.12em] text-ink-faint">
        <span />
        <span className="pl-[2px]">会话 / 平台 / 用量</span>
        <span className="text-right">活跃</span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {isLoading && sessions.length === 0 && (
          <div>
            {Array.from({ length: 9 }).map((_, i) => (
              <SkeletonRow key={i} />
            ))}
          </div>
        )}

        {!isLoading && sessions.length === 0 && (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
            <span className="w-9 h-9 rounded-full border border-line bg-surface-muted inline-flex items-center justify-center text-ink-faint">
              {hasQuery ? <Search size={15} /> : <Inbox size={15} />}
            </span>
            <p className="mt-3 text-[12.5px] text-ink">
              {hasQuery ? '没有匹配的会话' : '当前平台还没有可展示的会话'}
            </p>
            <p className="mt-1 text-[11px] text-ink-faint">
              {hasQuery ? '试试更短的词，或在顶部检索全部会话' : '可以先在「扫描目录」里补充数据源'}
            </p>
            {hasQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="mt-3 h-7 px-2.5 rounded-md border border-line bg-surface text-[11.5px] text-ink-soft hover:bg-surface-muted"
              >
                清空筛选
              </button>
            )}
          </div>
        )}

        {sessions.map((s) => (
          <SessionRow
            key={s.catalogId}
            session={s}
            onChanged={onChanged}
            active={activeCatalogId === s.catalogId}
            childrenOpen={expandedChildrenId === s.catalogId}
            onToggleChildren={() =>
              setExpandedChildrenId((prev) => (prev === s.catalogId ? null : s.catalogId))
            }
          />
        ))}

        {hasMore && <div ref={sentinel} aria-hidden className="h-px w-full" />}
        {loadingMore && (
          <div className="py-3 flex items-center justify-center gap-1.5 text-[10.5px] text-ink-faint">
            <Loader2 size={11} className="animate-spin" />
            正在加载下一批会话
          </div>
        )}
        {!hasMore && sessions.length > 0 && (
          <div className="py-5 text-center text-[10px] text-ink-faint mono-xs">
            END · {formatCount(sessions.length)} 条已加载
          </div>
        )}
      </div>
    </section>
  );
}
