import uvicorn
import sys

from app.config import get_config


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

    uvicorn.run(
        "app.main:app",
        host=cfg.server.host,
        port=cfg.server.port,
        reload=reload_enabled,
        log_level=uvicorn_log_level,
    )
