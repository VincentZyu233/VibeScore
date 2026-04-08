# 小组互评功能规划

## 背景

课程：《团队激励与沟通》
作业要求（来自课堂派）：
- 4-6人一组，针对校园或社会热点问题制定采访稿
- 拍摄视频，剪辑，后面汇报
- 每个小组提交：调查计划1份、调查后剪辑视频1份（≤3分钟）、调查后总结分析报告1份
- 评分方式：同学互评 + 教师打分

系统定位：作业收集 + 评分（同学互评 + 老师打分）+ 防作弊

---

## 一、核心需求

### 1.1 新增两个Tab：作业展示 + 评分

#### Tab A：`作业展示`（公开，无需登录）
- **所有用户（含游客）可见**
- 展示**所有小组**已提交的作业列表（包括本组和其他组）
- 每个小组卡片显示：
  - 小组名称、成员列表
  - 已提交的作业及文件类型（计划/视频/报告）
  - 被评进度："已收到 X 人次评分"
  - 评分汇总概览（平均分，可选）
- 点击小组卡片 → 跳转到评分Tab，URL带参 `?tab=peer_review&assignment_id=xxx`

#### Tab B：`小组互评`（需登录）
- **仅已登录用户可见**
- 通过 URL 参数 `?tab=peer_review&assignment_id=xxx` 进入
- 如果带了 `peer_review` tab 但没传 `assignment_id`，自动跳转到**最小可用作业ID**
- 页面布局：
  - 左侧：其他小组的作业列表（与Tab A类似，但高亮显示自己所在小组）
  - 右侧：选中小组的作业详情 + 评分表单
- 顶部显示个人互评进度："已评 X / Y 组"
- 已评过的小组显示"已评分"标识，点击查看/修改自己的评分

#### URL 路由设计
```
?tab=assignment_show                          # 作业展示（公开）
?tab=peer_review                              # 互评页面，无 assignment_id → 跳转最小可用作业
?tab=peer_review&assignment_id=1              # 互评页面，定位到作业 ID=1
```

#### 侧边栏导航（更新后）
```
成员列表
小组关系图
我的作业
作业列表
作业展示          ← 新增（公开）
小组互评          ← 新增（需登录）
作业管理 [管理only]
```

### 1.2 评分维度（可配置）
现有评分维度（硬编码在 `ratings` 表和 `ratings.py`）：
- `team_work` — 团队协作
- `communication` — 沟通交流
- `technical` — 技术能力
- `responsibility` — 责任心
- `innovation` — 创新性

**改进方向**：将评分维度改为**按作业配置**，存储在数据库中，管理员可在作业管理界面增删改评分维度。

### 1.3 评分粒度：按人为单位

**决策**：评分以**个人**为单位，而非小组。

**理由**：
- 数据可靠性更高 — 数据量大，极端值影响自然被稀释
- 防摸鱼 — 避免组长一人包办，确保每人参与
- 可观察组内一致性 — 同组人对同一作业打分差异大说明组内判断分歧

**规模估算**：
- 约 100+ 名学生，每组 4-6 人 → 约 20+ 个小组 = 20+ 份作业
- 每个人需要评约 20 份作业（排除本组作业）
- 每份作业会被约 95-100 人次评分（排除本组成员）
- 总评分次数约 2000+ 条，数据量充足

**数据库设计影响**：
- `ratings` 表唯一约束为 `(rater_user_id, rated_team_id, assignment_id)`
- 同组不同人可以分别对同一目标小组评分
- 每人每份作业只能评一次（可修改）

### 1.4 防作弊机制（Gemini 建议的延伸）
- **强制评语**：评分时必须填写评语（最少字数限制，如 20 字）
- **离群值检测**：某评分与同作业平均分偏差过大时标记异常，降低权重
- **禁止自评**：不能给自己所在小组的作业评分
- **一次评分限制**：每个人对另一小组每份作业只能评一次（可修改但不能重复创建）

---

## 二、数据库变更

### 2.1 新增表：`rating_dimensions`（评分维度配置）
```sql
CREATE TABLE rating_dimensions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    name TEXT NOT NULL,           -- 维度名称，如 "团队协作"
    key TEXT NOT NULL,            -- 维度键名，如 "team_work"
    weight REAL DEFAULT 1.0,      -- 权重（默认均等）
    max_score REAL DEFAULT 100,   -- 满分
    sort_order INTEGER DEFAULT 0, -- 排序
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(assignment_id, key)
)
```

