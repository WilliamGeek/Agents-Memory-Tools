"""豆包聊天明文 IndexedDB（Chromium LevelDB）解析服务。

为什么单独一层
--------------
1. 豆包当前聊天内容写在 ``User Data\\<profile>\\IndexedDB\\chrome_doubao-chat_0.indexeddb.leveldb``，
   不在加密的 ``sdk_storage\\im.db`` 里（实测见 handoff §7.7）；
2. LevelDB + 自定义序列化 + Snappy 的解析较重，必须按文件签名缓存，才能在
   聊天过程中"热更新"而不是每次请求都全量重扫；
3. web_app 只消费本模块返回的结构化结果，不直接碰二进制细节。

数据格式
--------
``[varint 字段名长度][字段名][类型字节][值]``，类型：
``0x22`` UTF-8、``0x63`` UTF-16LE、``0x49`` 整数、``0x4e`` 8 字节 double、
``0x41`` 数组、``0x6f`` 对象、``0x46/0x54`` 布尔、``0x5f`` null。

角色判定
--------
``mainTaskDataMap`` 保存的是"当前任务态"：第一个文本块是用户请求，其余文本块
属于助手本轮回复。因此用「首条=user、其余合并=assistant」的稳定启发式，
避免任务态里重复的 ``message_from`` 造成角色错配。
"""
from __future__ import annotations

import json
import os
import re
import struct
import threading
import time
from pathlib import Path
from typing import Any

try:
    import runtime_paths
except Exception:  # pragma: no cover - 允许服务模块脱离主程序单测
    runtime_paths = None  # type: ignore[assignment]

LEVELDB_GLOB = "*/IndexedDB/chrome_doubao-chat_0.indexeddb.leveldb"
TITLE_CACHE_PATH = (
    runtime_paths.CACHE_DIR / "doubao_titles.json" if runtime_paths is not None else None
)


def read_varint(buf: bytes, pos: int) -> tuple[int, int]:
    val = 0
    shift = 0
    n = len(buf)
    while pos < n:
        b = buf[pos]
        pos += 1
        val |= (b & 0x7F) << shift
        if not (b & 0x80):
            return val, pos
        shift += 7
    return val, pos


def snappy_decompress(data: bytes) -> bytes:
    """纯 Python Snappy 解压（Chromium LevelDB 数据块）。"""
    pos = 0
    n = len(data)
    ulen, pos = read_varint(data, pos)
    if ulen > 16 * 1024 * 1024 or pos >= n:
        raise ValueError("invalid snappy stream")
    out = bytearray()
    while pos < n:
        tag = data[pos]
        pos += 1
        kind = tag & 0x03
        if kind == 0:
            length = (tag >> 2) + 1
            if length > 60:
                extra = length - 60
                if pos + extra > n:
                    raise ValueError("snappy literal oob")
                length = int.from_bytes(data[pos:pos + extra], "little") + 1
                pos += extra
            if pos + length > n:
                raise ValueError("snappy literal oob")
            out.extend(data[pos:pos + length])
            pos += length
        else:
            if kind == 1:
                if pos >= n:
                    raise ValueError("snappy copy1 oob")
                length = ((tag >> 2) & 0x07) + 4
                offset = ((tag & 0xE0) << 3) | data[pos]
                pos += 1
            elif kind == 2:
                if pos + 2 > n:
                    raise ValueError("snappy copy2 oob")
                length = (tag >> 2) + 1
                offset = int.from_bytes(data[pos:pos + 2], "little")
                pos += 2
            else:
                if pos + 4 > n:
                    raise ValueError("snappy copy4 oob")
                length = (tag >> 2) + 1
                offset = int.from_bytes(data[pos:pos + 4], "little")
                pos += 4
            if offset == 0 or offset > len(out):
                raise ValueError("snappy bad offset")
            for _ in range(length):
                out.append(out[-offset])
    if len(out) != ulen:
        raise ValueError("snappy length mismatch")
    return bytes(out)


def leveldb_dirs(user_data_root: Path) -> list[Path]:
    """返回所有 profile 下的豆包聊天 LevelDB 目录。"""
    if not user_data_root.exists():
        return []
    return sorted(p for p in user_data_root.glob(LEVELDB_GLOB) if p.is_dir())


