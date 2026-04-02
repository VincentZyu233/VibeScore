VibeScore 项目规划

一、项目概述

这是一个面向团队激励与沟通课程的评分系统，目标是通过Web界面和Bot两种方式，让同学互评、老师评分、AI辅助评分更加公平、透明。系统包含三个子项目：后端服务、前端页面、Koishi插件。

二、技术选型

后端用FastAPI + SQLite，这是对的。SQLite对于100多个学生、20多个组完全够用，数据量太小了不值得上MySQL。FastAPI生态丰富，写API很方便，而且容易对接Python的各种AI库。

前端用React没毛病，建议用Vite来搭建项目，比Create React App快很多。状态管理可以用Redux Toolkit或者Zustand，Zustand更轻量，适合这种中小型项目。

Koishi插件用TypeScript，Koishi本身支持TypeScript开发，体验会好很多。

三、目录结构

我给你设计一个便于扩展AI功能的目录结构，后端这样组织：

VibeScore/
├── backend/
│   ├── app/
│   │   ├── api/              # API路由
│   │   │   ├── v1/           # v1版本API
│   │   │   │   ├── auth.py   # 登录绑定QQ
│   │   │   │   ├── users.py  # 学生信息
│   │   │   │   ├── teams.py  # 小组管理
│   │   │   │   ├── ratings.py # 评分相关
│   │   │   │   └── ai.py     # AI评分
│   │   │   └── deps.py       # 依赖注入
│   │   ├── models/           # SQLAlchemy模型
│   │   │   ├── user.py       # 学生/老师
│   │   │   ├── team.py       # 小组
│   │   │   ├── rating.py     # 评分记录
│   │   │   └── config.py    # 系统配置
│   │   ├── schemas/          # Pydantic模型
│   │   │   ├── user.py
│   │   │   ├── rating.py
│   │   │   └── ai.py
│   │   ├── services/         # 业务逻辑
│   │   │   ├── rating_service.py
│   │   │   ├── anti_cheat_service.py  # 防恶意评分
│   │   │   └── team_service.py
│   │   ├── ai/               # AI模块核心（重点扩展区）
│   │   │   ├── base.py       # 基类，定义统一接口
│   │   │   ├── openai_client.py      # OpenAI API
│   │   │   ├── local_model.py         # 本地模型（3060）
│   │   │   ├── Ollama_client.py       # Ollama本地部署
│   │   │   ├── manager.py             # 统一管理器
│   │   │   └── prompts.py             # 提示词模板
│   │   ├── core/
│   │   │   ├── config.py       # 环境变量
│   │   │   └── database.py    # SQLite连接
│   │   └── main.py
│   ├── requirements.txt
│   └── .env
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Auth/         # 绑定QQ、学号
│   │   │   ├── Rating/       # 评分组件
│   │   │   ├── Dashboard/    # 成绩查看
│   │   │   └── Admin/        # 老师管理
│   │   ├── pages/
│   │   ├── hooks/            # 自定义Hook
│   │   ├── services/         # API调用
│   │   ├── store/            # 状态管理
│   │   └── utils/
│   ├── package.json
│   └── vite.config.js
│
└── koishi-plugin/
    ├── src/
    │   ├── commands/         # 命令
    │   ├── events/           # 事件处理
    │   └── index.ts
    └── package.json

四、核心功能设计

1. 评分维度设计

建议设置5个维度：团队合作、沟通表达、技术贡献、责任心、创新力。每个维度1-5分，最后算加权平均。这样比单纯打一个总分更有参考价值。

2. 防恶意评分机制

这是你特别关心的，我详细说说：

评分一样检测：如果一个学生给所有组员打的分数完全一样，标记为异常。可以设置一个阈值，比如超过80%分数相同就触发警告。

恶意低分/高分检测：统计每个评分人的历史评分分布。如果某人的评分普遍偏低或偏高，计算其评分均值和标准差，偏离正常范围时进行标记。也可以结合同学的历史评分，检测是否突然变得异常。

摆烂不评分检测：记录评分截止时间快到了还不评分的学生，老师可以查看哪些人还没评分，或者设置自动催评。

评分理由必填：每个评分必须填写至少10个字的评价理由，AI可以分析理由和分数是否匹配（比如分数很低但理由全是夸的）。

同组评分关联：同组学生的评分可以相互参考，如果某人评分和被评分人的自我评价差距过大，提示复核。

这些检测结果不直接取消评分，而是标记出来让老师决定是否采纳，最后由老师来定最终分数。

3. AI评分模块设计

这是预留扩展的重点部分，我建议这样设计：

首先定义一个基类AIProvider，包含一个统一的方法比如rate_student，传入学生表现数据，返回评分和建议。这样无论后面接什么模型都不需要改评分逻辑。

然后分别实现三个子类：

OpenAIClient用于对接GPT系列API，配置API Key和模型名就能用。

LocalModelClient用于本地3060显卡，可以考虑用llama.cpp量化模型或者用Ollama来跑7B左右的模型。3060 6G显存可以跑量化后的7B模型，比如Q4_K_M量化版本。

MockClient用于测试，不调真实API，返回模拟数据。

还有一个Manager类根据配置选择用哪个Provider，这样切换模型只需要改配置文件中的一行。

具体对接方式建议用Ollama，本地部署简单，一条命令就启动，而且它本身就支持OpenAI格式的API，代码改动很小。3060可以跑llama2-7b-chat的Q4量化版本，或者用mistral 7b也行。

评分流程可以是：先收集学生在小组中的表现数据，比如互评分数、提交记录、发言次数等，然后让AI分析这些数据生成评分建议，最后老师可以参考AI的建议来打分。

五、数据模型

学生表需要存学号、姓名、QQ号、所属小组ID、角色（学生/老师）。小组表存小组名、所属班级、成员列表。评分记录表存评分人ID、被评人ID、小组ID、各维度分数、评分理由、是否异常标记、AI评分建议。班级表存班级名、授课老师。

六、实施顺序建议

先搭后端框架，把用户和小组的CRUD写好。然后做前端登录和绑定功能。学生信息管理做好后，开始做评分功能。

评分功能完成后，集中搞防恶意评分的逻辑。最后做AI模块，先接入OpenAI测试通，等本地模型环境搭好再加上本地模型支持。

Koishi插件可以同步开发，它主要是调用后端API。

七、部署建议

后端可以直接用uvicorn运行，开发时uvicorn app.main:app --reload。前端开发用npm run devbuild后静态部署。Koishi插件需要装到Koishi环境里跑。

数据库文件.db放在backend根目录就行，SQLite单文件很方便迁移。

八、可能的坑

AI评分不要作为最终分数，只给建议让学生和老师参考，这样责任清晰。防恶意评分的结果只是辅助判断，最终决定权在老师。QQ号绑定需要考虑隐私问题，最好让学生自愿绑定。

这个规划基本覆盖了你说的需求，有什么需要补充的可以再讨论。