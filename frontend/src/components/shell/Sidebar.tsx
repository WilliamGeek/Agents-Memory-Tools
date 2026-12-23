'use client';

import React from 'react';
import { Layers, FolderCog, Search, CopyMinus, CornerDownRight } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { AgentFormatType } from '../../types/session';
import { platformMeta } from '../../lib/platform';
import { formatBytes, formatCount, formatTokens } from '../../lib/format';
import { cn } from '../../lib/cn';

const PLATFORMS: AgentFormatType[] = [
  'antigravity',
  'claude',
  'workbuddy',
  'trae',
  'doubao',
  'codex',
  'cursor',
  'copilot',
];

function NavRow({
  active,
  onClick,
  children,
  title,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'w-full h-[30px] px-2 rounded-[5px] flex items-center gap-2 text-[12px] text-left transition-colors',
        active
          ? 'bg-surface-sunken text-ink font-medium'
          : 'text-ink-muted hover:text-ink hover:bg-surface-sunken/70'
      )}
    >
      {children}
    </button>
  );
}

export function Sidebar({
  totalSessions,
  formatCounts,
  totalBytes,
  totalTokens,
  countsPending,
}: {
  totalSessions: number;
  formatCounts: Record<string, number>;
  totalBytes: number;
  totalTokens: number;
  countsPending: boolean;
}) {
  const {
    activeFilter,
    setActiveFilter,
    setIsGlobalSearchOpen,
    setIsRootsModalOpen,
    setIsBatchDrawerOpen,
    selectedCatalogIds,
    foldLineage,
    toggleFoldLineage,
  } = useStore();

  return (
    <aside className="w-[212px] shrink-0 h-full bg-surface-muted border-r border-line flex flex-col min-h-0">
      <nav className="px-2 pt-3 space-y-0.5" aria-label="平台筛选">
        <div className="kicker px-2 pb-1.5">工作区</div>
        <NavRow active={activeFilter === 'all'} onClick={() => setActiveFilter('all')} title="显示全部平台会话">
          <span className="w-[6px] h-[6px] rounded-[2px] bg-ink shrink-0" />
          <span className="flex-1 truncate">全部会话</span>
          <span className="mono-xs text-[10px] text-ink-faint tnum">
            {countsPending ? '—' : formatCount(totalSessions)}
          </span>
        </NavRow>

        {PLATFORMS.map((f) => {
          const count = formatCounts[f] || 0;
          if (count === 0) return null;
          const meta = platformMeta(f);
          return (
            <NavRow
              key={f}
              active={activeFilter === f}
              onClick={() => setActiveFilter(f)}
              title={`只看 ${meta.label} 会话`}
            >
              <span
                className="w-[6px] h-[6px] rounded-[2px] shrink-0"
                style={{ backgroundColor: meta.color }}
              />
              <span className="flex-1 truncate">{meta.label}</span>
              <span className="mono-xs text-[10px] text-ink-faint tnum">
                {countsPending ? '—' : formatCount(count)}
              </span>
            </NavRow>
          );
        })}
      </nav>

      <div className="mx-2 my-3 border-t border-line" />

      <nav className="px-2 space-y-0.5" aria-label="工具">
        <div className="kicker px-2 pb-1.5">工具</div>
        <NavRow onClick={() => setIsGlobalSearchOpen(true)} title="跨会话检索（Ctrl+Shift+F）">
          <Search size={12} className="text-ink-faint shrink-0" />
          <span className="flex-1 truncate">全局检索</span>
          <span className="mono-xs text-[9.5px] text-ink-faint">⌃⇧F</span>
        </NavRow>
        <NavRow onClick={() => setIsRootsModalOpen(true)} title="管理会话扫描根目录">
          <FolderCog size={12} className="text-ink-faint shrink-0" />
          <span className="flex-1 truncate">扫描目录</span>
        </NavRow>
        <NavRow onClick={() => setIsBatchDrawerOpen(true)} title="批量选择、迁移或删除">
          <Layers size={12} className="text-ink-faint shrink-0" />
          <span className="flex-1 truncate">批量管理</span>
          {selectedCatalogIds.length > 0 && (
            <span className="min-w-[16px] h-[16px] px-1 rounded-[3px] bg-ink text-surface text-[10px] font-semibold inline-flex items-center justify-center tnum">
              {selectedCatalogIds.length}
            </span>
          )}
        </NavRow>
        <button
          type="button"
          onClick={toggleFoldLineage}
          aria-pressed={foldLineage}
          title="折叠同一条对话的分叉快照（Antigravity 分叉 / 副本），只保留主副本"
          className={cn(
            'w-full h-[30px] px-2 rounded-[5px] flex items-center gap-2 text-[12px] text-left transition-colors',
            foldLineage
              ? 'bg-surface-sunken text-ink font-medium'
              : 'text-ink-muted hover:text-ink hover:bg-surface-sunken/70'
          )}
        >
          <CopyMinus size={12} className="text-ink-faint shrink-0" />
          <span className="flex-1 truncate">折叠同源分叉</span>
          <span
            className={cn(
              'w-6 h-3 rounded-full border relative transition-colors shrink-0',
              foldLineage ? 'bg-ink border-ink' : 'bg-surface border-line-strong'
            )}
            aria-hidden
          >
            <span
              className={cn(
                'absolute top-[1px] w-[8px] h-[8px] rounded-full transition-all',
                foldLineage ? 'left-[13px] bg-surface' : 'left-[2px] bg-ink-faint'
              )}
            />
          </span>
        </button>
      </nav>

      <div className="mt-auto p-2">
        <div className="rounded-md border border-line bg-surface px-2.5 py-2.5">
          <div className="flex items-center justify-between text-[10px] text-ink-faint">
            <span className="kicker">本地索引</span>
            <span className="inline-flex items-center gap-1 text-ok">
              <span className="w-1.5 h-1.5 rounded-full bg-ok" />
              正常
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-y-1.5 text-[10.5px] tnum">
            <span className="text-ink-muted">会话</span>
            <span className="text-right mono-xs text-ink">{countsPending ? '—' : formatCount(totalSessions)}</span>
            <span className="text-ink-muted">体积</span>
            <span className="text-right mono-xs text-ink">{formatBytes(totalBytes)}</span>
            <span className="text-ink-muted">Tokens</span>
            <span className="text-right mono-xs text-ink" title={totalTokens.toLocaleString()}>
              {formatTokens(totalTokens)}
            </span>
          </div>
          <div className="mt-2 pt-2 border-t border-line flex items-center gap-1 text-[10px] text-ink-faint">
            <CornerDownRight size={9} />
            仅本机 127.0.0.1
          </div>
        </div>
      </div>
    </aside>
  );
}
