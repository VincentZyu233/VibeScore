# VibeScore 数据库结构重构方案

## 背景分析

当前系统采用**并查集（Union-Find）**数据结构管理小组关系，通过 `users.parent_id` 字段存储树形结构。这种设计已经能够高效地表达小组成员关系，但数据库中仍保留了传统的 `teams` 和 `team_members` 表，造成以下问题：

1. **数据冗余**：`teams` 表和 `team_members` 表与并查集逻辑重复
2. **维护成本高**：需要同步维护两套小组关系（并查集 + 传统外键）
3. **查询复杂**：需要 JOIN 多张表才能获取完整的小组信息
4. **概念混淆**：存在两种不同的小组表示方式

## 核心设计理念

### 原则一：单一事实来源（Single Source of Truth）
- **并查集作为唯一权威**：所有小组关系由 `users.parent_id` 决定
- **移除冗余表**：删除 `teams` 和 `team_members` 表
- **简化查询**：直接通过递归/CTE 查询小组结构

### 原则二：最小化范式违反
- 保留必要的反规范化字段以提升性能（如 `team_size`, `team_display_name`）
- 这些字段可通过触发器或应用层逻辑自动维护

### 原则三：简洁至上（KISS Principle）
- **无需迁移脚本**：项目处于开发测试阶段，直接重置数据库即可
- **API 层适配**：内部实现切换为并查集查询，对外接口保持一致
- **零历史包袱**：直接从新架构开始，避免兼容性问题

---

## 当前问题分析

### 现有表结构概览

```sql
-- 用户表（已包含并查集字段）
users (
    id, platform, user_id, student_id, name, nickname,
    parent_id,          -- ← 并查集父节点引用
    is_captain,         -- ← 队长标记
    team_size,          -- ← 小组人数（冗余）
    role,               -- ← 角色（student/teacher）
    team_display_name   -- ← 小组显示名称（冗余）
)

-- 传统团队表（冗余）
teams (
    id, name, created_at
)

-- 团队成员关联表（冗余）
team_members (
    id, team_id, user_id
)
```

### 问题清单

| 问题 | 描述 | 影响 |
|------|------|------|
| P1 | `teams` 表未被实际使用 | 占用存储空间，增加维护成本 |
| P2 | `team_members` 表与 `parent_id` 重复 | 数据不一致风险高 |
| P3 | 作业提交依赖 `team_id` | 需要从并查集动态计算 team_id |
| P4 | 评分系统依赖 `rated_team_id` | 同上 |
| P5 | 文件上传依赖 `submission_id` → `team_id` | 间接依赖，需重构 |

---

## 推荐的新设计方案

### 方案概述：**纯并查集驱动架构**

#### 核心理念
- **完全移除** `teams` 和 `team_members` 表
- **以 `users` 表为中心**，通过 `parent_id` 构建小组树
- **虚拟团队 ID**：每个小组的根节点 `id` 即为该团队的唯一标识符
- **动态计算**：小组信息（成员列表、队长、人数）通过 SQL CTE 或应用层并查集算法实时计算

---

### 新表结构设计

#### 1. `users` 表（增强版）

```sql
CREATE TABLE users (
    -- 基础身份字段
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,              -- 平台标识（onebot/qq等）
    user_id TEXT NOT NULL,               -- 平台用户ID
    student_id TEXT UNIQUE,              -- 学号（唯一索引，用于快速查找）
    
    -- 个人信息
    name TEXT,                           -- 真实姓名
    nickname TEXT,                       -- 昵称
    
    -- 并查集相关字段
    parent_id TEXT,                      -- 父节点 student_id（NULL 表示根节点/独立成员）
    is_captain BOOLEAN DEFAULT FALSE,    -- 是否为队长（仅根节点有效）
    
    -- 小组元数据（缓存字段，可定期刷新或通过触发器维护）
    team_size INTEGER DEFAULT 1,         -- 小组总人数（冗余，提升查询性能）
    team_display_name TEXT,              -- 小组显示名称（存储在根节点）
    
    -- 角色权限
    role TEXT DEFAULT 'student' 
        CHECK(role IN ('student', 'teacher')),
    
    -- 时间戳
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- 约束
    UNIQUE(platform, user_id)
);

-- 索引优化
CREATE INDEX idx_users_student_id ON users(student_id);
CREATE INDEX idx_users_parent_id ON users(parent_id);
CREATE INDEX idx_users_is_captain ON users(is_captain);
```