def _iter_values(idb_dir: Path) -> list[bytes]:
    """读取 .ldb + .log 并尝试 Snappy 解压值。"""
    blobs: list[bytes] = []
    if not idb_dir.exists():
        return blobs

    def _try_dec(val: bytes) -> bytes:
        for off in range(min(12, len(val))):
            try:
                return snappy_decompress(val[off:])
            except Exception:
                pass
        return val

    for ldb_file in sorted(idb_dir.glob("*.ldb")):
        try:
            raw = ldb_file.read_bytes()
            if len(raw) < 48 or raw[-8:] != b"\x57\xfb\x80\x8b\x24\x75\x47\xdb":
                continue
            footer = raw[-48:]
            p = 0
            _, p = read_varint(footer, p)
            _, p = read_varint(footer, p)
            idx_off, p = read_varint(footer, p)
            idx_size, p = read_varint(footer, p)

            def _read_blk(off: int, size: int) -> bytes:
                blk = raw[off:off + size]
                return snappy_decompress(blk) if raw[off + size] == 1 else blk

            def _iter_kv(blk: bytes):
                num_restarts = struct.unpack_from("<I", blk, len(blk) - 4)[0]
                data_end = len(blk) - 4 - num_restarts * 4
                q = 0
                while q < data_end:
                    _, q = read_varint(blk, q)
                    un, q = read_varint(blk, q)
                    vl, q = read_varint(blk, q)
                    q += un
                    yield blk[q:q + vl]
                    q += vl

            idx_blk = _read_blk(idx_off, idx_size)
            for h in _iter_kv(idx_blk):
                hp = 0
                boff, hp = read_varint(h, hp)
                bsize, hp = read_varint(h, hp)
                for v in _iter_kv(_read_blk(boff, bsize)):
                    blobs.append(_try_dec(v))
        except Exception:
            continue

    for log_file in sorted(idb_dir.glob("*.log")):
        try:
            raw = log_file.read_bytes()
            pos = 0
            block_size = 32768
            buf = bytearray()
            recs: list[bytes] = []
            while pos + 7 <= len(raw):
                in_b = pos % block_size
                if block_size - in_b < 7:
                    pos += block_size - in_b
                    continue
                _, length, rtype = struct.unpack_from("<IHB", raw, pos)
                pos += 7
                if pos + length > len(raw) or rtype == 0:
                    break
                chunk = raw[pos:pos + length]
                pos += length
                if rtype == 1:
                    recs.append(chunk)
                elif rtype == 2:
                    buf = bytearray(chunk)
                elif rtype in (3, 4):
                    buf.extend(chunk)
                    if rtype == 4:
                        recs.append(bytes(buf))
                        buf = bytearray()
            for rec in recs:
                if len(rec) < 12:
                    continue
                p = 12
                while p < len(rec):
                    vt = rec[p]
                    p += 1
                    kl, p = read_varint(rec, p)
                    p += kl
                    if vt == 1:
                        vl, p = read_varint(rec, p)
                        blobs.append(_try_dec(rec[p:p + vl]))
                        p += vl
        except Exception:
            continue
    return blobs


_CONV_RE = re.compile(rb'\x0fconversation_id".([0-9]{10,25})', re.S)
_TEXT_RE = re.compile(rb"\x04text([\x22\x63])")


def _decode_text(buf: bytes, pos: int, tag: int) -> str:
    ln, q = read_varint(buf, pos)
    if ln <= 0 or ln > 65536 or q + ln > len(buf):
        return ""
    raw = buf[q:q + ln]
    return raw.decode("utf-16-le" if tag == 0x63 else "utf-8", errors="ignore").strip()


def _seconds(value: Any) -> int:
    """把豆包时间字段统一成秒；兼容秒、毫秒和浮点。"""
    try:
        v = float(value)
    except (TypeError, ValueError):
        return 0
    if v > 10**12:
        v /= 1000
    return int(v) if v > 0 else 0


def _meta_time(window: bytes, field: bytes) -> int:
    """解析 ``"update_time"\\n179...`` 这类 list 元数据字段。

    字段名后不是 JSON 冒号，而是一个类型字节，通常为换行；`[^0-9]`
    比 `.` 更稳，避免换行导致整段时间为 0。
    """
    m = re.search(re.escape(field) + rb'"[^0-9]([0-9]{10,13})', window)
    return _seconds(m.group(1).decode("ascii", "ignore")) if m else 0


