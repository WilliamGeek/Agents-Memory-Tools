'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import useSWRInfinite from 'swr/infinite';
import { Loader2 } from 'lucide-react';
import { TopBar } from '../components/shell/TopBar';
import { Sidebar } from '../components/shell/Sidebar';
import { SessionList } from '../components/sessions/SessionList';
import { DetailPane } from '../components/detail/DetailPane';
import { GlobalSearchModal } from '../components/search/GlobalSearchModal';
import { RootsModal } from '../components/modals/RootsModal';
import { MigrateModal } from '../components/modals/MigrateModal';
import { BatchManagementDrawer } from '../components/batch/BatchManagementDrawer';
import { api } from '../api/client';
import { useStore } from '../store/useStore';
import { formatBytes, formatCount, formatTokens } from '../lib/format';
import { SessionListResponse, SessionItem } from '../types/session';

const PAGE_SIZE = 60;
const SEARCH_DEBOUNCE_MS = 220;
const LIST_REFRESH_MS = 15_000;
const STATUS_REFRESH_MS = 30_000;

type ListKey = {
  page: number;
  q: string;
  format: string;
  sortBy: string;
  order: 'asc' | 'desc';
  fold: boolean;
  limit: number;
  dataVersion: number;
};

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const fetchPage = (key: ListKey): Promise<SessionListResponse> =>
  api.getSessions({
    q: key.q,
    format: key.format,
    sortBy: key.sortBy,
    order: key.order,
    limit: key.limit,
    offset: key.page * key.limit,
    fields: 'lite',
    fold: key.fold,
  });

function MetricCell({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="px-3 flex flex-col justify-center min-w-[72px]" title={title}>
      <span className="text-[9px] uppercase tracking-[0.12em] text-ink-faint">{label}</span>
      <span className="mt-0.5 text-[11.5px] text-ink mono-xs tnum leading-none whitespace-nowrap">{value}</span>
    </div>
  );
}