**关键说明**：
- `parent_id` 存储的是**父节点的 `student_id`**（而非数据库 `id`），便于跨平台迁移和数据导入导出
- `team_size` 和 `team_display_name` 是**反规范化字段**，仅在根节点有意义
- 通过触发器或应用层逻辑在 `parent_id` 变更时自动更新这两个字段

---

#### 2. `assignments` 表（保持不变）

```sql
CREATE TABLE assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    deadline TIMESTAMP,
    status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed')),
    file_requirements TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**无需修改原因**：作业本身不依赖团队结构，只与提交记录关联。

---

#### 3. `submissions` 表（重构）

```sql
CREATE TABLE submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    
    -- 关键改动：不再存储 team_id，而是存储 root_student_id
    root_student_id TEXT NOT NULL,       -- 小组根节点的 student_id（即团队标识符）
    assignment_id INTEGER NOT NULL,
    
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'submitted' 
        CHECK(status IN ('submitted', 'reviewed', 'graded')),
    submission_message TEXT DEFAULT '',
    
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(root_student_id, assignment_id)  -- 每个小组每份作业只能提交一次
);

-- 索引
CREATE INDEX idx_submissions_root_student ON submissions(root_student_id);
CREATE INDEX idx_submissions_assignment ON submissions(assignment_id);
```

**关键改动**：
- ❌ 移除 `team_id` 外键
- ✅ 新增 `root_student_id`：指向小组根节点的 `student_id`
- **优势**：避免 JOIN `teams` 表，直接通过并查集找到根节点即可

---

#### 4. `files` 表（微调）

```sql
CREATE TABLE files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL,
    file_type TEXT NOT NULL 
        CHECK(file_type IN ('plan', 'video', 'report')),
    file_path TEXT NOT NULL,
    original_filename TEXT,
    file_size INTEGER,
    mime_type TEXT,
    uploaded_by INTEGER NOT NULL,          -- 上传者 user_id
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (submission_id) REFERENCES submissions(id),
    FOREIGN KEY (uploaded_by) REFERENCES users(id),
    UNIQUE(submission_id, file_type)
);
```

**无需大改**：仅依赖 `submission_id`，而 `submissions` 已重构为使用 `root_student_id`。

---

#### 5. `ratings` 表（重构）

```sql
CREATE TABLE ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    
    rater_id INTEGER NOT NULL,             -- 评分者 user_id
    rated_root_student_id TEXT NOT NULL,   -- 被评小组的根节点 student_id
    assignment_id INTEGER NOT NULL,
    
    -- 评分维度（可根据 rating_dimensions 动态扩展）
    dimension_scores TEXT DEFAULT '{}',    -- JSON 格式存储各维度分数
    total_score REAL,                      -- 总分（冗余，方便排序）
    comment TEXT,
    
    is_peer BOOLEAN DEFAULT TRUE,          -- 是否同伴互评（FALSE 表示教师评分）
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    FOREIGN KEY (rater_id) REFERENCES users(id),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(rater_id, rated_root_student_id, assignment_id)
);

