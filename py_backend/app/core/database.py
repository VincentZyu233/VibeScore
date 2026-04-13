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
            # Users table - enhanced with union-find fields
            conn.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    platform TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    student_id TEXT UNIQUE,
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

            # Create indexes for better performance
            conn.execute("CREATE INDEX IF NOT EXISTS idx_users_student_id ON users(student_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_users_parent_id ON users(parent_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_users_is_captain ON users(is_captain)")

            conn.execute("""
                CREATE TABLE IF NOT EXISTS assignments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    description TEXT,
                    deadline TIMESTAMP,
                    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed')),
                    file_requirements TEXT DEFAULT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)

            # Submissions table - uses root_student_id instead of team_id
            conn.execute("""
                CREATE TABLE IF NOT EXISTS submissions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    root_student_id TEXT NOT NULL,
                    assignment_id INTEGER NOT NULL,
                    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    status TEXT DEFAULT 'submitted' CHECK(status IN ('submitted', 'reviewed', 'graded')),
                    submission_message TEXT DEFAULT '',
                    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                    UNIQUE(root_student_id, assignment_id)
                )
            """)

            # Indexes for submissions
            conn.execute("CREATE INDEX IF NOT EXISTS idx_submissions_root_student ON submissions(root_student_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON submissions(assignment_id)")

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

            # Ratings table - uses rated_root_student_id instead of rated_team_id
            conn.execute("""
                CREATE TABLE IF NOT EXISTS ratings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    rater_id INTEGER NOT NULL,
                    rated_root_student_id TEXT NOT NULL,
                    assignment_id INTEGER NOT NULL,
                    dimension_scores TEXT DEFAULT '{}',
                    total_score REAL,
                    comment TEXT,
                    is_peer BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (rater_id) REFERENCES users(id),
                    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                    UNIQUE(rater_id, rated_root_student_id, assignment_id)
                )
            """)

            # Indexes for ratings
            conn.execute("CREATE INDEX IF NOT EXISTS idx_ratings_rater ON ratings(rater_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_ratings_rated_team ON ratings(rated_root_student_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_ratings_assignment ON ratings(assignment_id)")

            conn.execute("""
                CREATE TABLE IF NOT EXISTS rating_dimensions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    assignment_id INTEGER NOT NULL,
                    name TEXT NOT NULL,
                    key TEXT NOT NULL,
                    weight REAL DEFAULT 1.0,
                    max_score REAL DEFAULT 100,
                    sort_order INTEGER DEFAULT 0,
                    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                    UNIQUE(assignment_id, key)
                )
            """)

            conn.execute("""
                CREATE TABLE IF NOT EXISTS peer_review_progress (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    assignment_id INTEGER NOT NULL,
                    reviewed_count INTEGER DEFAULT 0,
                    total_targets INTEGER DEFAULT 0,
                    FOREIGN KEY (user_id) REFERENCES users(id),
                    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                    UNIQUE(user_id, assignment_id)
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

    # Migration: add dimension_scores column to ratings table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(ratings)").fetchall()]
        if "dimension_scores" not in columns:
            conn.execute("ALTER TABLE ratings ADD COLUMN dimension_scores TEXT DEFAULT '{}'")

    # Migration: add updated_at column to ratings table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(ratings)").fetchall()]
        if "updated_at" not in columns:
            conn.execute("ALTER TABLE ratings ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP")

    # Migration: create rating_dimensions table if not exists
    with db.get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS rating_dimensions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                assignment_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                key TEXT NOT NULL,
                weight REAL DEFAULT 1.0,
                max_score REAL DEFAULT 100,
                sort_order INTEGER DEFAULT 0,
                FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                UNIQUE(assignment_id, key)
            )
        """)

    # Migration: create peer_review_progress table if not exists
    with db.get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS peer_review_progress (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                assignment_id INTEGER NOT NULL,
                reviewed_count INTEGER DEFAULT 0,
                total_targets INTEGER DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id),
                FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                UNIQUE(user_id, assignment_id)
            )
        """)

    # Migration: add dimension_scores column to ratings table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(ratings)").fetchall()]
        if "dimension_scores" not in columns:
            conn.execute("ALTER TABLE ratings ADD COLUMN dimension_scores TEXT DEFAULT '{}'")

    # Migration: add updated_at column to ratings table
    with db.get_connection() as conn:
        columns = [row[1] for row in conn.execute("PRAGMA table_info(ratings)").fetchall()]
        if "updated_at" not in columns:
            conn.execute("ALTER TABLE ratings ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP")

    # Migration: create rating_dimensions table if not exists
    with db.get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS rating_dimensions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                assignment_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                key TEXT NOT NULL,
                weight REAL DEFAULT 1.0,
                max_score REAL DEFAULT 100,
                sort_order INTEGER DEFAULT 0,
                FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                UNIQUE(assignment_id, key)
            )
        """)

    # Migration: create peer_review_progress table if not exists
    with db.get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS peer_review_progress (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                assignment_id INTEGER NOT NULL,
                reviewed_count INTEGER DEFAULT 0,
                total_targets INTEGER DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id),
                FOREIGN KEY (assignment_id) REFERENCES assignments(id),
                UNIQUE(user_id, assignment_id)
            )
        """)
