'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  Copy,
  FolderOpen,
  GitBranch,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { api } from '../../api/client';
import { SessionChild, SessionItem } from '../../types/session';
import { formatBytes, formatDateTime, formatTokens, stripDatePrefix } from '../../lib/format';
import { platformMeta } from '../../lib/platform';
import { cn } from '../../lib/cn';
import { toast } from 'sonner';

/** 展开过的子对话留在本次页面会话里，收起后再次展开不必重新等几十秒。 */
const CHILD_CACHE = new Map<string, SessionChild[]>();

/**
 * 行内子对话面板：从列表行下方展开，而不是侧栏推入。
 * 数据按 `catalog_id` 现拉；分组规则与旧抽屉一致，按 `agentName` 归类。
 */
export function SubagentPanel({
  parent,
  onClose,
}: {
  parent: SessionItem;
  onClose: () => void;
}) {
  const { openSessionDetail, setActiveMigrateSession } = useStore();
  const [children, setChildren] = useState<SessionChild[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setCollapsedGroups(new Set());
    setCopiedPath(null);

    const cached = parent.children.length ? parent.children : CHILD_CACHE.get(parent.catalogId);
    if (cached) {
      setChildren(cached);
      setState('ready');
      return;
    }

    setChildren(null);
    setState('loading');
    api
      .getSessionChildren(parent.catalogId, { strict: true, timeoutMs: 60000 })
      .then((list) => {
        if (cancelled) return;
        CHILD_CACHE.set(parent.catalogId, list);
        setChildren(list);
        setState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setChildren([]);
        setState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [parent.catalogId, parent.children.length, reloadKey]);

  const list = children || [];
  const totalBytes = list.reduce((a, c) => a + (c.bytes || 0), 0);
  const totalRecords = list.reduce((a, c) => a + (c.records || 0), 0);

  const groups = useMemo(() => {
    const map = new Map<string, SessionChild[]>();
    for (const child of list) {
      const key = (child.agentName || '').trim() || '未命名子代理';
      const bucket = map.get(key);
      if (bucket) bucket.push(child);
      else map.set(key, [child]);
    }
    return [...map.entries()].sort(
      (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh-CN')
    );
  }, [list]);

  const allCollapsed = groups.length > 0 && collapsedGroups.size >= groups.length;
  const toggleGroup = (name: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
  const toggleAll = () => {
    setCollapsedGroups(allCollapsed ? new Set() : new Set(groups.map(([name]) => name)));
  };

  const copyPath = async (child: SessionChild) => {
    if (!child.filePath) return;
    try {
      await navigator.clipboard.writeText(child.filePath);
      setCopiedPath(child.catalogId);
      setTimeout(() => setCopiedPath(null), 1500);
    } catch {
      toast.error('复制失败，请手动选择文本');
    }
  };

  const retry = () => {
    CHILD_CACHE.delete(parent.catalogId);
    setReloadKey((v) => v + 1);
  };

  const openChild = (child: SessionChild) => {
    const id = child.catalogId;
    onClose();
    if (id) openSessionDetail(id);
  };

  const deleteChild = async (child: SessionChild) => {
    if (
      !window.confirm(
        `确定彻底删除该子对话？\n\n${child.title}\n${
          child.filePath ? `\n源文件：${child.filePath}\n` : ''
        }\n不会删除父会话。`
      )
    ) {
      return;
    }
    try {
      const res = await api.deleteSession({
        ...parent,
        catalogId: child.catalogId,
        sessionId: child.sessionId,
        title: child.title,
        startedAt: child.startedAt,
        format: child.format,
        records: child.records,
        bytes: child.bytes,
        tokens: child.tokens,
        filePath: child.filePath || '',
        children: [],
        childrenCount: 0,
        isChild: true,
        agentName: child.agentName,
        exists: true,
      });
      toast.success(
        res.is_shared_db
          ? '已从共享数据库中移除该子对话索引'
          : `已删除，释放 ${(res.freed_bytes / 1024).toFixed(1)} KB`
      );
      retry();
    } catch (err: any) {
      toast.error(`删除失败：${err.message}`);
    }
  };

  return (
    <div
      id={`subagents-${parent.catalogId}`}
      className="border-b border-line bg-surface-muted/55"
    >
      <div className="ml-[42px] mr-3.5 border-l-2 border-line-strong/70 pl-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch size={11} className="text-ink-faint shrink-0" />
          <span className="text-[11.5px] font-semibold text-ink shrink-0">子对话</span>
          {state === 'ready' ? (
            <span className="text-[9.5px] text-ink-faint tnum truncate">
              {list.length} 个 · {groups.length} 类 · {totalRecords} 步 ·{' '}
              {formatBytes(totalBytes)}
            </span>
          ) : (
            <span className="text-[9.5px] text-ink-faint">
              {state === 'loading' ? '正在读取…' : '暂不可用'}
            </span>
          )}

          <div className="ml-auto flex items-center gap-0.5 shrink-0">
            {state === 'ready' && groups.length > 0 && (
              <button
                type="button"
                onClick={toggleAll}
                className="h-6 px-1.5 rounded-[4px] text-[9.5px] text-ink-muted hover:text-ink hover:bg-surface-sunken transition-colors"
              >
                {allCollapsed ? '全部展开' : '全部收起'}
              </button>
            )}
            {state === 'error' && (
              <button
                type="button"
                onClick={retry}
                className="h-6 px-1.5 rounded-[4px] text-[9.5px] text-ink-muted hover:text-ink hover:bg-surface-sunken transition-colors inline-flex items-center gap-1"
              >
                <RefreshCw size={9} />
                重试
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-6 h-6 rounded-[4px] text-ink-faint hover:text-ink hover:bg-surface-sunken inline-flex items-center justify-center"
              title="收起子对话"
              aria-label="收起子对话"
            >
              <X size={12} />
            </button>
          </div>
        </div>

        {state === 'loading' && (
          <div className="mt-2 h-9 rounded-md border border-line bg-surface flex items-center justify-center gap-1.5 text-[10.5px] text-ink-faint">
            <Loader2 size={11} className="animate-spin" />
            逐条读取子对话用量，可能要几十秒
          </div>
        )}

        {state === 'error' && (
          <div className="mt-2 py-3 text-center text-[10.5px] text-ink-muted">
            子对话列表暂不可用；不影响父会话查看。
          </div>
        )}

        {state === 'ready' && list.length === 0 && (
          <div className="mt-2 py-3 text-center text-[10.5px] text-ink-muted">
            该会话没有派生出的子对话记录。
          </div>
        )}

        {state === 'ready' && list.length > 0 && (
          <div className="mt-2 space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
            {groups.map(([name, items]) => {
              const open = !collapsedGroups.has(name);
              const groupRecords = items.reduce((a, c) => a + (c.records || 0), 0);
              const groupBytes = items.reduce((a, c) => a + (c.bytes || 0), 0);
              return (
                <div
                  key={name}
                  className="border border-line rounded-md overflow-hidden bg-surface"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(name)}
                    className="w-full h-7 px-2 bg-surface-muted flex items-center gap-1.5 text-left hover:bg-surface-sunken transition-colors"
                    title={open ? `收起「${name}」` : `展开「${name}」`}
                  >
                    <ChevronDown
                      size={9}
                      className={cn(
                        'text-ink-faint transition-transform shrink-0',
                        !open && '-rotate-90'
                      )}
                    />
                    <span className="text-[10px] font-semibold text-ink truncate">{name}</span>
                    <span className="text-[9px] text-ink-faint tnum shrink-0">
                      {items.length} 个 · {groupRecords} 步 · {formatBytes(groupBytes)}
                    </span>
                    <span className="ml-auto text-[8.5px] uppercase tracking-[0.1em] text-ink-faint shrink-0">
                      {open ? '收起' : '展开'}
                    </span>
                  </button>

                  {open &&
                    items.map((child, i) => {
                      const cMeta = platformMeta(child.format || parent.format);
                      return (
                        <div
                          key={child.catalogId || i}
                          role="button"
                          tabIndex={0}
                          onClick={() => openChild(child)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openChild(child);
                            }
                          }}
                          className="group flex items-center gap-3 overflow-hidden px-2.5 py-1.5 border-t border-line first:border-t-0 hover:bg-surface-muted transition-colors cursor-pointer focus:outline-none focus-visible:bg-surface-sunken"
                          title="点击查看子对话详情"
                        >
                          <div className="min-w-0 flex flex-1 items-center gap-1.5 whitespace-nowrap overflow-hidden">
                            <span
                              className="w-[5px] h-[5px] rounded-[2px] shrink-0"
                              style={{ backgroundColor: cMeta.color }}
                            />
                            <span className="text-[8.5px] uppercase tracking-[0.08em] text-ink-muted shrink-0">
                              {cMeta.label}
                            </span>
                            <span className="text-[9px] text-ink-faint mono-xs shrink-0">
                              {formatDateTime(child.startedAt)}
                            </span>
                            <span
                              className="text-[11.5px] text-ink truncate min-w-0"
                              title={child.title}
                            >
                              {stripDatePrefix(child.title)}
                            </span>
                            <span className="text-[9px] text-ink-faint tnum shrink-0">
                              {child.records} 步 · {formatBytes(child.bytes)} ·{' '}
                              {formatTokens(child.tokens)} t
                            </span>
                            {child.filePath && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyPath(child);
                                }}
                                className={cn(
                                  'shrink-0 inline-flex items-center justify-center transition-colors',
                                  copiedPath === child.catalogId
                                    ? 'text-ok'
                                    : 'text-ink-faint hover:text-ink'
                                )}
                                title={`复制绝对路径：${child.filePath}`}
                                aria-label="复制绝对路径"
                              >
                                {copiedPath === child.catalogId ? (
                                  <Check size={9} />
                                ) : (
                                  <Copy size={9} />
                                )}
                              </button>
                            )}
                          </div>

                          <div className="w-[84px] shrink-0 flex items-center justify-end">
                            <div className="h-6 px-0.5 rounded-md border border-line bg-surface flex items-center gap-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!child.filePath) {
                                    toast.error('该子对话没有可定位的源文件');
                                    return;
                                  }
                                  api
                                    .openFolder(child.filePath)
                                    .then(() => toast.success('已在资源管理器中定位'))
                                    .catch((err) =>
                                      toast.error(`打开目录失败：${err.message}`)
                                    );
                                }}
                                className="w-5 h-5 rounded-[4px] text-ink-faint hover:text-ink hover:bg-surface-sunken inline-flex items-center justify-center"
                                title="在资源管理器中定位源文件"
                                aria-label="定位文件"
                              >
                                <FolderOpen size={11} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveMigrateSession({
                                    ...parent,
                                    catalogId: child.catalogId,
                                    sessionId: child.sessionId,
                                    title: child.title,
                                    bytes: child.bytes,
                                    tokens: child.tokens,
                                    records: child.records,
                                    filePath: child.filePath || '',
                                    children: [],
                                    childrenCount: 0,
                                  });
                                }}
                                className="w-5 h-5 rounded-[4px] text-ink-faint hover:text-ink hover:bg-surface-sunken inline-flex items-center justify-center"
                                title="迁移这个子对话"
                                aria-label="迁移子对话"
                              >
                                <ArrowRightLeft size={11} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteChild(child);
                                }}
                                className="w-5 h-5 rounded-[4px] text-ink-faint hover:text-danger hover:bg-danger-soft inline-flex items-center justify-center"
                                title="删除这个子对话"
                                aria-label="删除子对话"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