-- 索引
CREATE INDEX idx_ratings_rater ON ratings(rater_id);
CREATE INDEX idx_ratings_rated_team ON ratings(rated_root_student_id);
CREATE INDEX idx_ratings_assignment ON ratings(assignment_id);
```

**关键改动**：
- ❌ 移除 `rated_team_id` 外键
- ✅ 新增 `rated_root_student_id`：指向被评小组的根节点 `student_id`

---

#### 6. `rating_dimensions` 表（保持不变）

```sql
CREATE TABLE rating_dimensions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    name TEXT NOT NULL,                    -- 维度名称（如"团队协作"）
    key TEXT NOT NULL,                     -- 维度键（如"teamwork"）
    weight REAL DEFAULT 1.0,               -- 权重
    max_score REAL DEFAULT 100,            -- 满分
    sort_order INTEGER DEFAULT 0,          -- 排序顺序
    
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(assignment_id, key)
);
```

**无需修改**：仅与作业关联，不涉及团队结构。

---

#### 7. `peer_review_progress` 表（微调）

```sql
CREATE TABLE peer_review_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    assignment_id INTEGER NOT NULL,
    reviewed_count INTEGER DEFAULT 0,      -- 已评审数量
    total_targets INTEGER DEFAULT 0,       -- 目标评审总数
    
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(user_id, assignment_id)
);
```

**无需大改**：仅跟踪进度，不直接依赖团队表。

---

### 删除的表

以下表**完全移除**，其功能由并查集替代：

```sql
-- ❌ 删除此表
DROP TABLE IF EXISTS teams;

-- ❌ 删除此表
DROP TABLE IF EXISTS team_members;
```

---

## 查询示例对比

### 场景 1：获取某用户所在小组的所有成员

#### 旧方案（需要 JOIN 3 张表）
```sql
SELECT u.* 
FROM users u
JOIN team_members tm ON u.id = tm.user_id
JOIN teams t ON tm.team_id = t.id
WHERE t.id = (
    SELECT t2.id 
    FROM teams t2
    JOIN team_members tm2 ON t2.id = tm2.team_id
    WHERE tm2.user_id = :current_user_id
);
```

#### 新方案（使用递归 CTE）
```sql
WITH RECURSIVE team_tree AS (
    -- 找到当前用户的根节点
    SELECT student_id, parent_id, 1 as level
    FROM users
    WHERE student_id = :current_student_id
    
    UNION ALL
    
    -- 向上追溯到根节点
    SELECT u.student_id, u.parent_id, tt.level + 1
    FROM users u
    JOIN team_tree tt ON u.student_id = tt.parent_id
)
SELECT root.student_id as root_student_id
FROM team_tree root
WHERE root.parent_id IS NULL;

-- 然后用根节点查找所有成员
SELECT * FROM users 
WHERE find_root(student_id) = :root_student_id;
```

**注意**：SQLite 不支持自定义函数 `find_root()`，需要在应用层实现并查集查询，或使用多次递归 CTE。

---

### 场景 2：获取所有小组列表

#### 旧方案
```sql
SELECT t.id, t.name, COUNT(tm.user_id) as member_count
FROM teams t
LEFT JOIN team_members tm ON t.id = tm.team_id
GROUP BY t.id;
```

#### 新方案（应用层实现）
```python
# Python 伪代码
def get_all_teams():
    all_users = db.fetchall("SELECT student_id, parent_id FROM users")
    uf = UnionFind()
    
    # 构建并查集
    for user in all_users:
        if user['parent_id']:
            uf.union(user['student_id'], user['parent_id'])
    
    # 按根节点分组
    teams = defaultdict(list)
    for user in all_users:
        root = uf.find(user['student_id'])
        teams[root].append(user)
    
    return list(teams.values())
```

**优势**：逻辑清晰，易于测试和维护；避免复杂的 SQL 递归查询。

---

### 场景 3：提交作业时确定团队 ID

#### 旧方案
```sql
INSERT INTO submissions (team_id, assignment_id, ...)
VALUES (:team_id, :assignment_id, ...);
```

#### 新方案
```python
# Python 伪代码
def submit_assignment(student_id: str, assignment_id: int):
    uf = UnionFind()
    root_student_id = uf.find(student_id)  # 找到根节点
    
    db.execute("""
        INSERT INTO submissions (root_student_id, assignment_id, ...)
        VALUES (?, ?, ...)
    """, (root_student_id, assignment_id, ...))
