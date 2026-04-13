import uvicorn
import sys
import signal
import os
from datetime import datetime

from app.config import get_config


# Custom log formatter with timestamp
class TimestampFormatter:
    def __init__(self):
        self.colors = {
            'DEBUG': '\033[36m',   # Cyan
            'INFO': '\033[32m',    # Green
            'WARNING': '\033[33m', # Yellow
            'ERROR': '\033[31m',   # Red
            'CRITICAL': '\033[35m', # Magenta
        }
        self.reset = '\033[0m'
    
    def format(self, record):
        timestamp = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        level = record.levelname
        color = self.colors.get(level, '')
        message = record.getMessage()
        
        return f"{timestamp} [{color}{level}{self.reset}] {message}"


if __name__ == "__main__":
    cfg = get_config()
    # 映射日志级别到uvicorn的日志级别
    log_level_map = {
        "debug": "debug",
        "info": "info",
        "warn": "warning",
        "error": "error",
        "silent": "critical",
    }
    uvicorn_log_level = log_level_map.get(cfg.log.level.lower(), "info")

    # 通过 --reload 参数控制是否启用热重载
    reload_enabled = "--reload" in sys.argv

    config = uvicorn.Config(
        "app.main:app",
        host=cfg.server.host,
        port=cfg.server.port,
        reload=reload_enabled,
        log_level=uvicorn_log_level,
        log_config={
            "version": 1,
            "disable_existing_loggers": False,
            "formatters": {
                "default": {
                    "()": TimestampFormatter,
                },
            },
            "handlers": {
                "default": {
                    "formatter": "default",
                    "class": "logging.StreamHandler",
                    "stream": "ext://sys.stdout",
                },
            },
            "loggers": {
                "uvicorn.error": {
                    "level": "INFO",
                    "handlers": ["default"],
                    "propagate": False,
                },
                "uvicorn.access": {
                    "level": "INFO",
                    "handlers": ["default"],
                    "propagate": False,
                },
            },
        },
    )
    server = uvicorn.Server(config)

    # 优雅退出：捕获 SIGINT/SIGTERM，静默关闭
    def handle_exit(signum, frame):
        server.should_exit = True

    signal.signal(signal.SIGINT, handle_exit)
    signal.signal(signal.SIGTERM, handle_exit)

    server.run()
    print("\nServer stopped.")
