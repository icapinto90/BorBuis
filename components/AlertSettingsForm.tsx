"use client";

import { useState } from "react";

interface AlertSettingsFormProps {
  initial: {
    runwayWarningDays: number;
    runwayCriticalDays: number;
    emailNotifications: boolean;
    notificationEmail: string | null;
  };
}

export function AlertSettingsForm({ initial }: AlertSettingsFormProps) {
  const [warningDays, setWarningDays] = useState(String(initial.runwayWarningDays));
  const [criticalDays, setCriticalDays] = useState(String(initial.runwayCriticalDays));
  const [emailEnabled, setEmailEnabled] = useState(initial.emailNotifications);
  const [email, setEmail] = useState(initial.notificationEmail ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("saving");
    setErrorMsg("");

    const warning = parseInt(warningDays, 10);
    const critical = parseInt(criticalDays, 10);

    if (isNaN(warning) || isNaN(critical) || critical >= warning) {
      setErrorMsg("Critical threshold must be a smaller number than the warning threshold.");
      setStatus("error");
      return;
    }

    try {
      const res = await fetch("/api/settings/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runwayWarningDays: warning,
          runwayCriticalDays: critical,
          emailNotifications: emailEnabled,
          notificationEmail: emailEnabled ? email : "",
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to save");
      }

      setStatus("saved");
      setTimeout(() => setStatus("idle"), 3000);
    } catch (err) {
      setErrorMsg(String(err));
      setStatus("error");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Warning threshold (days)
          </label>
          <input
            type="number"
            min={1}
            max={365}
            value={warningDays}
            onChange={(e) => setWarningDays(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <p className="text-xs text-gray-400 mt-1">Show amber warning when runway falls below this</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Critical threshold (days)
          </label>
          <input
            type="number"
            min={1}
            max={365}
            value={criticalDays}
            onChange={(e) => setCriticalDays(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <p className="text-xs text-gray-400 mt-1">Show red critical alert when runway falls below this</p>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-4">
        <div className="flex items-center gap-3 mb-3">
          <input
            id="email-notif"
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => setEmailEnabled(e.target.checked)}
            className="h-4 w-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
          />
          <label htmlFor="email-notif" className="text-sm font-medium text-gray-700">
            Email notifications
          </label>
        </div>
        {emailEnabled && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Notification email address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@example.com"
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="text-sm text-red-600">{errorMsg}</p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={status === "saving"}
          className="px-4 py-2 text-sm rounded-md font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {status === "saving" ? "Saving…" : "Save alert settings"}
        </button>
        {status === "saved" && (
          <span className="text-sm text-green-600 font-medium">Saved!</span>
        )}
      </div>
    </form>
  );
}