def _parse_task_meta(values: list[bytes]) -> tuple[dict[str, dict[str, int]], str]:
    """从 mainTaskDataMap 提取每个会话的创建/最后活动时间。

    任务态 blob 中 create_time_ms、query_send_timestamp、start_time_s 是
    8 字节 little-endian double。最后一个任务态 cid 视为当前打开会话。
    """
    out: dict[str, dict[str, int]] = {}
    active_cid = ""
    for blob in values:
        if b"mainTaskDataMap" not in blob:
            continue
        m = _CONV_RE.search(blob)
        if not m:
            continue
        cid = m.group(1).decode("ascii", "ignore")
        active_cid = cid
        nums: list[float] = []
        for field in (
            b"create_time_ms",
            b"query_send_timestamp",
            b"req_create_time_sec",
            b"start_time_s",
        ):
            for fm in re.finditer(re.escape(field) + rb"N([\x00-\xff]{8})", blob):
                try:
                    nums.append(struct.unpack("<d", fm.group(1))[0])
                except struct.error:
                    continue
        if not nums:
            continue
        created = _seconds(min(nums))
        last = _seconds(max(nums))
        prev = out.get(cid) or {}
        out[cid] = {
            "created_at": min(v for v in (prev.get("created_at"), created) if v) if (prev.get("created_at") or created) else 0,
            "last_active": max(prev.get("last_active", 0), last),
        }
    return out, active_cid


def _parse_conversations(values: list[bytes]) -> dict[str, dict[str, Any]]:
    """合并所有 conversation-list-data 快照，提取每个会话的官方标题与时间。

    豆包聊天前端每次刷新左侧列表都会往 IndexedDB 写一份快照，不同快照覆盖的
    会话集合不同（有的只含最新一页，有的只含单个会话的增量更新）。只读最大
    的那一份会漏掉大量近期会话，导致 Agent Mode 会话只能拿首提示词当标题；
    这里遍历全部快照，同一会话以 last_active 更新的一份（并保留非空 name）为准。
    """
    out: dict[str, dict[str, Any]] = {}
    conv_blobs = [b for b in values if b"conversation-list-data" in b]
    if not conv_blobs:
        return out
    for blob in conv_blobs:
        for m in _CONV_RE.finditer(blob):
            cid = m.group(1).decode("ascii", "ignore")
            window = blob[m.end():m.end() + 2400]
            title = ""
            nm = re.search(rb"\x04name\x00?", window)
            if nm:
                pos = nm.end()
                tag = window[pos] if pos < len(window) else 0
                if tag in (0x63, 0x22):
                    ln, q = read_varint(window, pos + 1)
                    if 1 <= ln <= 400 and q + ln <= len(window):
                        enc = "utf-16-le" if tag == 0x63 else "utf-8"
                        title = window[q:q + ln].decode(enc, errors="ignore").strip()
            created = _meta_time(window, b"create_time")
            updated = _meta_time(window, b"update_time")
            last_active = updated or created
            cur = out.get(cid)
            if cur is None:
                out[cid] = {
                    "cid": cid,
                    "title": title,
                    "ts": last_active,
                    "created_at": created,
                    "last_active": last_active,
                }
            else:
                if title and (
                    not cur["title"] or last_active >= (cur.get("last_active") or 0)
                ):
                    cur["title"] = title
                if created and not cur.get("created_at"):
                    cur["created_at"] = created
                if last_active and last_active >= (cur.get("last_active") or 0):
                    cur["last_active"] = last_active
                    cur["ts"] = last_active
    return out


