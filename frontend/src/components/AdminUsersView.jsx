import React, { useEffect, useState } from "react";
import { UserPlus, KeyRound, UserX, UserCheck, RefreshCw, Shield } from "lucide-react";
import { api } from "../api.js";

export default function AdminUsersView() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Create staff form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("reviewer");
  const [tempPassword, setTempPassword] = useState("");
  const [creating, setCreating] = useState(false);

  // Reset password state
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPw, setResetPw] = useState("");

  async function loadUsers() {
    setLoading(true);
    setError("");
    try {
      const res = await api.listAdminUsers();
      setUsers(res.users || []);
    } catch (err) {
      setError(err.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setCreating(true);
    try {
      await api.createAdminUser({ name, email, role, tempPassword });
      setNotice(`Created ${role} account for ${email}. They must change their temporary password on first login.`);
      setName("");
      setEmail("");
      setTempPassword("");
      await loadUsers();
    } catch (err) {
      setError(err.message || "Could not create user.");
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(u) {
    setError("");
    setNotice("");
    try {
      if (u.active) {
        await api.deactivateUser(u.id);
        setNotice(`Deactivated ${u.email} and revoked active sessions.`);
      } else {
        await api.activateUser(u.id);
        setNotice(`Reactivated ${u.email}.`);
      }
      await loadUsers();
    } catch (err) {
      setError(err.message || "Failed to update user status.");
    }
  }

  async function submitReset(e) {
    e.preventDefault();
    if (!resetTarget) return;
    setError("");
    setNotice("");
    try {
      await api.resetUserPassword(resetTarget.id, resetPw);
      setNotice(`Password reset for ${resetTarget.email}. Old sessions revoked.`);
      setResetTarget(null);
      setResetPw("");
      await loadUsers();
    } catch (err) {
      setError(err.message || "Password reset failed.");
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-3 text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 px-4 py-3 text-xs">
          {notice}
        </div>
      )}

      {/* Create Reviewer / Admin Form */}
      <div className="card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
          <h2 className="text-base font-semibold">Create Staff Account</h2>
        </div>
        <p className="text-xs text-zinc-500">
          Only admins can create reviewer or admin accounts. New reviewers must change their temporary password on first login.
        </p>
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
          />
          <input
            type="email"
            required
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
          >
            <option value="reviewer">Reviewer</option>
            <option value="admin">Admin</option>
          </select>
          <input
            type="password"
            required
            placeholder="Temp password (10+ chars)"
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
            className="rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
          />
          <button
            type="submit"
            disabled={creating}
            className="rounded-full bg-[#1C1D20] hover:bg-black dark:bg-white dark:text-zinc-900 text-white text-xs font-semibold px-4 py-2 disabled:opacity-60 transition-colors"
          >
            {creating ? "Creating..." : "Create User"}
          </button>
        </form>
      </div>

      {/* Users Table */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-zinc-600 dark:text-zinc-400" />
            <h3 className="text-sm font-semibold">All Users ({users.length})</h3>
          </div>
          <button
            type="button"
            onClick={loadUsers}
            aria-label="Refresh users"
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-zinc-50 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wide text-zinc-400">
                <th className="py-3 px-6">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                  <td className="py-3 px-6 font-medium text-zinc-900 dark:text-zinc-100">
                    {u.name}
                    {u.mustChangePassword && (
                      <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        Temp PW
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-zinc-600 dark:text-zinc-300">{u.email}</td>
                  <td className="py-3 px-4 capitalize">{u.role}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                        u.active
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                      }`}
                    >
                      {u.active ? "Active" : "Deactivated"}
                    </span>
                  </td>
                  <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(u);
                        setResetPw("");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <KeyRound className="w-3 h-3" />
                      Reset PW
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(u)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      {u.active ? (
                        <>
                          <UserX className="w-3 h-3 text-rose-500" />
                          Deactivate
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3 h-3 text-emerald-500" />
                          Activate
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={submitReset} className="card p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <h3 className="text-sm font-semibold">Reset Password</h3>
            <p className="text-xs text-zinc-500">
              Set a new temporary password for <span className="font-mono">{resetTarget.email}</span>. Old sessions will be revoked.
            </p>
            <input
              type="password"
              required
              autoFocus
              placeholder="New temporary password (10+ chars)"
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              className="w-full rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-xs font-medium px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="text-xs font-semibold px-4 py-2 rounded-full bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900"
              >
                Confirm Reset
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
