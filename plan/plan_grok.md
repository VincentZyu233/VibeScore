好的，我来直接跟你聊聊这个项目的整体规划吧，基于你说的需求，我帮你从头到尾梳理一遍，力求清晰、可执行，而且充分考虑了后续扩展AI功能、防止乱打分这些点。整个系统设计成前后端分离 + Koishi插件，三部分独立但通过后端API统一交互，这样同学/老师既能用网页操作，也能用QQ bot操作，超级方便。
先说整体架构：

后端：FastAPI（你选的很合适，轻量、异步、API友好）。
数据库：SQLite（完全够用，100多个学生、20多个组，数据量小，部署简单，不用额外服务器）。
前端：React（Vite + React Router + TailwindCSS推荐，界面清爽，支持响应式）。
Koishi插件：一个独立的Node.js插件，通过调用后端API实现bot交互。
AI评分模块：设计成可插拔的“评分引擎”，统一用OpenAI兼容格式（兼容ChatGPT API、本地Ollama、vLLM、甚至你3060上跑的迷你模型），老师/管理员一键切换。

核心功能流程：

学生登录（网页或bot）→ 绑定学号 + QQ号 → 进入所在小组。
小组内互相打分（每人给其他组员打分 + 必填理由）。
系统自动触发AI评分（基于每个人提交的理由和自我介绍/项目描述）。
老师查看所有打分 + AI评分 + 最终综合分（可手动调整）。
所有数据实时同步，网页和bot都能看到最新结果。

重点防乱打分机制（这是你最担心的，我给你设计了多层防护）：

强制理由文本：打分时必须写至少50字理由，空着不让提交。AI会分析理由是否合理（比如恶意低分通常理由很敷衍或抄袭）。
分数分布限制：每人给小组内其他人的总分必须在一定区间内（比如总分不能低于/高于全组平均的±20%），防止全给0或全给100。
异常检测：后端在提交时自动跑一个简单规则检查（比如同一人给所有人都打极低/极高分，或所有人互相打一样分），直接拒绝并提示“分数异常，请重新提交”。
AI辅助校验：每次打分后，AI会给这个打分打一个“可信度分数”（0-1），如果低于0.6就标记为可疑，老师能一键看到。
匿名 + 实名结合：学生互相打分时对彼此匿名（只看到“组员A”），但老师和自己能看到真实姓名，防止报复性打分。
提交次数限制：每轮打分只能提交一次，修改需老师审批。
数据备份：所有原始打分永久保存，老师随时能看到“谁给谁打了什么”。

AI评分设计（留好扩展空间）：

做成独立模块，后端暴露一个 /api/score/ai 接口，输入格式完全是OpenAI ChatCompletion格式（prompt + messages）。
支持三种模式：
本地模型（Ollama / vLLM / LM Studio，直接填http://localhost:11434/v1）。
云API（OpenAI、DeepSeek、Claude等，填key）。
自定义迷你模型（你3060上跑的）。

Prompt模板可以管理员在后台编辑，初始模板会包含：小组项目描述、每个人自我介绍、所有互评理由，让AI给出公平的“贡献度分数”。
后期扩展超级方便：想加RAG、想加多轮对话、想加图像分析（比如看项目截图），直接在AI模块里加新函数就行。

现在给你推荐的项目目录结构（特别注意可扩展性）：
后端（FastAPI）目录结构：
textbackend/
├── app/
│   ├── main.py                 # FastAPI入口
│   ├── core/                   # 配置、数据库、AI引擎
│   │   ├── config.py
│   │   ├── database.py         # SQLite + SQLAlchemy
│   │   ├── ai_engine.py        # AI评分核心（以后扩展全在这里）
│   │   └── security.py         # JWT认证
│   ├── models/                 # SQLAlchemy模型
│   │   ├── user.py
│   │   ├── group.py
│   │   ├── rating.py
│   │   └── score.py
│   ├── schemas/                # Pydantic模型（请求/响应）
│   ├── routers/                # API路由（按功能拆）
│   │   ├── auth.py
│   │   ├── group.py
│   │   ├── rating.py
│   │   ├── score.py
│   │   └── ai.py               # AI相关接口
│   ├── services/               # 业务逻辑（防乱打分、计算综合分都在这）
│   ├── utils/                  # 工具函数
│   └── dependencies.py         # 依赖注入
├── alembic/                    # 以后想升级数据库就用
├── tests/
├── requirements.txt
└── .env                        # 放API key、数据库路径等
前端（React）目录结构（保持干净，方便以后扩展）：
textfrontend/
├── src/
│   ├── api/                    # axios实例，所有请求统一在这里
│   ├── components/             # 可复用组件（RatingForm、GroupCard等）
│   ├── pages/                  # 页面（Login、Dashboard、Rating、TeacherPanel）
│   ├── store/                  # Zustand或Redux（存登录信息、小组数据）
│   ├── utils/                  # 工具函数
│   ├── hooks/                  # 自定义hook
│   ├── assets/
│   └── App.tsx
├── vite.config.ts
└── package.json
Koishi插件（单独一个文件夹）：
textkoishi-plugin-teamscore/
├── src/
│   ├── index.ts                # 插件入口
│   ├── commands/               # bot指令（.score 打分、.group 查看小组等）
│   └── api.ts                  # 调用后端API的封装
├── package.json
└── schema.ts
技术选型细节建议：

后端认证：用JWT（网页存token，bot每次带token或用QQ号做临时token），简单安全。
数据库表大概这样（我后面可以帮你写SQLAlchemy模型）：
users（id, student_id, qq, name, role: student/teacher/admin, group_id）
groups（id, name, project_desc）
ratings（id, from_user_id, to_user_id, score, reason_text, ai_confidence）
final_scores（user_id, peer_score, ai_score, teacher_score, total）

部署：本地开发用uvicorn + npm run dev；上线可以用Docker一键部署（后端+前端静态文件一起）。

开发顺序推荐（让你一步步来，不慌）：

先搭后端框架 + SQLite + 基础auth + 用户绑定接口（1-2天）。
做数据库模型和小组、打分API + 防乱打分逻辑（2天）。
接入AI引擎（先用本地Ollama测试，超级快）（1天）。
做React前端基本页面 + 调用API（3天）。
写Koishi插件 + 测试bot交互（1-2天）。
最后加老师后台、综合分计算、导出Excel等。

这个规划我已经帮你把所有你提到的点都覆盖了，后续你随时说“帮我写xxx的代码”或“细化某个模块”，我直接给你生成对应文件内容。感觉这个系统做出来既实用又能体现“团队激励与沟通”这门课的精髓，老师肯定喜欢。
你觉得这个规划怎么样？要不要我现在就先给你写后端的 app/core/ai_engine.py 或者数据库模型文件？或者调整哪个部分？随时说，我接着帮你细化！