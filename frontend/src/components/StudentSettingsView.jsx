import React, { useState } from "react";
import { Save, KeyRound, LogOut, Sun, Moon, Bell } from "lucide-react";
import { api } from "../api.js";

export default function StudentSettingsView({ user, dark, onToggleTheme, onUserUpdated, onLogoutAll }) {
  const [name, setName] = useState(user?.name || "");
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || "en");
  const [notifPrefs, setNotifPrefs] = useState(
    user?.notificationPrefs || { inApp: true, email: true, sms: false }
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  async function savePrefs(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await api.updatePreferences({
        name: name.trim(),
        preferredLanguage,
        notificationPrefs: notifPrefs,
      });
      onUserUpdated?.(res.user);
      setNotice("Preferences saved.");
    } catch (err) {
      setError(err.message || "Could not save preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwBusy(true);
    setError("");
    setNotice("");
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setNotice("Password updated successfully.");
    } catch (err) {
      setError(err.message || "Could not update password.");
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div className="space-y-5 max-w-2xl">
      {notice && (
        <div role="status" className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 px-4 py-3 text-xs">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={savePrefs} className="card p-6 space-y-5">
        <h2 className="text-base font-semibold">Profile &amp; Preferences</h2>

        <div>
          <label htmlFor="stu-name" className="block text-xs font-medium mb-1.5">
            Display name
          </label>
          <input
            id="stu-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
          />
        </div>

        <div>
          <label htmlFor="stu-lang" className="block text-xs font-medium mb-1.5">
            Preferred reply language
          </label>
          <select
            id="stu-lang"
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="w-full rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
          >
            <option value="en">English</option>
            <option value="hinglish">Hinglish (Roman Hindi)</option>
            <option value="hi">Hindi (हिन्दी)</option>
          </select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium">
            <Bell className="w-3.5 h-3.5" />
            Simulated notification preferences
          </div>
          {[
            { key: "inApp", label: "In-app notifications (bell badge & dropdown)" },
            { key: "email", label: "Email updates (simulated — never actually sent)" },
            { key: "sms", label: "SMS updates (simulated — never actually sent)" },
          ].map((item) => (
            <label key={item.key} className="flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(notifPrefs[item.key])}
                onChange={(e) =>
                  setNotifPrefs((p) => ({ ...p, [item.key]: e.target.checked }))
                }
                className="rounded border-zinc-300"
              />
              {item.label}
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 text-xs font-semibold px-5 py-2.5 rounded-full bg-[#1C1D20] text-white dark:bg-white dark:text-zinc-900 disabled:opacity-60"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? "Saving..." : "Save Preferences"}
        </button>
      </form>

      <form onSubmit={handleChangePassword} className="card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-zinc-600" />
          <h3 className="text-sm font-semibold">Change Password</h3>
        </div>
        <input
          type="password"
          required
          placeholder="Current password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className="w-full rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
        />
        <input
          type="password"
          required
          placeholder="New password (10+ chars, letter + number)"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="w-full rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
        />
        <button
          type="submit"
          disabled={pwBusy}
          className="text-xs font-semibold px-5 py-2 rounded-full border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          {pwBusy ? "Updating..." : "Update Password"}
        </button>
      </form>

      <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 text-xs font-medium px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-700"
        >
          {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          {dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        </button>

        <button
          type="button"
          onClick={onLogoutAll}
          className="inline-flex items-center gap-2 text-xs font-medium text-rose-600 border border-rose-200 dark:border-rose-500/30 px-4 py-2 rounded-full hover:bg-rose-50 dark:hover:bg-rose-500/10"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out everywhere
        </button>
      </div>
    </div>
  );
}
