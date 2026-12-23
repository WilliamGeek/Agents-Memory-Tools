'use client';

import React from 'react';
import { RefreshCw, Search, FolderCog, Layers, Sun, Moon, Command } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { api } from '../../api/client';
import { Button } from '../ui/Button';
import { toast } from 'sonner';

/** 品牌标记：4 个记忆槽位的极简阵列，纯黑白，不依赖第三方图标包 */
function Mark() {
  return (
    <span className="w-[26px] h-[26px] rounded-[5px] bg-ink text-surface inline-flex items-center justify-center shrink-0">
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
        <rect x="0.5" y="0.5" width="5" height="5" rx="1" fill="currentColor" opacity="0.95" />
        <rect x="8.5" y="0.5" width="5" height="5" rx="1" fill="currentColor" opacity="0.55" />
        <rect x="0.5" y="8.5" width="5" height="5" rx="1" fill="currentColor" opacity="0.55" />
        <rect x="8.5" y="8.5" width="5" height="5" rx="1" fill="currentColor" opacity="0.95" />
      </svg>
    </span>
  );
}

export function TopBar({ onRefresh }: { onRefresh?: () => void }) {
  const {
    setIsGlobalSearchOpen,
    setIsRootsModalOpen,
    setIsBatchDrawerOpen,
    selectedCatalogIds,
    isScanning,
    setIsScanning,
  } = useStore();

  const [theme, setTheme] = React.useState<'light' | 'dark'>('light');
  React.useEffect(() => {
    const current = (document.documentElement.dataset.theme as 'light' | 'dark') || 'light';
    setTheme(current);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('amt-theme', next);
    } catch {
      /* 隐私模式下忽略 */
    }
  };

  const handleRefresh = async () => {
    if (isScanning) return;
    setIsScanning(true);
    try {
      const res = await api.refreshCatalog();
      toast.success(`扫描完成：发现 ${res.files_seen ?? 0} 个文件，更新 ${res.scanned ?? 0} 个`);
      onRefresh?.();
    } catch (e: any) {
      toast.error(`刷新失败：${e.message}`);
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <header className="app-drag h-[52px] shrink-0 bg-surface border-b border-line flex items-center gap-3 pl-4 pr-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Mark />
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="text-[13px] font-semibold tracking-[-0.01em] text-ink whitespace-nowrap">
            Agents Memory
          </span>
          <span className="hidden md:inline text-[11px] text-ink-faint whitespace-nowrap">
            / 会话记忆控制台
          </span>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          onClick={() => setIsGlobalSearchOpen(true)}
          className="h-8 pl-2.5 pr-2 rounded-md border border-line bg-surface text-ink-muted hover:text-ink hover:bg-surface-muted inline-flex items-center gap-2 transition-colors"
          title="跨会话检索标题与消息内容（Ctrl+Shift+F）"
        >
          <Search size={13} />
          <span className="hidden lg:inline text-[11.5px]">检索全部会话</span>
          <kbd className="hidden lg:inline-flex items-center gap-0.5 px-1 h-[18px] rounded border border-line bg-surface-sunken text-[9.5px] text-ink-faint mono-xs">
            Ctrl ⇧ F
          </kbd>
        </button>

        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsRootsModalOpen(true)}
          title="管理会话扫描根目录"
          aria-label="扫描目录"
        >
          <FolderCog size={14} />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsBatchDrawerOpen(true)}
          className="gap-1"
          title="批量选择、迁移或删除会话"
        >
          <Layers size={13} />
          <span className="hidden xl:inline">批量</span>
          {selectedCatalogIds.length > 0 && (
            <span className="min-w-[16px] h-[16px] px-1 rounded-[3px] bg-ink text-surface text-[10px] font-semibold inline-flex items-center justify-center tnum">
              {selectedCatalogIds.length}
            </span>
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          title={theme === 'light' ? '切换到暗色主题' : '切换到浅色主题'}
          aria-label="切换主题"
        >
          {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
        </Button>

        <span className="w-px h-5 bg-line mx-0.5" aria-hidden />

        <Button
          variant="primary"
          size="sm"
          onClick={handleRefresh}
          disabled={isScanning}
          className="gap-1.5"
          title="重新扫描并刷新全平台会话数据"
        >
          <RefreshCw size={12} className={isScanning ? 'animate-spin' : ''} />
          {isScanning ? '扫描中' : '刷新数据'}
        </Button>
      </div>
    </header>
  );
}
