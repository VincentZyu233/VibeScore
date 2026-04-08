#!/usr/bin/env python3
"""Seed script to create the default assignment in the database."""

import sqlite3
import sys
from pathlib import Path

DB_PATH = Path(__file__).parent / "vibescore.db"


def seed_assignment():
    if not DB_PATH.exists():
        print(f"Error: Database not found at {DB_PATH}")
        print("Please start the backend first to initialize the database.")
        sys.exit(1)

    conn = sqlite3.connect(str(DB_PATH))
    cursor = conn.cursor()

    # Check if any assignments already exist
    cursor.execute("SELECT COUNT(*) FROM assignments")
    count = cursor.fetchone()[0]
    if count > 0:
        print(f"Database already has {count} assignment(s). Skipping seed.")
        conn.close()
        return

    # Create the default assignment based on course requirements
    description = """分为4-6人一组，针对校园或社会热点问题制定采访稿。拍摄视频，剪辑，后面汇报。

根据开学初的新闻大调查分组，请每个小组提交以下材料：
1. 调查计划 1 份
2. 调查后剪辑的视频 1 份（不超过三分钟）
3. 调查后总结分析报告 1 份

评分方式：同学互评 + 教师打分"""

    file_requirements = "plan,video,report"

    cursor.execute(
        """INSERT INTO assignments (title, description, deadline, status, file_requirements)
           VALUES (?, ?, NULL, 'open', ?)""",
        ("新闻大调查", description, file_requirements),
    )

    conn.commit()
    conn.close()
    print("Default assignment '新闻大调查' created successfully.")


if __name__ == "__main__":
    seed_assignment()
