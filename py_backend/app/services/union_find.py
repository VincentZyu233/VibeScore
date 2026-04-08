from app.core.database import get_db
from app.config import get_config


class UnionFind:
    def __init__(self):
        self.db = get_db()
        self.config = get_config()

    def find(self, user_id: int) -> int:
        """路径压缩：找到根节点"""
        user = self.db.fetchone(
            "SELECT id, parent_id FROM users WHERE id = ?",
            (user_id,),
        )
        if not user:
            return user_id

        if user["parent_id"] is None:
            return user_id

        if user["parent_id"] == user_id:
            return user_id

        root = self.find(int(user["parent_id"]))
        self.db.execute(
            "UPDATE users SET parent_id = ? WHERE id = ?",
            (root, user_id),
        )
        return root

    def union(self, user_id1: int, user_id2: int) -> tuple[bool, str]:
        """按秩归并：合并两个用户所在的小组"""
        min_size = self.config.team.min_size
        max_size = self.config.team.max_size

        root1 = self.find(user_id1)
        root2 = self.find(user_id2)

        if root1 == root2:
            return False, "两人已经在同一个小组"

        members1 = self._get_team_members(root1)
        members2 = self._get_team_members(root2)

        new_size = len(members1) + len(members2)

        if new_size > max_size:
            return False, f"合并后小组人数 ({new_size}) 超过最大限制 ({max_size})"

        size1 = len(members1)
        size2 = len(members2)

        if size1 < size2:
            self.db.execute(
                "UPDATE users SET parent_id = ? WHERE id = ?",
                (root1, root2),
            )
        else:
            self.db.execute(
                "UPDATE users SET parent_id = ? WHERE id = ?",
                (root2, root1),
            )

        return True, "结成小组成功"

    def _get_team_members(self, root_id: int) -> list[dict]:
        """获取指定根节点对应的所有小组成员"""
        all_users = self.db.fetchall("SELECT id FROM users")
        members = []
        for user in all_users:
            if self.find(user["id"]) == root_id:
                members.append(user["id"])
        return members

    def get_team_members(self, user_id: int) -> list[dict]:
        """获取用户所在小组的所有成员信息"""
        root = self.find(user_id)
        members = self._get_team_members(root)

        if not members:
            return []

        users = self.db.fetchall(
            f"SELECT id, student_id, user_id, platform, name, nickname, is_captain "
            f"FROM users WHERE id IN ({','.join(['?'] * len(members))})",
            tuple(members),
        )
        return users

    def get_captain(self, user_id: int) -> dict | None:
        """获取小组队长"""
        members = self.get_team_members(user_id)
        for member in members:
            if member["is_captain"]:
                return member
        return members[0] if members else None

    def set_captain(self, user_id: int, captain_id: int) -> tuple[bool, str]:
        """设置队长（必须在同小组）"""
        root1 = self.find(user_id)
        root2 = self.find(captain_id)

        if root1 != root2:
            return False, "对方不是小组成员"

        self.db.execute(
            "UPDATE users SET is_captain = FALSE WHERE id = ?",
            (user_id,),
        )
        self.db.execute(
            "UPDATE users SET is_captain = TRUE WHERE id = ?",
            (captain_id,),
        )
        return True, "设置队长成功"

    def leave_team(self, user_id: int) -> tuple[bool, str]:
        """退出小组，独立成节点"""
        root = self.find(user_id)
        members = self._get_team_members(root)

        if len(members) <= 1:
            return False, "你已经是独立成员"

        self.db.execute(
            "UPDATE users SET parent_id = NULL, is_captain = FALSE WHERE id = ?",
            (user_id,),
        )
        return True, "已退出小组"

    def get_all_teams(self) -> list[list[dict]]:
        """获取所有小组列表"""
        all_users = self.db.fetchall("SELECT id FROM users")
        roots = set()
        for user in all_users:
            roots.add(self.find(user["id"]))

        teams = []
        for root in roots:
            members = self.get_team_members(root)
            teams.append(members)

        return teams

    def get_team_display_name(self, user_id: int) -> str | None:
        """获取小组显示名称"""
        root = self.find(user_id)
        user = self.db.fetchone(
            "SELECT team_display_name FROM users WHERE id = ?",
            (root,),
        )
        return user["team_display_name"] if user else None

    def set_team_display_name(self, user_id: int, new_name: str) -> tuple[bool, str]:
        """设置小组显示名称（任意成员都可以修改）"""
        root = self.find(user_id)
        self.db.execute(
            "UPDATE users SET team_display_name = ? WHERE id = ?",
            (new_name, root),
        )
        return True, "组名修改成功"
