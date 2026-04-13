#!/usr/bin/env python3
"""Populate database with fake test data for development/testing."""

import sqlite3
import json
import sys
from pathlib import Path

DB_PATH = Path(__file__).parent / "vibescore.db"


def test_db():
    if not DB_PATH.exists():
        print(f"Error: Database not found at {DB_PATH}")
        print("Please start the backend first to initialize the database.")
        sys.exit(1)

    conn = sqlite3.connect(str(DB_PATH))
    cursor = conn.cursor()

    # ── Assignments ──────────────────────────────────────────────
    cursor.execute("SELECT COUNT(*) FROM assignments")
    count = cursor.fetchone()[0]
    if count == 0:
        file_reqs = json.dumps([
            {"type": "plan", "label": "调查计划", "count": 1, "acceptedFormats": [".txt", ".md"], "maxSize": 10 * 1024 * 1024},
            {"type": "report", "label": "总结报告", "count": 1, "acceptedFormats": [".txt", ".md"], "maxSize": 10 * 1024 * 1024},
            {"type": "video", "label": "调查视频", "count": 1, "acceptedFormats": [".mp4", ".avi", ".mov", ".mkv"], "maxSize": 1024 * 1024 * 1024},
        ])

        assignments = [
            ("新闻大调查", "分为4-6人一组，针对校园或社会热点问题制定采访稿。拍摄视频，剪辑，后面汇报。\n\n根据开学初的新闻大调查分组，请每个小组提交以下材料：\n1. 调查计划 1 份\n2. 调查后剪辑的视频 1 份（不超过三分钟）\n3. 调查后总结分析报告 1 份\n\n评分方式：同学互评 + 教师打分", None, "open", file_reqs),
            ("期中项目展示", "各小组展示本学期中期研究成果，形式不限（PPT/视频/海报均可）。\n\n要求：\n1. 展示时长 5-10 分钟\n2. 需包含研究背景、方法、初步结果\n3. 鼓励创新展示形式", None, "open", file_reqs),
            ("期末综合报告", "学期末综合实践报告，汇总整个学期的调研成果。\n\n提交内容：\n1. 完整调研报告（PDF格式）\n2. 原始数据文件\n3. 个人反思总结", "2026-07-01 23:59:59", "open", file_reqs),
            ("社会实践小结", "寒假社会实践活动小结，记录实践过程和收获。\n\n注意：此为上学期作业，已关闭。", "2026-01-15 23:59:59", "closed", file_reqs),
        ]

        cursor.executemany(
            """INSERT INTO assignments (title, description, deadline, status, file_requirements)
               VALUES (?, ?, ?, ?, ?)""",
            assignments,
        )
        print(f"✅ Created {len(assignments)} assignments")
    else:
        print(f"⏭️  Already has {count} assignment(s)")

    # ── Users ──────────────────────────────────────────────────
    cursor.execute("SELECT COUNT(*) FROM users")
    ucount = cursor.fetchone()[0]
    if ucount == 0:
        users = [
            # Group 1: captain=202221332097, members point to captain's student_id
            ("onebot", "10001", "202221332097", "张三", "Captain张", None, 1, "first_group", "teacher"),
            ("onebot", "10002", "202221332098", "李四", "小李", "202221332097", 1, "first_group", "student"),
            ("onebot", "10003", "202221332099", "王五", "老王", "202221332097", 1, "first_group", "student"),
            # Group 2: captain=202221332100, members point to captain's student_id
            ("onebot", "10004", "202221332100", "赵六", "六哥", None, 2, "second_group", "teacher"),
            ("onebot", "10005", "202221332101", "孙七", "小七", "202221332100", 2, "second_group", "student"),
            # Group 3: captain=202221332102, members point to captain's student_id
            ("onebot", "10006", "202221332102", "周八", "八戒", None, 3, "third_group", "student"),
            ("onebot", "10007", "202221332103", "吴九", "九妹", "202221332102", 3, "third_group", "student"),
            ("onebot", "10008", "202221332104", "郑十", "十全", "202221332102", 3, "third_group", "student"),
        ]
        cursor.executemany(
            """INSERT INTO users (platform, user_id, student_id, name, nickname, parent_id, team_size, team_display_name, role)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            users,
        )
        print(f"✅ Created {len(users)} test users")
    else:
        print(f"⏭️  Already has {ucount} user(s)")

    conn.commit()
    conn.close()
    print("\n🎉 Test data populated!")


if __name__ == "__main__":
    test_db()
