#!/usr/bin/env python3
"""Synchronized 10-cycle macOS WKWebView memory & latency benchmark harness.

Measures BOTH the host process AND all spawned com.apple.WebKit.* XPC helpers
(WebContent, Networking, GPU) via `footprint -f bytes --noCategories` and `ps`
at idle baseline, open (2,000-row DOM), and 5s post-close across every cycle.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from dataclasses import dataclass, asdict
from typing import Dict, List, Optional, Set, Tuple


MIB = 1024.0 * 1024.0


@dataclass
class ProcMem:
    pid: int
    role: str
    comm: str
    phys_footprint_bytes: int
    phys_footprint_peak_bytes: int
    rss_kb: int

    @property
    def phys_mib(self) -> float:
        return self.phys_footprint_bytes / MIB

    @property
    def rss_mib(self) -> float:
        return (self.rss_kb * 1024.0) / MIB


def run_cmd(args: List[str]) -> Tuple[int, str, str]:
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return p.returncode, p.stdout, p.stderr


def list_webkit_pids() -> Dict[int, str]:
    """Return {pid: comm} for all running com.apple.WebKit.* processes."""
    rc, out, _ = run_cmd(["ps", "-axo", "pid=,comm="])
    if rc != 0:
        return {}
    found: Dict[int, str] = {}
    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        try:
            pid = int(parts[0])
        except ValueError:
            continue
        comm = parts[1].strip()
        if "com.apple.WebKit." in comm:
            found[pid] = comm
    return found


def classify_webkit_role(comm: str) -> str:
    for role in ("WebContent", "Networking", "GPU", "Model"):
        if f"com.apple.WebKit.{role}" in comm:
            return f"WebKit.{role}"
    return os.path.basename(comm)


def measure_pid(pid: int, role: str, comm: str) -> Optional[ProcMem]:
    rc, ps_out, _ = run_cmd(["ps", "-o", "rss=,comm=", "-p", str(pid)])
    if rc != 0 or not ps_out.strip():
        return None
    parts = ps_out.strip().split(None, 1)
    try:
        rss_kb = int(parts[0])
    except ValueError:
        rss_kb = 0
    actual_comm = parts[1].strip() if len(parts) > 1 else comm

    rc_fp, fp_out, _ = run_cmd(["footprint", "-f", "bytes", "--noCategories", "-p", str(pid)])
    phys = 0
    peak = 0
    if rc_fp == 0:
        m_phys = re.search(r"phys_footprint:\s+(\d+)\s+B", fp_out)
        m_peak = re.search(r"phys_footprint_peak:\s+(\d+)\s+B", fp_out)
        if m_phys:
            phys = int(m_phys.group(1))
        if m_peak:
            peak = int(m_peak.group(1))
        elif phys:
            peak = phys
    return ProcMem(
        pid=pid,
        role=role,
        comm=actual_comm,
        phys_footprint_bytes=phys,
        phys_footprint_peak_bytes=peak,
        rss_kb=rss_kb,
    )


def sample_group(host_pid: int, baseline_wk_pids: Set[int], seen_wk_pids: Set[int]) -> Dict[str, object]:
    cur_wk = list_webkit_pids()
    new_wk = {pid: comm for pid, comm in cur_wk.items() if pid not in baseline_wk_pids}
    seen_wk_pids.update(new_wk.keys())

    host_mem = measure_pid(host_pid, "host", "spike-webview")
    wk_mems: List[ProcMem] = []
    for pid in sorted(new_wk.keys()):
        m = measure_pid(pid, classify_webkit_role(new_wk[pid]), new_wk[pid])
        if m is not None:
            wk_mems.append(m)

    host_phys = host_mem.phys_footprint_bytes if host_mem else 0
    host_rss = (host_mem.rss_kb * 1024) if host_mem else 0
    wk_phys = sum(m.phys_footprint_bytes for m in wk_mems)
    wk_rss = sum(m.rss_kb * 1024 for m in wk_mems)

    return {
        "host": asdict(host_mem) if host_mem else None,
        "webkit_helpers": [asdict(m) for m in wk_mems],
        "host_phys_mib": round(host_phys / MIB, 2),
        "host_rss_mib": round(host_rss / MIB, 2),
        "webkit_phys_mib": round(wk_phys / MIB, 2),
        "webkit_rss_mib": round(wk_rss / MIB, 2),
        "total_phys_mib": round((host_phys + wk_phys) / MIB, 2),
        "total_rss_mib": round((host_rss + wk_rss) / MIB, 2),
        "webkit_helper_count": len(wk_mems),
    }


def parse_kv_line(line: str) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for tok in line.strip().split()[1:]:
        if "=" in tok:
            k, v = tok.split("=", 1)
            out[k] = v
    return out


def format_helpers(helpers: List[Dict[str, object]]) -> str:
    if not helpers:
        return "none"
    parts = []
    for h in helpers:
        phys = float(h["phys_footprint_bytes"]) / MIB
        rss = (int(h["rss_kb"]) * 1024.0) / MIB
        parts.append(f"{h['role']}[{h['pid']}]={phys:.1f}MiB(rss {rss:.1f})")
    return ", ".join(parts)


def main() -> int:
    ap = argparse.ArgumentParser(description="Run 10-cycle WKWebView memory/latency benchmark")
    ap.add_argument("--bin", default="target/spike-webview", help="Path to compiled spike binary")
    ap.add_argument("--cycles", type=int, default=10)
    ap.add_argument("--close-wait-ms", type=int, default=5000)
    ap.add_argument("--no-blank-on-close", action="store_true")
    ap.add_argument("--no-kvc", action="store_true")
    ap.add_argument("--virtualized", action="store_true")
    ap.add_argument("--json-out", default="", help="Optional path to write full JSON results")
    args = ap.parse_args()

    _, sw_vers_out, _ = run_cmd(["sw_vers"])
    _, arch_out, _ = run_cmd(["uname", "-m"])

    baseline_wk = list_webkit_pids()
    baseline_wk_pids = set(baseline_wk.keys())
    seen_wk_pids: Set[int] = set()

    print(f"=== Environment ===")
    print(sw_vers_out.strip())
    print(f"Arch: {arch_out.strip()}")
    print(f"Pre-existing WebKit XPC PIDs (excluded from spike totals): {sorted(baseline_wk_pids)}")
    print(f"Mode: cycles={args.cycles} close_wait_ms={args.close_wait_ms} "
          f"load_blank_on_close={not args.no_blank_on_close} use_kvc={not args.no_kvc}")
    print()

    cmd = [
        args.bin,
        "--bench",
        "--handshake",
        "--cycles", str(args.cycles),
        "--close-wait-ms", str(args.close_wait_ms),
    ]
    if args.no_blank_on_close:
        cmd.append("--no-blank-on-close")
    if args.no_kvc:
        cmd.append("--no-kvc")
    if args.virtualized:
        cmd.append("--virtualized")

    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )

    idle_sample: Optional[Dict[str, object]] = None
    verify_checks: Dict[str, str] = {}
    cycles_data: Dict[int, Dict[str, object]] = {}
    host_pid = proc.pid

    try:
        assert proc.stdout is not None and proc.stdin is not None
        for raw in proc.stdout:
            line = raw.strip()
            if not line:
                continue
            if line.startswith("READY_IDLE"):
                kv = parse_kv_line(line)
                host_pid = int(kv.get("pid", str(proc.pid)))
                idle_sample = sample_group(host_pid, baseline_wk_pids, seen_wk_pids)
                print(
                    f"[IDLE  ] host={idle_sample['host_phys_mib']:5.2f} MiB (rss {idle_sample['host_rss_mib']:5.2f}) | "
                    f"wk={idle_sample['webkit_phys_mib']:5.2f} MiB ({idle_sample['webkit_helper_count']} helpers) | "
                    f"total={idle_sample['total_phys_mib']:5.2f} MiB"
                )
                proc.stdin.write("GO\n")
                proc.stdin.flush()
            elif line.startswith("VERIFY_CHECKS"):
                verify_checks = parse_kv_line(line)
                print(f"[CHECKS] {line}")
            elif line.startswith("CYCLE_OPEN"):
                kv = parse_kv_line(line)
                c = int(kv["cycle"])
                mem = sample_group(host_pid, baseline_wk_pids, seen_wk_pids)
                cycles_data.setdefault(c, {})["open_metrics"] = kv
                cycles_data[c]["open_mem"] = mem
                print(
                    f"[C{c:02d} OP] finish={float(kv['finish_ms']):6.2f}ms rpc={float(kv['first_rpc_ms']):6.2f}ms "
                    f"push={float(kv['push_ack_ms']):6.2f}ms rows={kv['dom_rows']} | "
                    f"host={mem['host_phys_mib']:5.2f} wk={mem['webkit_phys_mib']:6.2f} "
                    f"total={mem['total_phys_mib']:6.2f} MiB (rss {mem['total_rss_mib']:6.2f}) | "
                    f"{format_helpers(mem['webkit_helpers'])}"
                )
                proc.stdin.write("CLOSE\n")
                proc.stdin.flush()
            elif line.startswith("CYCLE_CLOSED"):
                kv = parse_kv_line(line)
                c = int(kv["cycle"])
                mem = sample_group(host_pid, baseline_wk_pids, seen_wk_pids)
                cycles_data.setdefault(c, {})["closed_metrics"] = kv
                cycles_data[c]["closed_mem"] = mem
                print(
                    f"[C{c:02d} CL] dealloc win={kv['win_dealloc']}/{kv['win_created']} "
                    f"wv={kv['wv_dealloc']}/{kv['wv_created']} aborted={kv.get('rpcs_aborted', '0')} | "
                    f"host={mem['host_phys_mib']:5.2f} wk={mem['webkit_phys_mib']:6.2f} "
                    f"total={mem['total_phys_mib']:6.2f} MiB (rss {mem['total_rss_mib']:6.2f}) | "
                    f"{format_helpers(mem['webkit_helpers'])}"
                )
                proc.stdin.write("NEXT\n")
                proc.stdin.flush()
            elif line.startswith("BENCH_DONE"):
                break
        proc.wait(timeout=15)
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    stderr_text = proc.stderr.read() if proc.stderr else ""
    time.sleep(1.0)
    post_exit_wk = list_webkit_pids()
    lingering_wk = sorted(pid for pid in seen_wk_pids if pid in post_exit_wk)

    print()
    print("=== Summary ===")
    print(f"Exit code: {proc.returncode}")
    print(f"Stderr bytes: {len(stderr_text)}" + (f"\n--- STDERR ---\n{stderr_text}" if stderr_text.strip() else " (clean, zero warnings)"))
    print(f"All spawned WebKit XPC PIDs during run: {sorted(seen_wk_pids)}")
    print(f"Spawned WebKit XPC PIDs still alive 1s after host exit: {lingering_wk}")

    closed_wk_vals = [cycles_data[c]["closed_mem"]["webkit_phys_mib"] for c in sorted(cycles_data)]
    closed_tot_vals = [cycles_data[c]["closed_mem"]["total_phys_mib"] for c in sorted(cycles_data)]
    open_tot_vals = [cycles_data[c]["open_mem"]["total_phys_mib"] for c in sorted(cycles_data)]
    rpc_latencies = [float(cycles_data[c]["open_metrics"]["first_rpc_ms"]) for c in sorted(cycles_data)]

    if closed_wk_vals:
        max_closed_wk = max(closed_wk_vals)
        max_closed_tot = max(closed_tot_vals)
        verdict = "PASS (<25 MiB)" if max_closed_wk <= 25.0 else (
            "WARN (>25 MiB, <=80 MiB)" if max_closed_wk <= 80.0 else "HARD FAIL (>80 MiB)"
        )
        print(f"Open total phys_footprint:   min={min(open_tot_vals):.2f} max={max(open_tot_vals):.2f} MiB")
        print(f"Closed WebKit XPC footprint: min={min(closed_wk_vals):.2f} max={max_closed_wk:.2f} MiB -> {verdict}")
        print(f"Closed total phys_footprint: min={min(closed_tot_vals):.2f} max={max_closed_tot:.2f} MiB")
        print(f"Open-to-first-RPC latency:   c1={rpc_latencies[0]:.2f}ms warm_min={min(rpc_latencies[1:] or rpc_latencies):.2f}ms "
              f"warm_max={max(rpc_latencies[1:] or rpc_latencies):.2f}ms")

    if args.json_out:
        payload = {
            "sw_vers": sw_vers_out.strip(),
            "arch": arch_out.strip(),
            "args": vars(args),
            "baseline_webkit_pids": sorted(baseline_wk_pids),
            "seen_webkit_pids": sorted(seen_wk_pids),
            "lingering_webkit_pids": lingering_wk,
            "exit_code": proc.returncode,
            "stderr": stderr_text,
            "idle": idle_sample,
            "verify_checks": verify_checks,
            "cycles": {str(k): v for k, v in sorted(cycles_data.items())},
        }
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2)
        print(f"Wrote JSON report to {args.json_out}")

    return 0 if proc.returncode == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
