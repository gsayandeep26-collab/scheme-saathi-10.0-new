import { Search, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api";
import type { AdminRole, User } from "../../types";
import {
  ADMIN_ROLE_LABELS,
  formatDateTime,
  hasRole,
  SectionHeader,
} from "./adminShared";

interface AdminUserRow extends Omit<User, "last_login_at"> {
  saved_count: number;
  docs_count: number;
  reminders_count: number;
  last_login_at?: string | null;
}

export function AdminUsers({
  user,
  onToast,
}: {
  user: User | null;
  onToast: (kind: "success" | "error" | "info", text: string) => void;
}) {
  const isSuperAdmin = hasRole(user);
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<AdminUserRow[]>([]);

  const load = useCallback(async () => {
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await apiFetch<{ users: AdminUserRow[] }>(`/api/admin/users${qs}`);
      setUsers(res.users || []);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load users.");
    }
  }, [q, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateUser = async (id: string, patch: { role?: "user" | "admin"; admin_role?: AdminRole; disabled?: boolean }) => {
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onToast("success", "User permissions updated.");
      void load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to update user.");
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="User & Administrator Management (RBAC)"
        subtitle="Inspect registered accounts, assign least-privilege admin roles, and disable or reactivate accounts."
      />

      {!isSuperAdmin ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
          Read-only view: only a Super Admin can modify administrator roles or disable accounts.
        </div>
      ) : null}

      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search users by name or email..."
          className="flex-1 text-sm outline-none"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Activity</th>
              <th className="px-4 py-3">Role / Admin Tier</th>
              <th className="px-4 py-3">Last Login</th>
              <th className="px-4 py-3 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((row) => {
              const isSelf = row.id === user?.id;
              return (
                <tr key={row.id} className={row.disabled ? "bg-red-50/40" : "hover:bg-slate-50"}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#102A43]">
                      {row.name} {isSelf ? <span className="ml-1 text-[10px] text-[#2563EB]">(You)</span> : null}
                    </p>
                    <p className="text-[11px] text-slate-500">{row.email}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {row.saved_count} saved · {row.docs_count} docs · {row.reminders_count} reminders
                  </td>
                  <td className="px-4 py-3">
                    {isSuperAdmin && !isSelf ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={row.role}
                          onChange={(e) => void updateUser(row.id, { role: e.target.value as "user" | "admin" })}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="user">Citizen User</option>
                          <option value="admin">Administrator</option>
                        </select>
                        {row.role === "admin" ? (
                          <select
                            value={row.admin_role || "super_admin"}
                            onChange={(e) => void updateUser(row.id, { admin_role: e.target.value as AdminRole })}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            {(Object.keys(ADMIN_ROLE_LABELS) as AdminRole[]).map((role) => (
                              <option key={role} value={role}>{ADMIN_ROLE_LABELS[role]}</option>
                            ))}
                          </select>
                        ) : null}
                      </div>
                    ) : (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {row.role === "admin" ? ADMIN_ROLE_LABELS[row.admin_role || "super_admin"] : "Citizen User"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-500">
                    {formatDateTime(row.last_login_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isSuperAdmin && !isSelf ? (
                      <button
                        type="button"
                        onClick={() => void updateUser(row.id, { disabled: !row.disabled })}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${row.disabled ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100" : "bg-red-50 text-red-700 hover:bg-red-100"}`}
                      >
                        {row.disabled ? "Reactivate" : "Disable"}
                      </button>
                    ) : (
                      <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${row.disabled ? "bg-red-100 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
                        {row.disabled ? "Disabled" : "Active"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
