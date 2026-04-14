#!/usr/bin/env python3
"""
Deploy VibeScore frontend:
  1. npm run build
  2. 7z compress dist/
  3. scp upload to remote
  4. ssh decompress and clean up

Usage:
  python deploy_frontend.py --ip 1.2.3.4 --port 22 --user root --path /data/react/vibescore_dist
"""

import argparse
import subprocess
import sys
import os
from pathlib import Path


def run(cmd: str, cwd: str | None = None) -> None:
    """Print and run a shell command; exit on non-zero return code."""
    print(f"\n$ {cmd}", flush=True)
    result = subprocess.run(cmd, shell=True, cwd=cwd)
    if result.returncode != 0:
        print(f"\n[ERROR] Command exited with code {result.returncode}", file=sys.stderr)
        sys.exit(result.returncode)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build and deploy VibeScore React frontend to a remote server via scp + ssh."
    )
    parser.add_argument("--ip",   required=True, help="Remote server IP or hostname")
    parser.add_argument("--port", required=True, type=int, help="SSH/SCP port")
    parser.add_argument("--user", required=True, help="SSH login username")
    parser.add_argument("--path", required=True,
                        help="Absolute destination path on remote (e.g. /data/react/vibescore_dist)")

    args = parser.parse_args()

    # Extra strict checks
    if not args.ip.strip():
        parser.error("--ip must not be empty")
    if not (1 <= args.port <= 65535):
        parser.error("--port must be between 1 and 65535")
    if not args.user.strip():
        parser.error("--user must not be empty")
    if not args.path.startswith("/"):
        parser.error("--path must be an absolute path (start with /)")

    return args


def main() -> None:
    args = parse_args()

    # ── Path setup ──────────────────────────────────────────────────────────
    script_dir   = Path(__file__).parent.resolve()
    project_root = script_dir.parent
    frontend_dir = project_root / "react_frontend"
    dist_dir     = frontend_dir / "dist"
    archive_name = "vibescore_dist.7z"
    archive_path = script_dir / archive_name

    ssh_host = f"{args.user}@{args.ip}"
    ssh_opts = f"-p {args.port}"          # ssh uses lowercase -p
    scp_opts = f"-P {args.port}"          # scp uses uppercase -P

    # ── Validate local environment ───────────────────────────────────────────
    if not frontend_dir.is_dir():
        print(f"[ERROR] frontend dir not found: {frontend_dir}", file=sys.stderr)
        sys.exit(1)

    print("=" * 60)
    print(f"  Target : {ssh_host}:{args.path}")
    print(f"  Archive: {archive_path}")
    print("=" * 60)

    # ── Step 1: npm run build ────────────────────────────────────────────────
    print("\n>>> Step 1: npm run build")
    run("npm run build", cwd=str(frontend_dir))

    if not dist_dir.is_dir():
        print(f"[ERROR] Build succeeded but dist/ not found at {dist_dir}", file=sys.stderr)
        sys.exit(1)

    # ── Step 2: 7z compress (contents of dist/, no wrapper folder) ──────────
    print("\n>>> Step 2: Compress dist/ with 7z")
    if archive_path.exists():
        archive_path.unlink()
        print(f"  Removed old {archive_path.name}")

    # Compress from inside dist/ so the archive root = file list, no 'dist/' prefix
    run(f'7z a "{archive_path}" .', cwd=str(dist_dir))

    archive_size_mb = archive_path.stat().st_size / (1024 * 1024)
    print(f"  Archive size: {archive_size_mb:.1f} MB")

    # ── Step 3: scp upload ───────────────────────────────────────────────────
    print("\n>>> Step 3: Upload archive via scp")
    run(f'scp {scp_opts} "{archive_path}" {ssh_host}:"{args.path}/"')

    # ── Step 4: ssh decompress ───────────────────────────────────────────────
    print("\n>>> Step 4: Decompress on remote")
    remote_cmds = " && ".join([
        f"cd {args.path}",
        f"echo '  Remote: clearing old files...'",
        f"find . -mindepth 1 -not -name '{archive_name}' -delete",
        f"echo '  Remote: extracting archive...'",
        f"7z x {archive_name} -y",
        f"rm -f {archive_name}",
        f"echo '  Remote: done. Files:'",
        f"ls -1 | head -20",
    ])
    run(f'ssh {ssh_opts} {ssh_host} "{remote_cmds}"')

    # ── Step 5: clean up local archive ──────────────────────────────────────
    print("\n>>> Step 5: Clean up local archive")
    archive_path.unlink()
    print(f"  Removed {archive_path.name}")

    print(f"\n{'=' * 60}")
    print(f"  ✅  Deploy complete!")
    print(f"  Files are at: {ssh_host}:{args.path}")
    print(f"{'=' * 60}\n")


if __name__ == "__main__":
    main()
