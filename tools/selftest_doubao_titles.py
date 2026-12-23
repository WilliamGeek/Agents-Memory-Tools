#!/usr/bin/env python3
"""豆包真实标题对齐的实机自测（只读本机豆包数据，不会修改会话源文件）。

验证：
  1. IndexedDB + 持久化标题缓存能解析出官方标题；
  2. Agent Mode 列表标题优先使用官方标题，不再被首提示词 / 工作区产物名覆盖；
  3. 首提示词 / 产物名仍保留在 title_aliases 里可被搜索；
  4. 详情快速路径（_doubao_fast_agent_match）与列表标题一致。

用法：python tools/selftest_doubao_titles.py
退出码：0 = 全部通过；1 = 有失败。
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))
os.environ.setdefault(
    "MEMORY_TOOLS_DATA_DIR",
    str(Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        / "AgentsMemoryTools"),
)

from services import doubao_idb  # noqa: E402

PASSED: list[str] = []
FAILED: list[str] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    if ok:
        PASSED.append(name)
        print(f"  [ OK ] {name}" + (f"  ({detail})" if detail else ""))
    else:
        FAILED.append(f"{name} {detail}")
        print(f"  [FAIL] {name}  {detail}")


def _http_get(base: str, path: str) -> tuple[int, object]:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    req = urllib.request.Request(base.rstrip("/") + path, headers={"Accept": "application/json"})
    try:
        with opener.open(req, timeout=180) as resp:
            status, raw = int(resp.status), resp.read()
    except urllib.error.HTTPError as exc:
        status, raw = int(exc.code), exc.read()
    try:
        return status, json.loads(raw.decode("utf-8", errors="replace"))
    except json.JSONDecodeError:
        return status, {}


def verify_http(base: str, titled: dict, idb: dict, candidates: list[tuple[str, str]]) -> None:
    """对已启动的服务（源码 18922 / 桌面 18923）做标题对齐验收。"""
    print(f"\nHTTP 服务验收：{base}")
    status, first = _http_get(base, "/api/sessions?limit=60&fields=lite")
    check("列表接口 200", status == 200 and isinstance(first, dict), f"status={status}")
    if status != 200 or not isinstance(first, dict):
        return
    rows = list(first.get("sessions") or [])
    snapshot = first.get("snapshot")
    offset = int(first.get("count") or len(rows))
    pages = 1
    while first.get("has_more") and pages < 300:
        query = urllib.parse.urlencode(
            {"limit": 60, "offset": offset, "fields": "lite", "snapshot": snapshot}
        )
        status, page = _http_get(base, f"/api/sessions?{query}")
        if status != 200 or not isinstance(page, dict):
            check(f"分页 offset={offset} 200", False, f"status={status}")
            return
        batch = list(page.get("sessions") or [])
        if not batch:
            break
        rows.extend(batch)
        offset += int(page.get("count") or len(batch))
        pages += 1

    by_sid = {str(row.get("session_id") or ""): row for row in rows}
    mismatches = []
    for sid, info in titled.items():
        official = str(info.get("title") or "").strip()
        row = by_sid.get(sid)
        if row is None:
            continue
        if str(row.get("title") or "").strip() != official:
            mismatches.append(f"{sid}: {row.get('title')!r} != {official!r}")
    check("HTTP 列表标题与官方标题一致", not mismatches,
          f"返回 {len(rows)} 条，不一致 {len(mismatches)} 条" +
          (f"；{' | '.join(mismatches[:3])}" if mismatches else ""))

    # lite 列表不带 source_kind，豆包会话用 format == "doubao" 且 session_id 在 IDB/缓存中识别
    am_hit = [
        row for row in rows
        if row.get("format") == "doubao"
        and (idb.get(str(row.get("session_id") or "")) or {}).get("title")
    ]
    check("HTTP Agent Mode 列表命中官方标题", len(am_hit) > 0, f"{len(am_hit)} 条")

    alias_ok = [
        row for row in am_hit
        if any(
            str(a or "").strip() and str(a).strip() != str(row.get("title") or "").strip()
            for a in (row.get("title_aliases") or [])
        )
    ]
    check("HTTP 首提示词/产物名保留为搜索别名", len(alias_ok) > 0, f"{len(alias_ok)} 条")

    detail_mismatch = []
    detail_checked = 0
    for sid, official in candidates[:3]:
        cat = str((by_sid.get(sid) or {}).get("catalog_id") or f"db_{sid[:16]}")
        status, detail = _http_get(
            base, f"/api/session/detail?{urllib.parse.urlencode({'catalog_id': cat, 'turn_limit': 1})}"
        )
        if status != 200 or not isinstance(detail, dict):
            detail_mismatch.append(f"{sid}: HTTP {status}")
            continue
        detail_checked += 1
        actual = str(detail.get("title") or "").strip()
        if actual != official:
            detail_mismatch.append(f"{sid}: {actual!r} != {official!r}")
    check("HTTP 详情标题与官方标题一致",
          detail_checked > 0 and not detail_mismatch,
          f"检查 {detail_checked} 条；不一致 {detail_mismatch[:2]}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="", help="可选：HTTP 服务地址，如 http://127.0.0.1:18923")
    args = parser.parse_args()

    user_data = (
        Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        / "Doubao" / "User Data"
    )
    if not doubao_idb.leveldb_dirs(user_data):
        print("跳过：本机没有豆包 IndexedDB 数据。")
        return 0

    import web_app  # noqa: E402

    old_cache_path = doubao_idb.TITLE_CACHE_PATH
    tmp_dir = Path(tempfile.mkdtemp(prefix="amt-title-test-"))
    try:
        # 用生产缓存的副本测试，避免改变正式标题缓存。
        cache_copy = tmp_dir / "doubao_titles.json"
        if old_cache_path and Path(old_cache_path).exists():
            shutil.copyfile(old_cache_path, cache_copy)
        doubao_idb.TITLE_CACHE_PATH = cache_copy
        doubao_idb._cache["sig"] = None
        doubao_idb._cache["data"] = {}

        idb = doubao_idb.load(user_data)
        titled = {cid: v for cid, v in idb.items() if str(v.get("title") or "").strip()}
        check("IDB/标题缓存解析出官方标题", len(titled) > 0, f"{len(titled)} 条")
        check("标题带来源标记",
              any(v.get("title_source") in {"idb", "cache"} for v in titled.values()),
              str(sorted({v.get("title_source") for v in titled.values()})))

        # 候选：本地 Agent Mode 会话中命中官方标题的会话
        candidates: list[tuple[str, str]] = []
        for sessions_root in user_data.glob("*/.doubao/agent_mode/workspace/.sessions"):
            for sess_dir in sessions_root.iterdir():
                if not sess_dir.is_dir():
                    continue
                title = str((idb.get(sess_dir.name) or {}).get("title") or "").strip()
                if title:
                    candidates.append((sess_dir.name, title))
        check("本地 Agent Mode 会话存在官方标题候选", len(candidates) > 0, f"{len(candidates)} 条")
        if not candidates:
            return 1

        sessions = web_app.get_doubao_sessions()
        by_sid = {str(s.get("session_id") or ""): s for s in sessions}

        # 所有命中官方标题的会话，列表标题必须等于官方标题（云端缓存旧 name 也不覆盖）
        mismatches = []
        for sid, info in titled.items():
            official = str(info.get("title") or "").strip()
            row = by_sid.get(sid)
            if row is None:
                continue
            if str(row.get("title") or "").strip() != official:
                mismatches.append(f"{sid}: {row.get('title')!r} != {official!r}")
        check("列表标题与官方标题一致", not mismatches,
              f"{len(titled)} 条已解析，不一致 {len(mismatches)} 条" +
              (f"；{' | '.join(mismatches[:3])}" if mismatches else ""))

        # Agent Mode 会话：官方标题优先，首提示词/工作区产物名进入 title_aliases
        am = [s for s in sessions if s.get("source_kind") == "agent_mode"]
        hit = [s for s in am if (idb.get(str(s.get("session_id") or "")) or {}).get("title")]
        check("Agent Mode 列表命中官方标题",
              len(hit) > 0, f"{len(hit)}/{len(am)}")
        missing_alias = []
        for row in hit:
            sid = str(row.get("session_id") or "")
            official = str((idb.get(sid) or {}).get("title") or "").strip()
            if str(row.get("title") or "").strip() != official:
                missing_alias.append(sid)
        check("Agent Mode 官方标题不被工作区产物名覆盖", not missing_alias,
              f"{len(hit)} 条；异常 {missing_alias[:3]}")

        # 至少有一条会话同时保留首提示词别名（与官方标题不同）
        alias_ok = [
            s for s in hit
            if any(
                str(a or "").strip() and str(a).strip() != str(s.get("title") or "").strip()
                for a in (s.get("title_aliases") or [])
            )
        ]
        check("首提示词/产物名仍保留为搜索别名", len(alias_ok) > 0, f"{len(alias_ok)} 条")

        # 详情快速路径与列表标题一致
        detail_checked = 0
        detail_mismatch = []
        for sid, official in candidates[:5]:
            cat = f"db_{sid[:16]}"
            match = web_app._doubao_fast_agent_match(cat, sid)
            if match is None:
                continue
            detail_checked += 1
            if str(match.get("title") or "").strip() != official:
                detail_mismatch.append(f"{sid}: {match.get('title')!r} != {official!r}")
        check("详情快速路径标题与官方标题一致",
              detail_checked > 0 and not detail_mismatch,
              f"检查 {detail_checked} 条；不一致 {detail_mismatch[:2]}")

        if args.base:
            verify_http(args.base, titled, idb, candidates)
    finally:
        doubao_idb.TITLE_CACHE_PATH = old_cache_path
        doubao_idb._cache["sig"] = None
        doubao_idb._cache["data"] = {}
        shutil.rmtree(tmp_dir, ignore_errors=True)

    print("-" * 60)
    print(f"PASS {len(PASSED)} / FAIL {len(FAILED)}")
    for failure in FAILED:
        print(f"  FAIL: {failure}")
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())