def _parse_tasks(values: list[bytes]) -> dict[str, list[dict[str, str]]]:
    """从 mainTaskDataMap 提取事件：文本块 + 文件操作，首条文本为用户指令。"""
    out: dict[str, list[dict[str, str]]] = {}
    for blob in values:
        if b"mainTaskDataMap" not in blob:
            continue
        m = _CONV_RE.search(blob)
        if not m:
            continue
        cid = m.group(1).decode("ascii", "ignore")
        raw_events: list[tuple[int, dict[str, str]]] = []
        for tm in _TEXT_RE.finditer(blob):
            s = _decode_text(blob, tm.end(), tm.group(1)[0])
            if not s or len(s) > 8000:
                continue
            raw_events.append((tm.start(), {"kind": "message", "role": "", "text": s}))
        # 文件类动作：file_operation_block -> file_name
        for fm in re.finditer(rb"\x14file_operation_block", blob):
            seg = blob[fm.end():fm.end() + 600]
            nm = re.search(rb"\x09file_name([\x63\x22])", seg)
            if not nm:
                continue
            ln, q = read_varint(seg, nm.end())
            if not (1 <= ln <= 1000 and q + ln <= len(seg)):
                continue
            enc = "utf-16-le" if nm.group(1)[0] == 0x63 else "utf-8"
            path = seg[q:q + ln].decode(enc, errors="ignore").strip()
            if path:
                raw_events.append((fm.start(), {
                    "kind": "tool_call",
                    "role": "assistant",
                    "tool_name": "文件操作",
                    "text": path,
                }))
        raw_events.sort(key=lambda x: x[0])
        seen: set[tuple[str, str]] = set()
        items: list[dict[str, str]] = []
        user_set = False
        for _, item in raw_events:
            key = (item["kind"], item["text"])
            if key in seen:
                continue
            seen.add(key)
            if item["kind"] == "message":
                if not user_set:
                    item["role"] = "user"
                    user_set = True
                else:
                    item["role"] = "assistant"
            items.append(item)
        if items and len(items) > len(out.get(cid, [])):
            out[cid] = items
    return out


def _load_title_cache() -> dict[str, dict[str, Any]]:
    """读取持久化的豆包官方标题缓存（IndexedDB 快照被 LevelDB 压缩后会丢失旧标题）。"""
    path = TITLE_CACHE_PATH
    if path is None:
        return {}
    try:
        obj = json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return {}
    raw = obj.get("titles") if isinstance(obj, dict) and isinstance(obj.get("titles"), dict) else obj
    if not isinstance(raw, dict):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for cid, val in raw.items():
        cid = str(cid)
        if not cid.isdigit():
            continue
        if isinstance(val, str):
            title, ts, created = val.strip(), 0, 0
        elif isinstance(val, dict):
            title = str(val.get("title") or val.get("name") or "").strip()
            ts = _seconds(val.get("last_active") or val.get("ts") or 0)
            created = _seconds(val.get("created_at") or 0)
        else:
            continue
        if title:
            out[cid] = {
                "cid": cid,
                "title": title,
                "ts": ts,
                "created_at": created or ts,
                "last_active": ts,
            }
    return out


def _write_title_cache(cache: dict[str, dict[str, Any]]) -> None:
    """原子写入标题缓存；写失败不影响主流程。"""
    path = TITLE_CACHE_PATH
    if path is None:
        return
    try:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "version": 1,
            "updated_at": int(time.time()),
            "titles": {
                cid: {
                    "title": item["title"],
                    "created_at": int(item.get("created_at") or 0),
                    "last_active": int(item.get("last_active") or 0),
                }
                for cid, item in sorted(cache.items())
                if item.get("title")
            },
        }
        tmp = path.with_name(f"{path.name}.tmp-{os.getpid()}")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, path)
    except Exception:
        pass


_lock = threading.Lock()
_cache: dict[str, Any] = {"sig": None, "data": {}}


def _signature(root: Path, dirs: list[Path]) -> tuple:
    items = []
    for d in dirs:
        for f in sorted(d.glob("*")):
            try:
                st = f.stat()
            except OSError:
                continue
            items.append((str(f), st.st_mtime_ns, st.st_size))
    cache_path = TITLE_CACHE_PATH
    if cache_path is not None:
        try:
            st = Path(cache_path).stat()
            items.append((str(cache_path), st.st_mtime_ns, st.st_size))
        except OSError:
            pass
    return (str(root), tuple(items))