```

---

## 数据库初始化方案

由于项目处于**开发测试阶段**，无需复杂的数据迁移，直接采用以下步骤：

### 步骤 1：备份当前数据（可选）
```bash
# 如果需要保留测试数据
sqlite3 vibescore.db ".backup vibescore_backup_$(date +%Y%m%d_%H%M%S).db"
```

### 步骤 2：删除旧数据库并重新初始化
```bash
# 删除旧数据库
rm -f data/vibescore.db

# 运行初始化脚本
python data/initdb.py
```

### 步骤 3：验证新结构
```sql
-- 连接到新数据库
sqlite3 data/vibescore.db

-- 检查表结构
.schema

-- 确认 teams 和 team_members 表已不存在
.tables

-- 预期输出应包含：
-- assignments, files, peer_review_progress, rating_dimensions, 
-- ratings, submissions, users
```

### 步骤 4：插入测试数据
```bash
# 运行测试数据填充脚本
python data/testdb.py
```

### 步骤 5：验证数据完整性
```sql
-- 检查 users 表的 parent_id 是否正确设置
SELECT student_id, parent_id, is_captain, team_display_name 
FROM users 
ORDER BY student_id;

-- 检查 submissions 表是否使用 root_student_id
PRAGMA table_info(submissions);

-- 检查 ratings 表是否使用 rated_root_student_id
PRAGMA table_info(ratings);
```

---

## API 层适配建议

### 需要修改的接口

| 接口路径 | 当前行为 | 新行为 | 改动难度 |
|---------|---------|--------|---------|
| `GET /api/v1/users` | 返回所有用户 | 不变 | ⭐ 无改动 |
| `GET /api/v1/teams/:student_id` | 查询团队信息 | 改为调用并查集 `get_team_members()` | ⭐⭐ 中等 |
| `GET /api/v1/teams` | 返回所有团队 | 改为调用并查集 `get_all_teams()` | ⭐⭐ 中等 |
| `POST /api/v1/teams/join` | 插入 `team_members` | 调用并查集 `union()` | ⭐⭐ 中等 |
| `POST /api/v1/teams/rename` | 更新 `teams.name` | 更新根节点的 `team_display_name` | ⭐ 简单 |
| `POST /api/v1/assignments/submit` | 使用 `team_id` | 改为使用 `root_student_id` | ⭐⭐⭐ 较难 |
| `POST /api/v1/ratings` | 使用 `rated_team_id` | 改为使用 `rated_root_student_id` | ⭐⭐⭐ 较难 |

### 不需要修改的接口

- `GET /api/v1/assignments` - 作业列表与团队无关
- `GET /api/v1/files/*` - 文件下载仅依赖 `submission_id`
- `POST /api/v1/auth/*` - 认证流程不变

---

## 性能优化建议

### 1. 索引策略

```sql
-- 加速并查集查询
CREATE INDEX idx_users_parent_lookup ON users(parent_id, student_id);

-- 加速按根节点查询小组成员
CREATE INDEX idx_users_root_member ON users(student_id, parent_id);

-- 加速提交记录查询
CREATE INDEX idx_submissions_composite ON submissions(root_student_id, assignment_id);

-- 加速评分查询
CREATE INDEX idx_ratings_composite ON ratings(rated_root_student_id, assignment_id);
```

### 2. 缓存策略

- **小组结构缓存**：在内存中维护并查集的快照，每次写操作后失效
- **team_size 预计算**：通过触发器在 `parent_id` 变更时自动更新根节点的 `team_size`
- **team_display_name 冗余**：已在根节点存储，无需额外查询

### 3. 批量操作优化

```python
# 批量合并小组时，先收集所有 union 操作，再一次性执行
def batch_union(pairs: List[Tuple[str, str]]):
    uf = UnionFind()
    for sid1, sid2 in pairs:
        uf.union(sid1, sid2)
    
    # 批量更新数据库
    updates = [(child, parent) for child, parent in uf.get_pending_updates()]
    db.executemany(
        "UPDATE users SET parent_id = ? WHERE student_id = ?",
        updates
    )
```

---

## 风险评估与缓解措施

### 风险 1：数据结构变更导致功能异常
- **概率**：低（开发阶段，无生产数据压力）
- **缓解**：充分的单元测试 + 集成测试
- **回滚方案**：Git 版本控制，可随时回退代码；数据库可重新初始化

### 风险 2：API 兼容性问题
- **概率**：中（前端可能硬编码了某些字段名）
- **缓解**：API 层保持对外接口不变，仅内部实现切换
- **检测方法**：前端全面回归测试

### 风险 3：性能下降
- **概率**：低（单表查询通常比多表 JOIN 更快）
- **缓解**：添加适当索引，使用应用层并查集缓存
- **监控**：开发阶段即可通过日志观察查询耗时

### 风险 4：并发冲突
- **概率**：极低（开发阶段用户量少）
- **缓解**：在并查集操作中使用数据库事务
- **未来优化**：生产环境可引入乐观锁机制

---

## 实施路线图

### Phase 1：数据库结构更新（0.5 天）
- [ ] 修改 `initdb.py`，移除 `teams` 和 `team_members` 表定义
- [ ] 更新 `submissions` 表结构：`team_id` → `root_student_id`
- [ ] 更新 `ratings` 表结构：`rated_team_id` → `rated_root_student_id`
- [ ] 添加必要的索引优化

### Phase 2：后端重构（2-3 天）
- [ ] 修改 `UnionFind` 类，完善 `get_all_teams()` 等方法
- [ ] 重构 `submissions` 相关 API：使用 `root_student_id`
- [ ] 重构 `ratings` 相关 API：使用 `rated_root_student_id`
- [ ] 更新 API 路由处理器，确保对外接口不变
- [ ] 编写单元测试验证新功能

### Phase 3：前端适配（0.5-1 天）
- [ ] 检查前端是否直接使用 `team_id`，如有则改为 `root_student_id`
- [ ] 测试所有涉及小组信息的页面（我的小组、小组列表等）
- [ ] 验证作业提交和评分功能

### Phase 4：测试与上线（0.5 天）
- [ ] 删除旧数据库，运行 `initdb.py` 初始化新结构
- [ ] 运行 `testdb.py` 填充测试数据
- [ ] 全面回归测试
- [ ] 部署到开发环境验证

### Phase 5：清理与优化（后续）
- [ ] 删除代码中所有对 `teams` 和 `team_members` 的引用
- [ ] 优化慢查询，添加缓存机制
- [ ] 补充技术文档

---

## 总结

### 核心收益
1. **简化架构**：从 3 张表减少到 1 张核心表（`users`）
2. **消除冗余**：不再维护两套小组关系
3. **提升灵活性**：并查集天然支持动态合并/拆分小组
4. **降低维护成本**：减少 JOIN 查询，简化业务逻辑

### 潜在挑战
1. **学习曲线**：团队需要理解并查集的工作原理
2. **SQL 复杂度**：部分查询需要使用递归 CTE 或在应用层处理
3. **迁移风险**：需要仔细测试数据迁移脚本

### 最终建议
✅ **强烈推荐立即执行此重构**，因为：
- **零历史包袱**：开发测试阶段，直接重置数据库，无需复杂迁移
- **架构优势明显**：从 3 张表简化为 1 张核心表，维护成本大幅降低
- **实施周期短**：预计 3-5 天即可完成全部工作
- **风险可控**：Git 版本控制 + 数据库可重新初始化，随时可回退
- **未来友好**：为生产环境打下坚实基础，避免后期重构的高昂成本

---

## 附录：关键术语对照表

| 旧概念 | 新概念 | 说明 |
|-------|-------|------|
| `teams.id` | `root_student_id` | 小组的唯一标识符变为根节点的学号 |
| `team_members.team_id` | `users.parent_id` | 成员关系通过父子指针表达 |
| `teams.name` | `users.team_display_name` | 小组名称存储在根节点 |
| `submissions.team_id` | `submissions.root_student_id` | 提交记录指向根节点 |
| `ratings.rated_team_id` | `ratings.rated_root_student_id` | 评分对象指向根节点 |

---

*文档版本：v1.0*  
*最后更新：2026-04-10*  
*作者：AI Assistant*