管理员创建作业时，可同时配置该作业的评分维度。

### 2.2 修改表：`ratings`
当前 `ratings` 表是硬编码5个维度列，需改为动态存储：

**方案A（推荐）**：保留现有列做兼容，新增 `dimension_scores` JSON 字段
```sql
ALTER TABLE ratings ADD COLUMN dimension_scores TEXT DEFAULT '{}'
-- 格式：{"team_work": 85, "communication": 90, ...}
```

**方案B（彻底重构）**：拆分为 `ratings` + `rating_items` 两张表
```sql
-- ratings 主表
CREATE TABLE ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rater_id INTEGER NOT NULL,
    rated_team_id INTEGER NOT NULL,
    assignment_id INTEGER NOT NULL,
    total_score REAL,
    comment TEXT,
    is_peer BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (rater_id) REFERENCES users(id),
    FOREIGN KEY (rated_team_id) REFERENCES teams(id),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(rater_id, rated_team_id, assignment_id)
)

-- 各维度明细
CREATE TABLE rating_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rating_id INTEGER NOT NULL,
    dimension_key TEXT NOT NULL,
    score REAL NOT NULL,
    FOREIGN KEY (rating_id) REFERENCES ratings(id),
    UNIQUE(rating_id, dimension_key)
)
```

> 方案B 更规范但改动较大。考虑到当前进度，**建议先采用方案A**（加 JSON 字段），后续如有需要再拆分。

### 2.3 新增表：`peer_review_progress`（用于追踪互评进度）
```sql
CREATE TABLE peer_review_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    assignment_id INTEGER NOT NULL,
    reviewed_count INTEGER DEFAULT 0,   -- 本人已评小组数
    total_targets INTEGER DEFAULT 0,    -- 应评小组总数（总组数 - 本组）
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id),
    UNIQUE(user_id, assignment_id)
)
```

### 2.4 新增视图/查询：小组被评进度
不单独建表，通过聚合查询实现：
- 每个小组已收到多少人次评分
- 距离被所有人评完还剩多少百分比
- SQL 示例：
```sql
-- 某作业下各小组的被评情况
SELECT 
    t.id AS team_id,
    t.name AS team_name,
    COUNT(DISTINCT r.rater_id) AS rating_count,
    (SELECT COUNT(*) FROM users WHERE parent_id IS NOT NULL) - 
    (SELECT COUNT(*) FROM users WHERE parent_id = ?) AS total_possible_raters,
    ROUND(COUNT(DISTINCT r.rater_id) * 100.0 / 
        ((SELECT COUNT(*) FROM users WHERE parent_id IS NOT NULL) - 
         (SELECT COUNT(*) FROM users WHERE parent_id = t.id)), 1) AS completion_pct
FROM teams t
LEFT JOIN ratings r ON r.rated_team_id = t.id AND r.assignment_id = ?
GROUP BY t.id
```

---

## 三、后端 API 变更

