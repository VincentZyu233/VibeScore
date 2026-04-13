#!/usr/bin/env python3
"""Initialize database with a single real assignment from the course requirement.

WARNING: This script will DELETE ALL existing data in the database.
"""

import sqlite3
import json
import sys
from pathlib import Path

DB_PATH = Path(__file__).parent / "vibescore.db"


def init_db():
    if not DB_PATH.exists():
        print(f"Error: Database not found at {DB_PATH}")
        print("Please start the backend first to initialize the database.")
        sys.exit(1)

    # ── Confirmation prompt ──────────────────────────────────────
    print("⚠️  警告：此操作将清空数据库中的所有现有数据！")
    print("   仅保留一个「新闻大调查」作业。")
    answer = input("是否继续？(y/N): ").strip().lower()
    if answer != 'y':
        print("已取消。")
        sys.exit(0)

    conn = sqlite3.connect(str(DB_PATH))
    cursor = conn.cursor()

    # ── Clear all existing data (order matters for FK constraints) ──
    tables = ['ratings', 'files', 'submissions', 'assignments', 'users']
    for table in tables:
        cursor.execute(f"DELETE FROM {table}")
    print("🗑️  已清空所有表")

    # ── Create the single real assignment ────────────────────────
    file_reqs = json.dumps([
        {"type": "plan", "label": "调查计划", "count": 1, "acceptedFormats": [".txt", ".md"], "maxSize": 10 * 1024 * 1024},
        {"type": "video", "label": "调查视频", "count": 1, "acceptedFormats": [".mp4", ".avi", ".mov", ".mkv"], "maxSize": 1024 * 1024 * 1024},
        {"type": "report", "label": "总结分析报告", "count": 1, "acceptedFormats": [".txt", ".md"], "maxSize": 10 * 1024 * 1024},
    ])

    description = """分为4-6人一组，针对校园或社会热点问题制定采访稿。拍摄视频，剪辑，后面汇报。

根据开学初的新闻大调查分组，请每个小组提交以下材料：
1. 调查计划 1 份
2. 调查后剪辑的视频 1 份（不超过三分钟）
3. 调查后总结分析报告 1 份

评分方式：同学互评 + 教师打分"""

    cursor.execute(
        """INSERT INTO assignments (title, description, deadline, status, file_requirements)
           VALUES (?, ?, NULL, 'open', ?)""",
        ("新闻大调查", description, file_reqs),
    )
    print("✅ 已创建作业「新闻大调查」（无截止日期）")

    conn.commit()
    conn.close()
    print("\n🎉 数据库初始化完成！")


if __name__ == "__main__":
    init_db()
