import sqlite3
from pathlib import Path
from typing import Any
from contextlib import contextmanager

from app.config import get_config


class Database:
    def __init__(self, db_path: str | None = None):
        if db_path is None:
            from app.config import get_config

            cfg = get_config()
            db_path = cfg.database.path
        self.db_path = db_path
        self._ensure_db_directory()

    def _ensure_db_directory(self):
        db_file = Path(self.db_path)
        db_file.parent.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def get_connection(self):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def execute(self, query: str, params: tuple = ()) -> sqlite3.Cursor:
        with self.get_connection() as conn:
            return conn.execute(query, params)

    def fetchone(self, query: str, params: tuple = ()) -> dict | None:
        with self.get_connection() as conn:
            cursor = conn.execute(query, params)
            row = cursor.fetchone()
            return dict(row) if row else None

    def fetchall(self, query: str, params: tuple = ()) -> list[dict]:
        with self.get_connection() as conn:
            cursor = conn.execute(query, params)
            rows = cursor.fetchall()
            return [dict(row) for row in rows]

    def init_tables(self):
        with self.get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    platform TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    student_id TEXT,
                    name TEXT,
                    nickname TEXT,
                    parent_id TEXT,
                    is_captain BOOLEAN DEFAULT FALSE,
                    team_size INTEGER DEFAULT 1,
                    role TEXT DEFAULT 'student' CHECK(role IN ('student', 'teacher')),
                    team_display_name TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(platform, user_id)
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS teams (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS team_members (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    team_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    FOREIGN KEY (team_id) REFERENCES teams(id),
                    FOREIGN KEY (user_id) REFERENCES users(id),
                    UNIQUE(team_id, user_id)
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS assignments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    description TEXT,
                    deadline TIMESTAMP,
                    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed')),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS submissions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    team_id INTEGER NOT NULL,
                    assignment_id INTEGER NOT NULL,
                    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    status TEXT DEFAULT 'submitted' CHECK(status IN ('submitted', 'reviewed', 'graded')),
                    FOREIGN KEY (team_id) REFERENCES teams(id),
                    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                    UNIQUE(team_id, assignment_id)
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS files (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    submission_id INTEGER NOT NULL,
                    file_type TEXT NOT NULL CHECK(file_type IN ('plan', 'video', 'report')),
                    file_path TEXT NOT NULL,
                    original_filename TEXT,
                    file_size INTEGER,
                    mime_type TEXT,
                    uploaded_by INTEGER NOT NULL,
                    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (submission_id) REFERENCES submissions(id),
                    FOREIGN KEY (uploaded_by) REFERENCES users(id),
                    UNIQUE(submission_id, file_type)
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS ratings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    rater_id INTEGER NOT NULL,
                    rated_team_id INTEGER NOT NULL,
                    assignment_id INTEGER NOT NULL,
                    team_work REAL,
                    communication REAL,
                    technical REAL,
                    responsibility REAL,
                    innovation REAL,
                    total_score REAL,
                    comment TEXT,
                    is_peer BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (rater_id) REFERENCES users(id),
                    FOREIGN KEY (rated_team_id) REFERENCES teams(id),
                    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                    UNIQUE(rater_id, rated_team_id, assignment_id)
                )
            """)


_db: Database | None = None


def get_db() -> Database:
    global _db
    if _db is None:
        cfg = get_config()
        _db = Database(cfg.database.path)
    return _db


def init_db():
    db = get_db()
    db.init_tables()

    # Migration: add original_filename column if it doesn't exist
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(files)").fetchall()]
        if "original_filename" not in columns:
            conn.execute("ALTER TABLE files ADD COLUMN original_filename TEXT")

    # Migration: add submission_message column to submissions table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(submissions)").fetchall()]
        if "submission_message" not in columns:
            conn.execute("ALTER TABLE submissions ADD COLUMN submission_message TEXT DEFAULT ''")

    # Migration: add file_requirements column to assignments table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(assignments)").fetchall()]
        if "file_requirements" not in columns:
            conn.execute("ALTER TABLE assignments ADD COLUMN file_requirements TEXT DEFAULT NULL")

    # Migration: add team_display_name column to users table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()]
        if "team_display_name" not in columns:
            conn.execute("ALTER TABLE users ADD COLUMN team_display_name TEXT")