### 3.1 新增接口

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/v1/assignments/:id/dimensions` | 获取某作业的评分维度配置 |
| `POST` | `/api/v1/assignments/:id/dimensions` | 管理员：为作业添加/更新评分维度 |
| `DELETE` | `/api/v1/assignments/:id/dimensions/:key` | 管理员：删除评分维度 |
| `GET` | `/api/v1/teams/all/assignments` | 获取**所有小组**的作业提交列表（公开，用于作业展示Tab） |
| `GET` | `/api/v1/teams/other/assignments` | 获取**其他小组**的作业提交列表（需登录，用于互评Tab左侧列表） |
| `GET` | `/api/v1/teams/:team_id/assignments/:assignment_id` | 查看指定小组指定作业的详情（含已提交文件） |
| `GET` | `/api/v1/assignments/min-available` | 获取最小可用的作业ID（用于无 assignment_id 时的默认跳转） |
| `POST` | `/api/v1/ratings` | 提交评分（增强版，支持动态维度，按人为单位） |
| `GET` | `/api/v1/teams/:team_id/ratings/:assignment_id` | 查看指定小组收到的评分汇总 |
| `GET` | `/api/v1/ratings/my-progress` | 获取当前用户的互评进度（已评X/总共Y） |
| `GET` | `/api/v1/assignments/:id/rating-stats` | 获取某作业下各小组的被评进度统计 |

### 3.2 修改接口

- `POST /api/v1/ratings` — 改为接收动态维度的评分数据，不再硬编码5个字段
- `POST /api/v1/assignments` — 创建作业时支持传入评分维度配置

### 3.3 评分提交逻辑
```
1. 验证调用者身份（rater_user_id）
2. 确认 rated_team_id ≠ rater 所在小组（禁止自评）
3. 确认 rated_team 已提交该作业（不能评空作业）
4. 确认该用户尚未对该目标小组评过（或执行更新）
5. 验证评语长度 ≥ 20 字
6. 验证所有必填维度都有分数
7. 保存评分，计算总分
8. 更新 peer_review_progress 表的 reviewed_count
```

---

## 四、前端变更

### 4.1 新增页面：`AssignmentShow.tsx`（作业展示，公开）
- 无需登录即可访问
- 网格/列表形式展示所有小组及其作业提交情况
- 每个小组卡片显示：组名、成员数、已提交文件类型、被评人次
- 点击卡片 → 跳转到 `?tab=peer_review&assignment_id=xxx`

### 4.2 新增页面：`PeerReview.tsx`（小组互评，需登录）
- 侧边栏新增"小组互评"按钮（仅登录后可见）
- 读取 URL 参数 `assignment_id`，若无则请求 `/assignments/min-available` 获取默认值
- 双栏布局：
  - 左栏：其他小组列表（高亮本组），显示各小组被评进度
  - 右栏：选中小组的作业详情（文件预览）+ 评分表单
- 顶部显示个人互评进度条："已评 X / Y 组"
- 评分表单根据该作业的 `rating_dimensions` 动态渲染
- 已评过的小组显示"已评分"标识 + 可查看/修改自己的评分
- 评分提交后实时更新进度条

### 4.3 修改页面：`Home.tsx`
- 侧边栏新增两个入口："作业展示"（公开）、"小组互评"（需登录）
- Tab 类型新增：`assignment-show` 和 `peer_review`
- `peer_review` tab 需要读取并处理 `assignment_id` URL参数

### 4.4 修改页面：`AdminAssignments.tsx`
- 创建/编辑作业时，增加"评分维度配置"区域
- 可添加/删除/排序评分维度
- 每个维度可设置：名称、键名、满分、权重

### 4.5 新增页面：`RatingSummary.tsx`（可选）
- 查看本组收到的评分汇总
- 显示各维度的平均分、最高分、最低分、评分人数
- 显示评语列表（匿名或署名，取决于配置）
- 显示被评进度：已收到 X 人次评分，完成率 Y%

### 4.6 侧边栏变更（`Home.tsx`）
```
成员列表
小组关系图
我的作业
作业列表
作业展示          ← 新增（公开）
小组互评          ← 新增（需登录）
作业管理 [管理only]
```

---

## 五、开发顺序建议

### Phase 1：基础互评（MVP）
1. 后端：新增 `/api/v1/teams/other/assignments` 接口
2. 后端：增强 `/api/v1/ratings` 支持评语长度校验 + 禁止自评
3. 前端：新增 `PeerReview.tsx` 页面（使用现有硬编码5维度）
4. 前端：侧边栏添加"小组互评"入口

### Phase 2：动态评分维度
5. 数据库：创建 `rating_dimensions` 表 + 迁移脚本
6. 后端：评分维度 CRUD 接口
7. 后端：`ratings` 表增加 `dimension_scores` JSON 列
8. 后端：修改评分接口支持动态维度
9. 前端：`AdminAssignments.tsx` 添加维度配置UI
10. 前端：`PeerReview.tsx` 改为动态渲染评分表单

### Phase 3：防作弊与体验优化
11. 后端：离群值检测算法
12. 后端：评分汇总统计接口 + 被评进度接口
13. 前端：`RatingSummary.tsx` 本组评分汇总页
14. 前端：互评进度指示（个人已评 X/Y + 各组被评百分比）
15. 前端：侧边栏显示全局互评完成概况

---

## 六、注意事项

1. **兼容性**：现有 `ratings` 表数据需要迁移，旧数据可以保留或清空重做
2. **权限控制**：只有已提交作业的小组才能参与互评（可选规则）
3. **截止时间**：过了作业截止时间后是否还能评分？需要明确规则
4. **匿名性**：评语对学生是否匿名显示？对老师是否可见全部？
5. **Koishi 集成**：后续可通过 Bot 推送"待评分提醒"、"收到新评分通知"