def load(user_data_root: Path) -> dict[str, dict[str, Any]]:
    """加载全部会话（带签名缓存，文件变化即热更新）。"""
    dirs = leveldb_dirs(user_data_root)
    sig = _signature(user_data_root, dirs)
    with _lock:
        if _cache["sig"] == sig:
            return _cache["data"]

    values: list[bytes] = []
    conv: dict[str, dict[str, Any]] = {}
    tasks: dict[str, list[str]] = {}
    task_meta: dict[str, dict[str, int]] = {}
    active_cid = ""
    for d in dirs:
        vals = _iter_values(d)
        values.extend(vals)
        for cid, meta in _parse_conversations(vals).items():
            cur = conv.get(cid)
            if cur is None:
                conv[cid] = meta
            else:
                if meta.get("title") and not cur.get("title"):
                    cur["title"] = meta["title"]
                if not cur.get("ts") and meta.get("ts"):
                    cur["ts"] = meta["ts"]
                if meta.get("created_at") and not cur.get("created_at"):
                    cur["created_at"] = meta["created_at"]
                if (meta.get("last_active") or 0) > (cur.get("last_active") or 0):
                    cur["last_active"] = meta["last_active"]
        for cid, texts in _parse_tasks(vals).items():
            if len(texts) > len(tasks.get(cid, [])):
                tasks[cid] = texts
        loop_times, loop_active = _parse_task_meta(vals)
        for cid, times in loop_times.items():
            prev = task_meta.get(cid) or {}
            task_meta[cid] = {
                "created_at": min(v for v in (prev.get("created_at"), times.get("created_at")) if v) if (prev.get("created_at") or times.get("created_at")) else 0,
                "last_active": max(prev.get("last_active", 0), times.get("last_active", 0)),
            }
        # 当前打开会话只从主 profile（Default）取；Profile 1 等浏览器缓存
        # 里的任务态不能反过来把主窗口的 active 覆盖掉。
        if loop_active and not active_cid:
            active_cid = loop_active

    # IndexedDB 的 conversation-list 快照会在 LevelDB 压缩后只剩最新几页，
    # 之前见过并解析出的官方标题写入本地持久化缓存，避免旧会话又退回首提示词。
    title_cache = _load_title_cache()
    cache_changed = False
    for cid, meta in conv.items():
        title = str(meta.get("title") or "").strip()
        if not title:
            continue
        cur = title_cache.get(cid) or {}
        if cur.get("title") != title:
            title_cache[cid] = {
                "cid": cid,
                "title": title,
                "ts": meta.get("ts") or 0,
                "created_at": meta.get("created_at") or 0,
                "last_active": meta.get("last_active") or 0,
            }
            cache_changed = True

    data: dict[str, dict[str, Any]] = {}
    for cid, meta in conv.items():
        times = task_meta.get(cid) or {}
        last_active = max(meta.get("last_active") or 0, times.get("last_active") or 0, meta.get("ts") or 0)
        created_at = meta.get("created_at") or times.get("created_at") or last_active
        live_title = str(meta.get("title") or "").strip()
        cached = title_cache.get(cid) or {}
        data[cid] = {
            **meta,
            "title": live_title or str(cached.get("title") or ""),
            "title_source": "idb" if live_title else ("cache" if cached.get("title") else ""),
            "ts": last_active,
            "created_at": created_at or cached.get("created_at") or 0,
            "last_active": last_active,
            "active": cid == active_cid,
            "messages": tasks.get(cid) or [],
            "dir": str(dirs[0]) if dirs else "",
        }
    for cid, items in tasks.items():
        if cid in data:
            continue
        times = task_meta.get(cid) or {}
        cached = title_cache.get(cid) or {}
        last_active = max(times.get("last_active") or 0, cached.get("last_active") or 0)
        created_at = times.get("created_at") or cached.get("created_at") or last_active
        data[cid] = {
            "cid": cid,
            "title": str(cached.get("title") or ""),
            "title_source": "cache" if cached.get("title") else "",
            "ts": last_active,
            "created_at": created_at,
            "last_active": last_active,
            "active": cid == active_cid,
            "messages": items,
            "dir": str(dirs[0]) if dirs else "",
        }
    # 只存在于标题缓存里的旧会话也保留条目（没有正文，仅供列表标题/详情匹配使用）。
    for cid, cached in title_cache.items():
        if cid in data:
            continue
        last_active = cached.get("last_active") or cached.get("ts") or 0
        created_at = cached.get("created_at") or last_active
        data[cid] = {
            "cid": cid,
            "title": cached.get("title") or "",
            "title_source": "cache",
            "ts": last_active,
            "created_at": created_at,
            "last_active": last_active,
            "active": False,
            "messages": [],
            "dir": str(dirs[0]) if dirs else "",
        }
    if cache_changed:
        _write_title_cache(title_cache)
        # 写入缓存后签名会变；直接把新签名登记进缓存，避免下一次调用重复全量解析。
        sig = _signature(user_data_root, dirs)
    with _lock:
        _cache["sig"] = sig
        _cache["data"] = data
    return data
