'use client';

import React, { useEffect, useState } from 'react';
import { FolderCog, FolderPlus, Trash2, AlertCircle, CheckCircle2, Plus } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { api } from '../../api/client';
import { AppStatus } from '../../types/session';
import { toast } from 'sonner';
import { ModalShell } from '../ui/Overlay';
import { platformMeta } from '../../lib/platform';

const ADDABLE = [
  'antigravity',
  'claude',
  'workbuddy',
  'trae',
  'cursor',
  'copilot',
  'codex',
  'kimi',
];

export function RootsModal({ onRootsChanged }: { onRootsChanged?: () => void }) {
  const { isRootsModalOpen, setIsRootsModalOpen } = useStore();
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [format, setFormat] = useState('workbuddy');
  const [path, setPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => setIsRootsModalOpen(false);

  // 后端在扫描/索引进行中偶发 500，先重试一次再报错，避免弹窗停在「加载中」
  const load = async (retry = true) => {
    try {
      setStatus(await api.getStatus());
    } catch (e: any) {
      if (retry) {
        await new Promise((r) => setTimeout(r, 700));
        return load(false);
      }
      setError(e.message || '读取失败');
      toast.error(`读取目录失败：${e.message}`);
    }
  };

  useEffect(() => {
    if (!isRootsModalOpen) return;
    setError('');
    load();
  }, [isRootsModalOpen]);

  const add = async () => {
    const p = path.trim();
    if (!p) {
      toast.error('请填写要扫描的目录路径');
      return;
    }
    setBusy(true);
    try {
      await api.addRoot(format, p);
      toast.success('目录已登记');
      setPath('');
      load();
      onRootsChanged?.();
    } catch (e: any) {
      toast.error(`登记失败：${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number, p: string) => {
    if (!window.confirm(`确认移除该扫描目录？\n\n${p}\n\n仅从索引中移除，不会删除原始会话文件。`))
      return;
    try {
      await api.removeRoot(id);
      toast.success('已移除');
      load();
      onRootsChanged?.();
    } catch (e: any) {
      toast.error(`移除失败：${e.message}`);
    }
  };

  const roots = status?.roots || [];

  return (
    <ModalShell
      open={isRootsModalOpen}
      onClose={close}
      width="max-w-2xl"
      icon={<FolderCog size={15} />}
      title="扫描目录管理"
      subtitle={
        status
          ? `当前收录 ${status.totalSessions} 篇会话，导出目录：${status.exportDir || 'exports'}`
          : error || '加载中…'
      }
      footer={
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="h-8 px-2 rounded-md border border-line bg-surface text-[11.5px] text-ink-soft"
          >
            {ADDABLE.map((f) => (
              <option key={f} value={f}>
                {platformMeta(f).label}
              </option>
            ))}
          </select>
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder="例如 C:\\Users\\HP\\.workbuddy\\projects"
            className="flex-1 h-8 px-2.5 rounded-md border border-line bg-surface-muted text-[11.5px] text-ink placeholder:text-ink-faint focus:bg-surface focus:border-accent transition-colors mono-xs"
          />
          <button
            onClick={add}
            disabled={busy}
            className="h-8 px-3 rounded-md bg-ink text-surface text-[11.5px] font-medium inline-flex items-center gap-1.5 hover:bg-ink-soft disabled:opacity-60 transition-colors"
          >
            <Plus size={12} />
            登记目录
          </button>
        </div>
      }
    >
      <div className="p-3">
        {roots.length === 0 && (
          <div className="py-14 text-center text-[11.5px] text-ink-muted">
            <FolderPlus size={20} className="mx-auto text-ink-faint mb-2" />
            还没有登记任何扫描目录
          </div>
        )}

        {roots.length > 0 && (
          <div className="border border-line rounded-md overflow-hidden">
            <div className="h-6 px-2.5 border-b border-line bg-surface-muted flex items-center text-[9px] uppercase tracking-[0.12em] text-ink-faint">
              <span className="w-[92px] shrink-0">平台</span>
              <span className="flex-1">路径</span>
              <span className="w-[76px] text-right pr-6">状态</span>
            </div>
            {roots.map((r) => {
              const meta = platformMeta(r.format);
              const ok = r.lastScanStatus === 'ok';
              return (
                <div
                  key={`${r.format}-${r.path}`}
                  className="group px-2.5 py-2 border-b border-line last:border-b-0 hover:bg-surface-muted flex items-center gap-3"
                >
                  <div className="w-[92px] shrink-0 flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-[6px] h-[6px] rounded-[2px] shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-[11px] font-medium text-ink truncate">{meta.label}</span>
                  </div>
                  <p className="flex-1 text-[10.5px] text-ink-muted mono-xs truncate" title={r.path}>
                    {r.path}
                  </p>
                  <span
                    className={`w-[76px] shrink-0 inline-flex items-center justify-end gap-1 text-[10px] ${
                      ok ? 'text-ok' : 'text-warn'
                    }`}
                    title={r.lastError || ''}
                  >
                    {ok ? (
                      <CheckCircle2 size={9} />
                    ) : (
                      <AlertCircle size={9} />
                    )}
                    {ok ? '正常' : r.lastScanStatus || '未扫描'}
                  </span>
                  <button
                    onClick={() => remove(r.id, r.path)}
                    className="w-6 h-6 rounded-[4px] text-ink-faint hover:text-danger hover:bg-danger-soft transition-colors inline-flex items-center justify-center opacity-0 group-hover:opacity-100"
                    title="移除该目录"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
