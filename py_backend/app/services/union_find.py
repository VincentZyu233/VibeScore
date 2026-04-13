from app.core.database import get_db
from app.config import get_config


class UnionFind:
    def __init__(self):
        self.db = get_db()
        self.config = get_config()

    def find(self, student_id: str) -> str | None:
        """路径压缩：找到根节点（使用 student_id）"""
        user = self.db.fetchone(
            "SELECT student_id, parent_id FROM users WHERE student_id = ?",
            (student_id,),
        )
        if not user:
            return student_id

        if user["parent_id"] is None:
            return student_id

        if user["parent_id"] == student_id:
            return student_id

        root = self.find(user["parent_id"])
        if root is not None:
            self.db.execute(
                "UPDATE users SET parent_id = ? WHERE student_id = ?",
                (root, student_id),
            )
        return root

    def union(self, student_id1: str, student_id2: str) -> tuple[bool, str]:
        """按秩归并：合并两个用户所在的小组（使用 student_id）"""
        min_size = self.config.team.min_size
        max_size = self.config.team.max_size

        root1 = self.find(student_id1)
        root2 = self.find(student_id2)

        if root1 is None or root2 is None:
            return False, "用户不存在"

        if root1 == root2:
            return False, "两人已经在同一个小组"

        members1 = self._get_team_members(root1)
        members2 = self._get_team_members(root2)

        new_size = len(members1) + len(members2)

        if new_size > max_size:
            return False, f"合并后小组人数 ({new_size}) 超过最大限制 ({max_size})"

        size1 = len(members1)
        size2 = len(members2)

        # 较小的树挂到较大的树的根上
        if size1 < size2:
            self.db.execute(
                "UPDATE users SET parent_id = ? WHERE student_id = ?",
                (root1, root2),
            )
        else:
            self.db.execute(
                "UPDATE users SET parent_id = ? WHERE student_id = ?",
                (root2, root1),
            )

        return True, "结成小组成功"

    def _get_team_members(self, root_student_id: str) -> list[str]:
        """获取指定根节点对应的所有小组成员的 student_id 列表"""
        all_users = self.db.fetchall("SELECT student_id FROM users")
        members = []
        for user in all_users:
            sid = user["student_id"]
            root = self.find(sid)
            if root == root_student_id:
                members.append(sid)
        return members

    def get_team_members(self, student_id: str) -> list[dict]:
        """获取用户所在小组的所有成员信息（使用 student_id）"""
        root = self.find(student_id)
        if root is None:
            return []

        member_ids = self._get_team_members(root)
        if not member_ids:
            return []

        placeholders = ','.join(['?' for _ in member_ids])
        users = self.db.fetchall(
            f"SELECT id, student_id, user_id, platform, name, nickname, is_captain "
            f"FROM users WHERE student_id IN ({placeholders})",
            tuple(member_ids),
        )
        return users

    def get_captain(self, student_id: str) -> dict | None:
        """获取小组队长（使用 student_id）"""
        members = self.get_team_members(student_id)
        for member in members:
            if member["is_captain"]:
                return member
        return members[0] if members else None

    def set_captain(self, actor_student_id: str, captain_student_id: str) -> tuple[bool, str]:
        """设置队长（必须在同小组，使用 student_id）"""
        root1 = self.find(actor_student_id)
        root2 = self.find(captain_student_id)

        if root1 != root2:
            return False, "对方不是小组成员"

        self.db.execute(
            "UPDATE users SET is_captain = FALSE WHERE student_id = ?",
            (actor_student_id,),
        )
        self.db.execute(
            "UPDATE users SET is_captain = TRUE WHERE student_id = ?",
            (captain_student_id,),
        )
        return True, "设置队长成功"

    def leave_team(self, student_id: str) -> tuple[bool, str]:
        """退出小组，独立成节点（使用 student_id）"""
        root = self.find(student_id)
        if root is None:
            return False, "用户不存在"

        members = self._get_team_members(root)

        if len(members) <= 1:
            return False, "你已经是独立成员"

        self.db.execute(
            "UPDATE users SET parent_id = NULL, is_captain = FALSE WHERE student_id = ?",
            (student_id,),
        )
        return True, "已退出小组"

    def get_all_teams(self) -> list[list[dict]]:
        """获取所有小组列表"""
        all_users = self.db.fetchall("SELECT student_id FROM users")
        roots = set()
        for user in all_users:
            sid = user["student_id"]
            root = self.find(sid)
            if root is not None:
                roots.add(root)

        teams = []
        for root in roots:
            members = self.get_team_members(root)
            if members:
                teams.append(members)

        return teams

    def get_team_display_name(self, student_id: str) -> str | None:
        """获取小组显示名称（使用 student_id）"""
        root = self.find(student_id)
        if root is None:
            return None

        user = self.db.fetchone(
            "SELECT team_display_name FROM users WHERE student_id = ?",
            (root,),
        )
        return user["team_display_name"] if user else None

    def set_team_display_name(self, student_id: str, new_name: str) -> tuple[bool, str]:
        """设置小组显示名称（任意成员都可以修改，使用 student_id）"""
        root = self.find(student_id)
        if root is None:
            return False, "用户不存在"

        self.db.execute(
            "UPDATE users SET team_display_name = ? WHERE student_id = ?",
            (new_name, root),
        )
        return True, "设置队名成功"
        return True, "组名修改成功"
