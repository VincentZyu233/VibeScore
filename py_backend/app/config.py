import os
import yaml
from pathlib import Path
from dataclasses import dataclass, field


@dataclass
class ServerConfig:
    host: str = "0.0.0.0"
    port: int = 60327


@dataclass
class DatabaseConfig:
    path: str = "data/vibescore.db"


@dataclass
class LogConfig:
    level: str = "info"


@dataclass
class WebhookConfig:
    url: str = "http://127.0.0.1:60401/webhook/login"


@dataclass
class TeamConfig:
    min_size: int = 1
    max_size: int = 10


@dataclass
class AdminConfig:
    student_ids: list[str] = field(default_factory=list)


@dataclass
class UploadConfig:
    directory: str = "uploads"
    max_size: int = 100 * 1024 * 1024  # 100MB


@dataclass
class Config:
    server: ServerConfig = field(default_factory=lambda: ServerConfig())
    database: DatabaseConfig = field(default_factory=lambda: DatabaseConfig())
    log: LogConfig = field(default_factory=lambda: LogConfig())
    apikey: str = "test"
    webhook: WebhookConfig = field(default_factory=lambda: WebhookConfig())
    team: TeamConfig = field(default_factory=lambda: TeamConfig())
    upload: UploadConfig = field(default_factory=lambda: UploadConfig())
    admin: AdminConfig = field(default_factory=lambda: AdminConfig())


_config: Config | None = None


def load_config(config_path: str | None = None) -> Config:
    global _config
    if _config is not None:
        return _config

    if config_path is None:
        base_dir = Path(__file__).resolve().parent.parent
        config_file = base_dir / "config" / "config.yaml"
    else:
        config_file = Path(config_path)

    with open(config_file, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f)

    server_data = data.get("server", {})
    team_data = data.get("team", {})
    admin_data = data.get("admin", {})
    _config = Config(
        server=ServerConfig(
            host=server_data.get("host", "0.0.0.0"),
            port=server_data.get("port", 60327),
        ),
        database=DatabaseConfig(
            path=data.get("database", {}).get("path", "data/vibescore.db"),
        ),
        log=LogConfig(
            level=data.get("log", {}).get("level", "info"),
        ),
        apikey=data.get("apikey", "test"),
        webhook=WebhookConfig(
            url=data.get("webhook", {}).get(
                "url", "http://127.0.0.1:60401/webhook/login"
            ),
        ),
        team=TeamConfig(
            min_size=team_data.get("min_size", 1),
            max_size=team_data.get("max_size", 10),
        ),
        admin=AdminConfig(
            student_ids=admin_data.get("student_ids", []),
        ),
    )

    return _config


def get_config() -> Config:
    global _config
    if _config is None:
        return load_config()
    return _config