export default function WorkspacePage() {
  const {
    activeFilter,
    searchQuery,
    sortField,
    sortOrder,
    isScanning,
    foldLineage,
    dataVersion,
    activeDetailCatalogId,
    detailExpanded,
  } = useStore();

  const query = useDebounced(searchQuery.trim(), SEARCH_DEBOUNCE_MS);

  const getKey = useCallback(
    (pageIndex: number, prev: SessionListResponse | null): ListKey | null => {
      if (prev && !prev.hasMore) return null;
      return {
        page: pageIndex,
        q: query,
        format: activeFilter,
        sortBy: sortField,
        order: sortOrder,
        fold: foldLineage,
        limit: PAGE_SIZE,
        dataVersion,
      };
    },
    [query, activeFilter, sortField, sortOrder, foldLineage, dataVersion]
  );

  const {
    data: pages,
    size,
    setSize,
    isValidating,
    mutate,
    error: listError,
  } = useSWRInfinite<SessionListResponse>(getKey, fetchPage, {
    initialSize: 1,
    revalidateFirstPage: false,
    revalidateAll: false,
    revalidateOnFocus: true,
    refreshInterval: LIST_REFRESH_MS,
    parallel: false,
    dedupingInterval: 2000,
    keepPreviousData: true,
    shouldRetryOnError: true,
    errorRetryInterval: 3000,
    errorRetryCount: 3,
  });

  const { data: status, mutate: mutateStatus, error: statusError } = useSWR(
    '/api/status',
    () => api.getStatus(),
    {
      revalidateOnFocus: true,
      refreshInterval: STATUS_REFRESH_MS,
      shouldRetryOnError: true,
      errorRetryInterval: 3000,
      errorRetryCount: 3,
    }
  );

  /** 侧栏“本地索引”要的是全库口径，不能被当前筛选/搜索缩小 */
  const { data: globalPage, mutate: mutateGlobal } = useSWR(
    ['/api/sessions', 'global-stats', dataVersion],
    () => api.getSessions({ limit: 1, offset: 0, fields: 'lite' }),
    { refreshInterval: 30_000, revalidateOnFocus: true, dedupingInterval: 3000 }
  );

  const refreshAll = useCallback(() => {
    void mutate();
    void mutateStatus();
    void mutateGlobal();
    window.setTimeout(() => {
      void mutate();
      void mutateStatus();
      void mutateGlobal();
    }, 4000);
  }, [mutate, mutateStatus, mutateGlobal]);

  const pageList = pages || [];
  const sessions = useMemo<SessionItem[]>(
    () => pageList.flatMap((p) => p.sessions || []),
    [pageList]
  );

  const serverTotal = pageList.length > 0 ? pageList[0].total : 0;
  const serverStats = pageList.length > 0 ? pageList[0].stats : undefined;
  const lastPage = pageList.length > 0 ? pageList[pageList.length - 1] : null;
  const hasMore = Boolean(lastPage?.hasMore);
  const lastPageEmpty = Boolean(lastPage && (lastPage.sessions || []).length === 0);
  const isLoadingMore = isValidating && sessions.length > 0;
  const isFirstLoading = !pages && isValidating;
  const listFailed = Boolean(listError) && sessions.length === 0;
  const listErrorText = listError instanceof Error ? listError.message : '无法连接到本地服务';

  const locallyFoldedOut = useMemo(() => {
    const hiddenChildren = sessions.filter((s) => s.isChild).length;
    const hiddenLineage = foldLineage
      ? sessions.filter((s) => s.lineageSize > 1 && s.isLineageBranch).length
      : 0;
    return hiddenChildren + hiddenLineage;
  }, [sessions, foldLineage]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    let list = sessions.filter((s) => !s.isChild);
    if (foldLineage) list = list.filter((s) => !(s.lineageSize > 1 && s.isLineageBranch));
    if (!q) return list;
    return list.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.titleAliases.some((a) => a.toLowerCase().includes(q)) ||
        s.sessionId.toLowerCase().includes(q) ||
        s.format.toLowerCase().includes(q) ||
        s.filePath.toLowerCase().includes(q)
    );
  }, [sessions, query, foldLineage]);

  const stats = useMemo(() => {
    if (!query && serverStats) {
      return { bytes: serverStats.bytes || 0, tokens: serverStats.tokens || 0 };
    }
    let bytes = 0;
    let tokens = 0;
    for (const s of filtered) {
      bytes += s.bytes || 0;
      tokens += s.tokens || 0;
    }
    return { bytes, tokens };
  }, [filtered, query, serverStats]);

  const sentinelRef = useRef<HTMLDivElement>(null);

  const loadMore = useCallback(() => {
    if (!hasMore || isValidating || lastPageEmpty) return;
    void setSize(size + 1);
  }, [hasMore, isValidating, lastPageEmpty, setSize, size]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  useEffect(() => {
    if (!hasMore || isValidating || lastPageEmpty) return;
    const el = sentinelRef.current;
    if (!el) return;
    if (el.getBoundingClientRect().top < window.innerHeight + 240) loadMore();
  }, [hasMore, isValidating, lastPageEmpty, loadMore, sessions.length]);

  const totalSessions = status?.totalSessions || globalPage?.total || serverTotal || sessions.length;
  const globalBytes = globalPage?.stats?.bytes || 0;
  const globalTokens = globalPage?.stats?.tokens || 0;
  const matchCount = query
    ? filtered.length
    : serverStats?.topLevelTotal ?? Math.max(0, (serverTotal || sessions.length) - locallyFoldedOut);
  const activeSession = useMemo(
    () => sessions.find((s) => s.catalogId === activeDetailCatalogId) || null,
    [sessions, activeDetailCatalogId]
  );

  return (
    <div className="h-screen w-full flex flex-col bg-canvas overflow-hidden">
      <TopBar onRefresh={refreshAll} />

      <div className="flex-1 flex min-h-0">
        <Sidebar
          totalSessions={totalSessions}
          formatCounts={status?.formatCounts || {}}
          totalBytes={globalBytes || stats.bytes}
          totalTokens={globalTokens || stats.tokens}
          countsPending={Boolean(statusError) && totalSessions === 0}
        />

        {!detailExpanded && (
          <main className="flex-1 min-w-0 flex flex-col min-h-0 bg-surface">
            <header className="shrink-0 h-[64px] px-4 border-b border-line bg-surface flex items-center gap-4">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <h1 className="text-[22px] leading-none font-semibold tight text-ink">会话</h1>
                  <span className="text-[9px] uppercase tracking-[0.14em] text-ink-faint mono-xs">
                    Console
                  </span>
                </div>
                <p className="mt-1.5 text-[10.5px] text-ink-faint truncate">
                  跨智能体会话记忆 · 本地只读索引 · 127.0.0.1
                </p>
              </div>

              <div className="ml-auto hidden md:flex items-stretch h-9 rounded-md border border-line bg-surface-muted divide-x divide-line">
                <MetricCell label="收录" value={formatCount(totalSessions)} />
                <MetricCell
                  label="匹配"
                  value={formatCount(matchCount)}
                  title={query ? `筛选「${query}」命中的会话` : '当前平台与折叠条件下的顶层会话'}
                />
                <MetricCell label="体积" value={formatBytes(stats.bytes)} />
                <MetricCell
                  label="Tokens"
                  value={formatTokens(stats.tokens)}
                  title={`${stats.tokens.toLocaleString()} tokens`}
                />
              </div>
            </header>

            {isScanning && (
              <div className="shrink-0 h-8 px-4 border-b border-line bg-accent-soft flex items-center gap-2 text-[11px] text-accent-ink">
                <Loader2 size={11} className="animate-spin" />
                正在全量扫描会话目录，期间列表浏览可能较慢，请稍候…
              </div>
            )}

            {statusError && !listFailed && (
              <div className="shrink-0 h-8 px-4 border-b border-line bg-surface-muted flex items-center gap-2 text-[11px] text-ink-muted">
                <Loader2 size={11} className="animate-spin" />
                统计信息加载失败，正在自动重试；会话列表不受影响。
              </div>
            )}

            {listFailed ? (
              <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                <p className="text-[13px] text-ink">会话列表加载失败</p>
                <p className="mt-1.5 text-[11.5px] text-ink-muted max-w-md leading-relaxed">
                  {listErrorText}
                </p>
                <button
                  onClick={refreshAll}
                  className="mt-4 h-7 px-3 rounded-md border border-line bg-surface text-[11.5px] text-ink-soft hover:bg-surface-muted"
                >
                  重新加载
                </button>
              </div>
            ) : (
              <SessionList
                sessions={filtered}
                isLoading={isFirstLoading && sessions.length === 0}
                onChanged={refreshAll}
                hasQuery={Boolean(query)}
                hasMore={hasMore}
                loadingMore={isLoadingMore}
                sentinel={sentinelRef}
                activeCatalogId={activeDetailCatalogId}
              />
            )}
          </main>
        )}

        <DetailPane session={activeSession} />
      </div>

      <GlobalSearchModal />
      <RootsModal onRootsChanged={refreshAll} />
      <MigrateModal />
      <BatchManagementDrawer sessions={filtered} onBatchActionFinished={refreshAll} />
    </div>
  );
}
